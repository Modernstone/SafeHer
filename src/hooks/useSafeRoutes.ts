import { useCallback, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type {
  EmergencyFacility,
  EvaluatedRoute,
  LatLngPoint,
  SafetyIncident,
  TimeBand,
  TravelModeOption,
} from '../types/platform';
import { haversineDistanceMeters, scoreRouteSafety } from '../utils/safetyEngine';

interface ComputeParams {
  origin: LatLngPoint;
  destination: LatLngPoint;
  travelMode: TravelModeOption;
  timeBand: TimeBand;
  incidents: SafetyIncident[];
  facilities: EmergencyFacility[];
}

function buildFallbackRoutes(params: ComputeParams): EvaluatedRoute[] {
  const { origin, destination, travelMode, timeBand, incidents, facilities } = params;
  const directDistance = Math.max(400, Math.round(haversineDistanceMeters(origin, destination)));
  const speedMetersPerSec =
    travelMode === 'WALKING' ? 1.35 : travelMode === 'TRANSIT' ? 6.5 : 8.5;

  const midDirect: LatLngPoint = {
    lat: (origin.lat + destination.lat) / 2,
    lng: (origin.lng + destination.lng) / 2,
  };
  const midDetourNorth: LatLngPoint = {
    lat: midDirect.lat + 0.0045,
    lng: midDirect.lng - 0.0035,
  };
  const midDetourSouth: LatLngPoint = {
    lat: midDirect.lat - 0.0042,
    lng: midDirect.lng + 0.0038,
  };

  const candidates = [
    {
      id: 'corridor-primary',
      label: 'Primary Direct Corridor',
      summary: 'Shortest path via direct arterial streets',
      path: [origin, midDirect, destination],
      distanceMeters: Math.round(directDistance * 1.12),
    },
    {
      id: 'corridor-main-avenue',
      label: 'Main Avenue Alternative',
      summary: 'Slightly longer bypass along commercial roads',
      path: [origin, midDetourNorth, destination],
      distanceMeters: Math.round(directDistance * 1.26),
    },
    {
      id: 'corridor-transit-link',
      label: 'Transit-Adjacent Corridor',
      summary: 'Secondary connector passing transit & commercial hubs',
      path: [origin, midDetourSouth, destination],
      distanceMeters: Math.round(directDistance * 1.31),
    },
  ];

  return candidates
    .map((c) =>
      scoreRouteSafety({
        routeId: c.id,
        label: c.label,
        summary: c.summary,
        path: c.path,
        distanceMeters: c.distanceMeters,
        durationSeconds: Math.round(c.distanceMeters / speedMetersPerSec),
        incidents,
        timeBand,
        facilities,
        dataOrigin: 'corridor_fallback',
      })
    )
    .sort((a, b) => a.estimatedRiskScore - b.estimatedRiskScore);
}

export function useSafeRoutes() {
  const routesLib = useMapsLibrary('routes');
  const [routes, setRoutes] = useState<EvaluatedRoute[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  const computeSafeRoutes = useCallback(
    async (params: ComputeParams) => {
      const requestKey = [
        `${params.origin.lat.toFixed(5)},${params.origin.lng.toFixed(5)}`,
        `${params.destination.lat.toFixed(5)},${params.destination.lng.toFixed(5)}`,
        params.travelMode,
        params.timeBand,
        params.incidents.length,
      ].join('|');

      if (lastFetchedKeyRef.current === requestKey && routes.length > 0) {
        return;
      }

      lastFetchedKeyRef.current = requestKey;
      const requestId = ++requestIdRef.current;

      setIsLoading(true);
      setError(null);
      setUsedFallback(false);

      if (!routesLib) {
        const fallback = buildFallbackRoutes(params);
        setRoutes(fallback);
        setUsedFallback(true);
        setIsLoading(false);
        return;
      }

      try {
        const request: google.maps.routes.ComputeRoutesRequest = {
          origin: { lat: params.origin.lat, lng: params.origin.lng },
          destination: { lat: params.destination.lat, lng: params.destination.lng },
          travelMode: params.travelMode as google.maps.TravelModeString,
          computeAlternativeRoutes: true,
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
        };

        const response = await routesLib.Route.computeRoutes(request);
        if (requestId !== requestIdRef.current) return;

        if (!response.routes || response.routes.length === 0) {
          const fallback = buildFallbackRoutes(params);
          setRoutes(fallback);
          setUsedFallback(true);
          setIsLoading(false);
          return;
        }

        const evaluated: EvaluatedRoute[] = response.routes.map((route, idx) => {
          const rawPath = (route.path ?? []).map((pt) => {
            const anyPt = pt as unknown as { lat: number | (() => number); lng: number | (() => number) };
            return {
              lat: typeof anyPt.lat === 'function' ? anyPt.lat() : Number(anyPt.lat),
              lng: typeof anyPt.lng === 'function' ? anyPt.lng() : Number(anyPt.lng),
            };
          });
          const path =
            rawPath.length >= 2 ? rawPath : [params.origin, params.destination];
          const distanceMeters = route.distanceMeters ?? Math.round(haversineDistanceMeters(params.origin, params.destination));
          const durationSeconds = Math.round((route.durationMillis ?? 600_000) / 1000);

          return scoreRouteSafety({
            routeId: `gmp-route-${idx + 1}`,
            label: idx === 0 ? 'Google Maps Primary Route' : `Alternative Route ${idx}`,
            summary: `Live Google Routes API path (${(distanceMeters / 1000).toFixed(1)} km)`,
            path,
            distanceMeters,
            durationSeconds,
            incidents: params.incidents,
            timeBand: params.timeBand,
            facilities: params.facilities,
            dataOrigin: 'google_routes_api',
          });
        });

        evaluated.sort((a, b) => a.estimatedRiskScore - b.estimatedRiskScore);
        setRoutes(evaluated);
        setIsLoading(false);
      } catch (err: unknown) {
        if (requestId !== requestIdRef.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Provide transparent corridor fallback while surfacing notice
        const fallback = buildFallbackRoutes(params);
        setRoutes(fallback);
        setUsedFallback(true);
        setError('Live Google Routes API unavailable; showing corridor risk estimate.');
        setIsLoading(false);
      }
    },
    [routesLib, routes.length]
  );

  const clearRoutes = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setRoutes([]);
    setError(null);
    setUsedFallback(false);
  }, []);

  return {
    routes,
    isLoading,
    error,
    usedFallback,
    computeSafeRoutes,
    clearRoutes,
  };
}
