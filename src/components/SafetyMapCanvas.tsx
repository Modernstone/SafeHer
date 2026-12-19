import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import type {
  Accommodation,
  EmergencyFacility,
  EvaluatedRoute,
  LatLngPoint,
  SafetyIncident,
  SosEvent,
} from '../types/platform';
import { clusterIncidentHotspots } from '../utils/safetyEngine';

interface SafetyMapCanvasProps {
  center: LatLngPoint;
  userLocation: LatLngPoint | null;
  incidents: SafetyIncident[];
  facilities: EmergencyFacility[];
  accommodations: Accommodation[];
  activeSos: SosEvent | null;
  routes: EvaluatedRoute[];
  selectedRouteId: string | null;
  showStaysOnMap: boolean;
  showHotspots: boolean;
  pinModeActive: boolean;
  onMapClickForPin?: (point: LatLngPoint) => void;
  onSelectStay?: (stay: Accommodation) => void;
}

type SelectedPin =
  | { kind: 'incident'; item: SafetyIncident }
  | { kind: 'facility'; item: EmergencyFacility }
  | { kind: 'stay'; item: Accommodation }
  | { kind: 'sos'; item: SosEvent };

function MapOverlaysController({
  center,
  routes,
  selectedRouteId,
  incidents,
  showHotspots,
}: {
  center: LatLngPoint;
  routes: EvaluatedRoute[];
  selectedRouteId: string | null;
  incidents: SafetyIncident[];
  showHotspots: boolean;
}) {
  const map = useMap();
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const lastCenterRef = useRef<string>('');

  // Smooth pan when city center changes explicitly
  useEffect(() => {
    if (!map) return;
    const key = `${center.lat.toFixed(4)},${center.lng.toFixed(4)}`;
    if (lastCenterRef.current !== key) {
      lastCenterRef.current = key;
      map.panTo(center);
    }
  }, [map, center]);

  // Render evaluated route polylines
  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || routes.length === 0 || typeof google === 'undefined') return;

    const bounds = new google.maps.LatLngBounds();

    routes.forEach((route) => {
      const isSelected = route.routeId === selectedRouteId;
      const strokeColor = isSelected
        ? route.estimatedRiskScore >= 55
          ? '#f59e0b'
          : '#3b82f6'
        : '#52525b';

      const polyline = new google.maps.Polyline({
        path: route.path,
        geodesic: true,
        strokeColor,
        strokeOpacity: isSelected ? 0.95 : 0.45,
        strokeWeight: isSelected ? 6 : 4,
        zIndex: isSelected ? 10 : 2,
      });
      polyline.setMap(map);
      polylinesRef.current.push(polyline);
      route.path.forEach((pt) => bounds.extend(pt));
    });

    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, 48);
    }

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routes, selectedRouteId]);

  // Render hotspot risk circles
  useEffect(() => {
    circlesRef.current.forEach((c) => c.setMap(null));
    circlesRef.current = [];

    if (!map || !showHotspots || typeof google === 'undefined') return;

    const hotspots = clusterIncidentHotspots(incidents, 600);
    hotspots.forEach((spot) => {
      const fillColor =
        spot.maxSeverity === 'high'
          ? '#dc2626'
          : spot.maxSeverity === 'medium'
            ? '#d97706'
            : '#0284c7';

      const circle = new google.maps.Circle({
        map,
        center: spot.center,
        radius: 360 + spot.count * 60,
        fillColor,
        fillOpacity: 0.14,
        strokeColor: fillColor,
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        clickable: false,
      });
      circlesRef.current.push(circle);
    });

    return () => {
      circlesRef.current.forEach((c) => c.setMap(null));
      circlesRef.current = [];
    };
  }, [map, incidents, showHotspots]);

  return null;
}

function InteractiveMarker({
  position,
  title,
  background,
  borderColor,
  glyphColor,
  glyphText,
  onSelect,
  isSelected,
  infoContent,
  onCloseInfo,
}: {
  position: LatLngPoint;
  title: string;
  background: string;
  borderColor: string;
  glyphColor: string;
  glyphText: string;
  onSelect: () => void;
  isSelected: boolean;
  infoContent: React.ReactNode;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker ref={markerRef} position={position} title={title} onClick={onSelect}>
        <Pin
          background={background}
          borderColor={borderColor}
          glyphColor={glyphColor}
          glyphText={glyphText}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onCloseInfo}>
          {infoContent}
        </InfoWindow>
      )}
    </>
  );
}

export function SafetyMapCanvas({
  center,
  userLocation,
  incidents,
  facilities,
  accommodations,
  activeSos,
  routes,
  selectedRouteId,
  showStaysOnMap,
  showHotspots,
  pinModeActive,
  onMapClickForPin,
  onSelectStay,
}: SafetyMapCanvasProps) {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();
  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);

  const visibleIncidents = useMemo(
    () => incidents.filter((inc) => inc.status !== 'dismissed'),
    [incidents]
  );

  const mapsFailed =
    status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE;

  if (mapsFailed) {
    return (
      <div
        data-testid="safety-map-fallback"
        className="w-full h-[420px] lg:h-[560px] rounded-2xl border border-white/10 bg-[#0e0e13] p-6 flex flex-col justify-between"
      >
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
            Map Tile Fallback View
          </p>
          <h3 className="text-base font-semibold text-zinc-50">
            Geospatial Coordinates & Active Safety Layers
          </h3>
          <p className="text-sm text-zinc-300 max-w-xl">
            Interactive Google Map tiles could not be initialized in this session. All GPS coordinates, safety risk scoring, and incident proximity layers remain operational below.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
          <div className="bg-[#15151d] border border-white/10 rounded-xl p-3">
            <p className="text-xs text-zinc-400">Focus Center</p>
            <p className="text-sm font-mono-tabular font-semibold text-zinc-50 mt-1">
              {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
            </p>
          </div>
          <div className="bg-[#15151d] border border-white/10 rounded-xl p-3">
            <p className="text-xs text-zinc-400">Active Incidents</p>
            <p className="text-sm font-mono-tabular font-semibold text-zinc-50 mt-1">
              {visibleIncidents.length} mapped reports
            </p>
          </div>
          <div className="bg-[#15151d] border border-white/10 rounded-xl p-3">
            <p className="text-xs text-zinc-400">Support Facilities</p>
            <p className="text-sm font-mono-tabular font-semibold text-zinc-50 mt-1">
              {facilities.length} police / hospital / metro
            </p>
          </div>
        </div>

        <p className="text-xs text-zinc-400">
          Ensure VITE_GOOGLE_MAPS_API_KEY is active with Maps JavaScript API enabled.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="safety-map-container"
      className="relative w-full h-[420px] lg:h-[560px] rounded-2xl overflow-hidden border border-white/10 bg-[#0e0e13]"
    >
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0e0e13]/90 text-sm text-zinc-300">
          Loading interactive geospatial safety map...
        </div>
      )}

      {pinModeActive && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-medium shadow-md">
          Click anywhere on the map to place the incident coordinates
        </div>
      )}

      <GoogleMap
        mapId="DEMO_MAP_ID"
        colorScheme="DARK"
        defaultCenter={center}
        defaultZoom={13}
        gestureHandling="greedy"
        streetViewControl={false}
        mapTypeControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(ev) => {
          if (pinModeActive && ev.detail.latLng && onMapClickForPin) {
            onMapClickForPin({
              lat: Number(ev.detail.latLng.lat.toFixed(6)),
              lng: Number(ev.detail.latLng.lng.toFixed(6)),
            });
          }
        }}
      >
        <MapOverlaysController
          center={center}
          routes={routes}
          selectedRouteId={selectedRouteId}
          incidents={visibleIncidents}
          showHotspots={showHotspots}
        />

        {userLocation && (
          <AdvancedMarker position={userLocation} title="Your current GPS position">
            <div className="w-5 h-5 rounded-full bg-blue-500 border-2 border-white shadow-md flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-white" />
            </div>
          </AdvancedMarker>
        )}

        {activeSos && (
          <InteractiveMarker
            position={{ lat: activeSos.lat, lng: activeSos.lng }}
            title={`Active SOS: ${activeSos.userName}`}
            background="#dc2626"
            borderColor="#7f1d1d"
            glyphColor="#ffffff"
            glyphText="SOS"
            isSelected={selectedPin?.kind === 'sos' && selectedPin.item.id === activeSos.id}
            onSelect={() => setSelectedPin({ kind: 'sos', item: activeSos })}
            onCloseInfo={() => setSelectedPin(null)}
            infoContent={
              <div className="text-xs space-y-1 text-zinc-100">
                <p className="font-semibold text-red-400">Active SOS Alert</p>
                <p className="font-medium text-zinc-50">{activeSos.userName}</p>
                <p className="text-zinc-400">{activeSos.addressLabel}</p>
              </div>
            }
          />
        )}

        {visibleIncidents.map((inc) => {
          const isSafeHub = inc.category === 'safe_hub';
          const bg = isSafeHub
            ? '#7c3aed'
            : inc.severity === 'high'
              ? '#dc2626'
              : inc.severity === 'medium'
                ? '#d97706'
                : '#2563eb';
          const border = isSafeHub ? '#4c1d95' : '#09090b';

          return (
            <InteractiveMarker
              key={inc.id}
              position={{ lat: inc.lat, lng: inc.lng }}
              title={inc.title}
              background={bg}
              borderColor={border}
              glyphColor="#ffffff"
              glyphText={isSafeHub ? 'S' : '!'}
              isSelected={selectedPin?.kind === 'incident' && selectedPin.item.id === inc.id}
              onSelect={() => setSelectedPin({ kind: 'incident', item: inc })}
              onCloseInfo={() => setSelectedPin(null)}
              infoContent={
                <div className="text-xs space-y-1.5 text-zinc-100">
                  <p className="font-semibold text-zinc-50">{inc.title}</p>
                  <p className="text-zinc-400 capitalize">
                    {inc.category.replace('_', ' ')} · {inc.severity} · {inc.status}
                  </p>
                  <p className="text-zinc-300 leading-relaxed">{inc.description}</p>
                </div>
              }
            />
          );
        })}

        {facilities.map((fac) => (
          <InteractiveMarker
            key={fac.id}
            position={{ lat: fac.lat, lng: fac.lng }}
            title={fac.name}
            background="#2563eb"
            borderColor="#1e3a8a"
            glyphColor="#ffffff"
            glyphText={fac.type === 'police' ? 'P' : fac.type === 'hospital' ? 'H' : 'M'}
            isSelected={selectedPin?.kind === 'facility' && selectedPin.item.id === fac.id}
            onSelect={() => setSelectedPin({ kind: 'facility', item: fac })}
            onCloseInfo={() => setSelectedPin(null)}
            infoContent={
              <div className="text-xs space-y-1 text-zinc-100">
                <p className="font-semibold text-zinc-50">{fac.name}</p>
                <p className="text-zinc-400 capitalize">
                  {fac.type.replace('_', ' ')} ·{' '}
                  {fac.source === 'google_places' ? 'Google Places' : 'Verified Directory'}
                </p>
                <p className="text-zinc-300">{fac.address}</p>
                {fac.phone && (
                  <a href={`tel:${fac.phone}`} className="text-blue-400 hover:text-blue-300 font-medium underline block">
                    Call {fac.phone}
                  </a>
                )}
              </div>
            }
          />
        ))}

        {showStaysOnMap &&
          accommodations.map((stay) => (
            <InteractiveMarker
              key={stay.id}
              position={{ lat: stay.lat, lng: stay.lng }}
              title={stay.name}
              background={stay.verificationStatus === 'verified' ? '#7c3aed' : '#52525b'}
              borderColor="#09090b"
              glyphColor="#ffffff"
              glyphText="₹"
              isSelected={selectedPin?.kind === 'stay' && selectedPin.item.id === stay.id}
              onSelect={() => setSelectedPin({ kind: 'stay', item: stay })}
              onCloseInfo={() => setSelectedPin(null)}
              infoContent={
                <div className="text-xs space-y-1.5 text-zinc-100">
                  <p className="font-semibold text-zinc-50">{stay.name}</p>
                  <p className="text-zinc-300">
                    {stay.verificationStatus === 'verified' ? 'Verified Stay' : 'Pending Review'} · ₹
                    {stay.priceInr.toLocaleString('en-IN')}/{stay.priceUnit}
                  </p>
                  <p className="text-zinc-400">{stay.locality}</p>
                  {onSelectStay && (
                    <button
                      type="button"
                      onClick={() => onSelectStay(stay)}
                      className="text-violet-400 hover:text-violet-300 font-semibold hover:underline"
                    >
                      Inspect safety details
                    </button>
                  )}
                </div>
              }
            />
          ))}
      </GoogleMap>
    </div>
  );
}
