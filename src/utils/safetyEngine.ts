import type {
  EmergencyFacility,
  EvaluatedRoute,
  LatLngPoint,
  RiskFactorBreakdown,
  SafetyIncident,
  TimeBand,
} from '../types/platform';

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Minimum distance in meters from point P to line segment AB using local equirectangular projection.
 */
export function distancePointToSegmentMeters(
  p: LatLngPoint,
  a: LatLngPoint,
  b: LatLngPoint
): number {
  const refLatRad = toRad((a.lat + b.lat) / 2);
  const cosLat = Math.cos(refLatRad);

  const toXY = (pt: LatLngPoint) => ({
    x: toRad(pt.lng) * EARTH_RADIUS_M * cosLat,
    y: toRad(pt.lat) * EARTH_RADIUS_M,
  });

  const P = toXY(p);
  const A = toXY(a);
  const B = toXY(b);

  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.hypot(P.x - A.x, P.y - A.y);
  }

  const t = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / lenSq));
  const projX = A.x + t * dx;
  const projY = A.y + t * dy;

  return Math.hypot(P.x - projX, P.y - projY);
}

/**
 * Minimum perpendicular distance in meters from a coordinate to a polyline path.
 */
export function distanceToRouteMeters(point: LatLngPoint, path: LatLngPoint[]): number {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return haversineDistanceMeters(point, path[0]);

  let minDist = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = distancePointToSegmentMeters(point, path[i], path[i + 1]);
    if (d < minDist) {
      minDist = d;
    }
  }
  return minDist;
}

export const ROUTE_DEVIATION_THRESHOLD_METERS = 250;

export function checkRouteDeviation(
  currentLocation: LatLngPoint,
  activeRoutePath: LatLngPoint[],
  thresholdMeters = ROUTE_DEVIATION_THRESHOLD_METERS
): { deviated: boolean; deviationMeters: number } {
  const deviationMeters = Math.round(distanceToRouteMeters(currentLocation, activeRoutePath));
  return {
    deviated: Number.isFinite(deviationMeters) && deviationMeters > thresholdMeters,
    deviationMeters,
  };
}

export const SAFETY_DISCLAIMER =
  'Estimated risk indicator derived from reported incidents, time-of-day context, and nearby support hubs. Never a guarantee of personal safety.';

export function scoreRouteSafety(params: {
  routeId: string;
  label: string;
  summary: string;
  path: LatLngPoint[];
  distanceMeters: number;
  durationSeconds: number;
  incidents: SafetyIncident[];
  timeBand: TimeBand;
  facilities: EmergencyFacility[];
  dataOrigin: 'google_routes_api' | 'corridor_fallback';
}): EvaluatedRoute {
  const {
    routeId,
    label,
    summary,
    path,
    distanceMeters,
    durationSeconds,
    incidents,
    timeBand,
    facilities,
    dataOrigin,
  } = params;

  const activeIncidents = incidents.filter(
    (inc) => inc.status !== 'dismissed' && inc.status !== 'resolved' && inc.category !== 'safe_hub'
  );
  const safeHubIncidents = incidents.filter(
    (inc) => inc.category === 'safe_hub' && inc.status !== 'dismissed'
  );

  let incidentExposureCount = 0;
  let highSeverityCount = 0;
  let verifiedIncidentPoints = 0;
  let communityIncidentPoints = 0;

  for (const inc of activeIncidents) {
    const dist = distanceToRouteMeters({ lat: inc.lat, lng: inc.lng }, path);
    if (dist <= 350) {
      incidentExposureCount += 1;
      const severityWeight = inc.severity === 'high' ? 16 : inc.severity === 'medium' ? 10 : 5;
      if (inc.severity === 'high') {
        highSeverityCount += 1;
      }
      if (inc.status === 'verified') {
        verifiedIncidentPoints += severityWeight;
      } else {
        communityIncidentPoints += Math.round(severityWeight * 0.75);
      }
    }
  }

  let nearbySafeHubCount = 0;
  for (const fac of facilities) {
    if (distanceToRouteMeters({ lat: fac.lat, lng: fac.lng }, path) <= 450) {
      nearbySafeHubCount += 1;
    }
  }
  for (const hub of safeHubIncidents) {
    if (distanceToRouteMeters({ lat: hub.lat, lng: hub.lng }, path) <= 400) {
      nearbySafeHubCount += 1;
    }
  }

  const lightingPenalty =
    timeBand === 'late_night' ? 22 : timeBand === 'evening' ? 12 : 4;
  const durationExposure = Math.min(12, Math.round(durationSeconds / 600) * 2);
  const hubMitigation = Math.min(16, nearbySafeHubCount * 4);

  const rawScore =
    10 +
    verifiedIncidentPoints +
    communityIncidentPoints +
    lightingPenalty +
    durationExposure -
    hubMitigation;

  const estimatedRiskScore = Math.max(8, Math.min(96, Math.round(rawScore)));

  const riskTier: EvaluatedRoute['riskTier'] =
    estimatedRiskScore >= 55
      ? 'Elevated Estimated Risk'
      : estimatedRiskScore >= 32
        ? 'Moderate Estimated Risk'
        : 'Low Estimated Risk';

  const factors: RiskFactorBreakdown[] = [];

  if (verifiedIncidentPoints > 0) {
    factors.push({
      label: 'Verified incident corridor overlap',
      impactPoints: verifiedIncidentPoints,
      sourceType: 'Verified Data',
      detail: `Corridor passes within 350m of ${incidentExposureCount} reported zone(s), including ${highSeverityCount} high-severity alert(s).`,
    });
  } else if (communityIncidentPoints > 0) {
    factors.push({
      label: 'Unverified community reports near corridor',
      impactPoints: communityIncidentPoints,
      sourceType: 'Community Report',
      detail: `${incidentExposureCount} unverified report(s) within 350m; treat with heightened caution.`,
    });
  } else {
    factors.push({
      label: 'No active incident reports within 350m',
      impactPoints: 0,
      sourceType: 'Verified Data',
      detail: 'No matching incidents in the current database along this corridor.',
    });
  }

  factors.push({
    label:
      timeBand === 'late_night'
        ? 'Late-night visibility & lower footfall'
        : timeBand === 'evening'
          ? 'Evening dusk transition window'
          : 'Daytime transit visibility',
    impactPoints: lightingPenalty,
    sourceType: 'Estimated Context',
    detail:
      timeBand === 'late_night'
        ? 'Estimated higher risk between 22:00–05:00 due to reduced street activity.'
        : timeBand === 'evening'
          ? 'Estimated moderate risk during evening commute hours.'
          : 'Standard daylight footfall context.',
  });

  factors.push({
    label: 'Verified emergency & transit support proximity',
    impactPoints: -hubMitigation,
    sourceType: 'Verified Data',
    detail: `${nearbySafeHubCount} police, hospital, or transit support point(s) located within 450m.`,
  });

  return {
    routeId,
    label,
    summary,
    distanceMeters,
    durationSeconds,
    path,
    estimatedRiskScore,
    riskTier,
    incidentExposureCount,
    highSeverityCount,
    nearbySafeHubCount,
    factors,
    disclaimer: SAFETY_DISCLAIMER,
    dataOrigin,
  };
}

export interface IncidentHotspot {
  id: string;
  city: string;
  center: LatLngPoint;
  count: number;
  maxSeverity: 'low' | 'medium' | 'high';
  categories: string[];
}

export function clusterIncidentHotspots(
  incidents: SafetyIncident[],
  radiusMeters = 600
): IncidentHotspot[] {
  const active = incidents.filter(
    (inc) => inc.status !== 'dismissed' && inc.status !== 'resolved' && inc.category !== 'safe_hub'
  );
  const visited = new Set<string>();
  const hotspots: IncidentHotspot[] = [];

  for (const inc of active) {
    if (visited.has(inc.id)) continue;
    const cluster = [inc];
    visited.add(inc.id);

    for (const candidate of active) {
      if (visited.has(candidate.id)) continue;
      if (
        haversineDistanceMeters(
          { lat: inc.lat, lng: inc.lng },
          { lat: candidate.lat, lng: candidate.lng }
        ) <= radiusMeters
      ) {
        cluster.push(candidate);
        visited.add(candidate.id);
      }
    }

    const avgLat = cluster.reduce((acc, item) => acc + item.lat, 0) / cluster.length;
    const avgLng = cluster.reduce((acc, item) => acc + item.lng, 0) / cluster.length;
    const maxSeverity = cluster.some((c) => c.severity === 'high')
      ? 'high'
      : cluster.some((c) => c.severity === 'medium')
        ? 'medium'
        : 'low';

    hotspots.push({
      id: `hotspot-${inc.id}`,
      city: inc.city,
      center: { lat: avgLat, lng: avgLng },
      count: cluster.length,
      maxSeverity,
      categories: Array.from(new Set(cluster.map((c) => c.category))),
    });
  }

  return hotspots;
}
