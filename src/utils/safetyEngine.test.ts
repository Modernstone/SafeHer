import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkRouteDeviation,
  clusterIncidentHotspots,
  distanceToRouteMeters,
  haversineDistanceMeters,
  scoreRouteSafety,
} from './safetyEngine';
import type { EmergencyFacility, SafetyIncident } from '../types/platform';

const sampleIncidents: SafetyIncident[] = [
  {
    id: 'i1',
    reporterId: 'u1',
    city: 'Bengaluru',
    category: 'poor_lighting',
    severity: 'high',
    title: 'Dark stretch',
    description: 'No working street lights on service road.',
    lat: 12.975,
    lng: 77.62,
    occurredTimeBand: 'late_night',
    status: 'verified',
    createdAt: '2026-12-10T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  },
  {
    id: 'i2',
    reporterId: 'u2',
    city: 'Bengaluru',
    category: 'harassment',
    severity: 'medium',
    title: 'Evening loitering',
    description: 'Reported loitering near corner bus stop.',
    lat: 12.9755,
    lng: 77.6205,
    occurredTimeBand: 'evening',
    status: 'unverified',
    createdAt: '2026-12-11T00:00:00Z',
    updatedAt: '2026-12-11T00:00:00Z',
  },
];

const sampleFacilities: EmergencyFacility[] = [
  {
    id: 'f1',
    name: 'Indiranagar Police Station',
    type: 'police',
    city: 'Bengaluru',
    address: '12th Main',
    lat: 12.9735,
    lng: 77.6412,
    source: 'verified_directory',
  },
];

test('haversineDistanceMeters computes realistic Bengaluru corridor distance', () => {
  const dist = haversineDistanceMeters(
    { lat: 12.9784, lng: 77.6408 },
    { lat: 12.9756, lng: 77.6066 }
  );
  assert.ok(dist > 3400 && dist < 4100, `Expected ~3.7km, got ${dist}`);
});

test('checkRouteDeviation triggers when user moves >250m off route', () => {
  const path = [
    { lat: 12.975, lng: 77.61 },
    { lat: 12.975, lng: 77.64 },
  ];
  const onRoute = checkRouteDeviation({ lat: 12.9755, lng: 77.625 }, path);
  assert.equal(onRoute.deviated, false);
  assert.ok(onRoute.deviationMeters < 100);

  const offRoute = checkRouteDeviation({ lat: 12.979, lng: 77.625 }, path);
  assert.equal(offRoute.deviated, true);
  assert.ok(offRoute.deviationMeters > 250);
});

test('scoreRouteSafety penalizes incident overlap and late_night context with explainable factors', () => {
  const riskyPath = [
    { lat: 12.975, lng: 77.615 },
    { lat: 12.975, lng: 77.625 },
  ];
  const safePath = [
    { lat: 12.973, lng: 77.638 },
    { lat: 12.974, lng: 77.642 },
  ];

  const riskyEval = scoreRouteSafety({
    routeId: 'r-risky',
    label: 'Direct Underpass',
    summary: 'Via dark service lane',
    path: riskyPath,
    distanceMeters: 1200,
    durationSeconds: 900,
    incidents: sampleIncidents,
    timeBand: 'late_night',
    facilities: sampleFacilities,
    dataOrigin: 'corridor_fallback',
  });

  const saferEval = scoreRouteSafety({
    routeId: 'r-safe',
    label: 'Main Avenue',
    summary: 'Past police station',
    path: safePath,
    distanceMeters: 1400,
    durationSeconds: 960,
    incidents: sampleIncidents,
    timeBand: 'day',
    facilities: sampleFacilities,
    dataOrigin: 'corridor_fallback',
  });

  assert.ok(riskyEval.estimatedRiskScore > saferEval.estimatedRiskScore);
  assert.equal(riskyEval.incidentExposureCount, 2);
  assert.equal(saferEval.incidentExposureCount, 0);
  assert.ok(saferEval.nearbySafeHubCount >= 1);
  assert.match(riskyEval.disclaimer, /Never a guarantee of personal safety/i);
  assert.ok(distanceToRouteMeters({ lat: 12.975, lng: 77.62 }, riskyPath) < 10);
});

test('clusterIncidentHotspots groups nearby active incidents into a single hotspot', () => {
  const clusters = clusterIncidentHotspots(sampleIncidents, 600);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].count, 2);
  assert.equal(clusters[0].maxSeverity, 'high');
});
