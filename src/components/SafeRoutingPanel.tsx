import React, { useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Info,
  Navigation,
  Route as RouteIcon,
  ShieldAlert,
} from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type {
  EvaluatedRoute,
  LatLngPoint,
  TimeBand,
  TravelModeOption,
} from '../types/platform';
import type { CityPreset } from '../data/seedCatalog';

interface SafeRoutingPanelProps {
  cityPreset: CityPreset;
  userLocation: LatLngPoint | null;
  routes: EvaluatedRoute[];
  selectedRouteId: string | null;
  isLoading: boolean;
  error: string | null;
  usedFallback: boolean;
  activeNavigationRoute: EvaluatedRoute | null;
  deviationStatus: { deviated: boolean; deviationMeters: number } | null;
  onComputeRoutes: (params: {
    origin: LatLngPoint;
    destination: LatLngPoint;
    travelMode: TravelModeOption;
    timeBand: TimeBand;
  }) => void;
  onSelectRoute: (routeId: string) => void;
  onStartNavigation: (route: EvaluatedRoute) => void;
  onStopNavigation: () => void;
  onSimulateOffRouteCheck: () => void;
  onTriggerSosFromDeviation: () => void;
}

function PlaceInput({
  id,
  label,
  value,
  onChange,
  onSelectPoint,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  onSelectPoint: (label: string, pt: LatLngPoint) => void;
  placeholder: string;
}) {
  const placesLib = useMapsLibrary('places');
  const [focused, setFocused] = useState(false);
  const { suggestions, resetSession } = useAutocompleteSuggestions(focused ? value : '');

  const handleChoose = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
      if (place.location) {
        const chosenLabel =
          place.displayName || place.formattedAddress || suggestion.placePrediction.text.text;
        onSelectPoint(chosenLabel, {
          lat: place.location.lat(),
          lng: place.location.lng(),
        });
        setFocused(false);
        resetSession();
      }
    } catch (err) {
      console.error('Place fetchFields failed:', err);
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-xs font-medium text-zinc-300 mb-1">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          window.setTimeout(() => setFocused(false), 180);
        }}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500"
      />
      {focused && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full mt-1 z-30 bg-[#15151d] border border-white/15 rounded-xl shadow-2xl max-h-48 overflow-y-auto divide-y divide-white/10">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleChoose(s);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-[#1c1c26]"
                >
                  {pred.text.text}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SafeRoutingPanel({
  cityPreset,
  userLocation,
  routes,
  selectedRouteId,
  isLoading,
  error,
  usedFallback,
  activeNavigationRoute,
  deviationStatus,
  onComputeRoutes,
  onSelectRoute,
  onStartNavigation,
  onStopNavigation,
  onSimulateOffRouteCheck,
  onTriggerSosFromDeviation,
}: SafeRoutingPanelProps) {
  const [originText, setOriginText] = useState(cityPreset.sampleOrigin.label);
  const [originPoint, setOriginPoint] = useState<LatLngPoint>(cityPreset.sampleOrigin.point);
  const [destText, setDestText] = useState(cityPreset.sampleDestination.label);
  const [destPoint, setDestPoint] = useState<LatLngPoint>(cityPreset.sampleDestination.point);
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [timeBand, setTimeBand] = useState<TimeBand>('evening');

  // Keep sample endpoints synced when switching city
  const [lastCity, setLastCity] = useState(cityPreset.name);
  if (cityPreset.name !== lastCity) {
    setLastCity(cityPreset.name);
    setOriginText(cityPreset.sampleOrigin.label);
    setOriginPoint(cityPreset.sampleOrigin.point);
    setDestText(cityPreset.sampleDestination.label);
    setDestPoint(cityPreset.sampleDestination.point);
  }

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    onComputeRoutes({
      origin: originPoint,
      destination: destPoint,
      travelMode,
      timeBand,
    });
  };

  return (
    <div className="space-y-4">
      {activeNavigationRoute && deviationStatus?.deviated && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/40 bg-red-950/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-100">
                Route Deviation Alert ({deviationStatus.deviationMeters}m off planned corridor)
              </p>
              <p className="text-xs text-red-200 mt-0.5">
                Your live GPS position is outside the 250m safety corridor for {activeNavigationRoute.label}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onComputeRoutes({
                  origin: userLocation ?? originPoint,
                  destination: destPoint,
                  travelMode,
                  timeBand,
                })
              }
              className="px-3 py-2 rounded-xl bg-[#15151d] border border-red-500/40 text-xs font-semibold text-red-100 hover:bg-red-950/80 whitespace-nowrap"
            >
              Recalculate
            </button>
            <button
              type="button"
              onClick={onTriggerSosFromDeviation}
              className="px-3 py-2 rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
            >
              Trigger SOS
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleAnalyze}
        className="bg-[#0e0e13] border border-white/10 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-50 flex items-center gap-2">
            <RouteIcon className="w-4 h-4 text-violet-400" />
            Intelligent Safe-Route Planner
          </h2>
          {userLocation && (
            <button
              type="button"
              onClick={() => {
                setOriginText(
                  `Current GPS (${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)})`
                );
                setOriginPoint(userLocation);
              }}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 underline whitespace-nowrap"
            >
              Use my GPS as origin
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <PlaceInput
            id="route-origin-input"
            label="Origin"
            value={originText}
            onChange={setOriginText}
            onSelectPoint={(label, pt) => {
              setOriginText(label);
              setOriginPoint(pt);
            }}
            placeholder="Search origin in India"
          />
          <PlaceInput
            id="route-destination-input"
            label="Destination"
            value={destText}
            onChange={setDestText}
            onSelectPoint={(label, pt) => {
              setDestText(label);
              setDestPoint(pt);
            }}
            placeholder="Search destination in India"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="travel-mode-select" className="block text-xs font-medium text-zinc-300 mb-1">
              Travel Mode
            </label>
            <select
              id="travel-mode-select"
              value={travelMode}
              onChange={(e) => setTravelMode(e.target.value as TravelModeOption)}
              className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              <option value="DRIVING">Cab / Car (Driving)</option>
              <option value="WALKING">Walking</option>
              <option value="TWO_WHEELER">Two-Wheeler</option>
              <option value="TRANSIT">Public Transit</option>
            </select>
          </div>

          <div>
            <label htmlFor="time-band-select" className="block text-xs font-medium text-zinc-300 mb-1">
              Travel Window
            </label>
            <select
              id="time-band-select"
              value={timeBand}
              onChange={(e) => setTimeBand(e.target.value as TimeBand)}
              className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              <option value="day">Daytime (06:00–18:00)</option>
              <option value="evening">Evening (18:00–22:00)</option>
              <option value="late_night">Late Night (22:00–06:00)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Compass className="w-4 h-4" />
            {isLoading ? 'Analyzing Corridors...' : 'Analyze Safe Routes'}
          </button>
        </div>

        {error && (
          <p className="text-xs text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-xl px-3 py-2">
            {error}
          </p>
        )}
      </form>

      {routes.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-50">
              Route Alternatives & Explainable Risk Comparison
            </h3>
            <span className="text-xs text-zinc-400">
              {usedFallback ? 'Estimated corridor geometry' : 'Google Routes API'} · Lower risk score preferred
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {routes.map((route) => {
              const isSelected = route.routeId === selectedRouteId;
              const isNavigating = activeNavigationRoute?.routeId === route.routeId;
              const riskTone =
                route.estimatedRiskScore >= 55
                  ? 'text-red-300 border-red-500/35 bg-red-950/40'
                  : route.estimatedRiskScore >= 32
                    ? 'text-amber-200 border-amber-500/35 bg-amber-950/40'
                    : 'text-blue-200 border-blue-500/35 bg-blue-950/40';

              return (
                <div
                  key={route.routeId}
                  className={`rounded-2xl border p-4 bg-[#0e0e13] transition-colors ${
                    isSelected ? 'border-violet-500 ring-1 ring-violet-500' : 'border-white/10'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectRoute(route.routeId)}
                        className="text-left text-sm font-semibold text-zinc-50 hover:text-violet-300"
                      >
                        {route.label}
                      </button>
                      <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                        {(route.distanceMeters / 1000).toFixed(2)} km ·{' '}
                        {Math.max(1, Math.round(route.durationSeconds / 60))} mins ·{' '}
                        {route.incidentExposureCount} incident overlap(s) ·{' '}
                        {route.nearbySafeHubCount} nearby support hub(s)
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold font-mono-tabular ${riskTone}`}
                      >
                        Risk {route.estimatedRiskScore}/100 · {route.riskTier}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
                    {route.factors.map((factor, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-3 text-xs">
                        <div>
                          <span className="font-medium text-zinc-200">{factor.label}</span>
                          <span className="text-zinc-500 mx-1.5">·</span>
                          <span className="text-zinc-400">{factor.sourceType}</span>
                          <p className="text-zinc-400 mt-0.5">{factor.detail}</p>
                        </div>
                        <span className="font-mono-tabular font-semibold text-zinc-200 shrink-0">
                          {factor.impactPoints > 0 ? `+${factor.impactPoints}` : factor.impactPoints}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectRoute(route.routeId)}
                      className="text-xs font-medium text-zinc-400 hover:text-zinc-100"
                    >
                      {isSelected ? 'Highlighted on map' : 'Highlight on map'}
                    </button>

                    <div className="flex items-center gap-2">
                      {isNavigating ? (
                        <>
                          <button
                            type="button"
                            onClick={onSimulateOffRouteCheck}
                            className="px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-950/50 text-xs font-medium text-amber-200 hover:bg-amber-950/80"
                          >
                            Test Deviation Alert
                          </button>
                          <button
                            type="button"
                            onClick={onStopNavigation}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Stop Active Route
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onStartNavigation(route)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          Start Monitored Route
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#15151d] px-3 py-2.5 text-xs text-zinc-300">
            <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-zinc-100">Transparency Notice:</strong> Risk scores combine verified incident records, unverified community reports, and estimated lighting/footfall context. No route is guaranteed safe.
            </span>
          </div>
        </div>
      )}

      {routes.length === 0 && !isLoading && (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0e0e13] p-5 text-center space-y-1.5">
          <AlertTriangle className="w-5 h-5 text-violet-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-100">
            Select origin and destination to compare route safety
          </p>
          <p className="text-xs text-zinc-400">
            Alternatives are scored against local incident hotspots, time-of-day context, and nearby police or transit hubs.
          </p>
        </div>
      )}
    </div>
  );
}
