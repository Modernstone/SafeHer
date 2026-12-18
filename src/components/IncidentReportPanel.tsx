import React, { useEffect, useState } from 'react';
import { AlertCircle, MapPin, PlusCircle, ShieldCheck } from 'lucide-react';
import type {
  IncidentCategory,
  IncidentSeverity,
  LatLngPoint,
  SafetyIncident,
  TimeBand,
} from '../types/platform';
import { validateIncidentInput } from '../utils/validation';

interface IncidentReportPanelProps {
  city: string;
  defaultPoint: LatLngPoint;
  pinnedPoint: LatLngPoint | null;
  pinModeActive: boolean;
  isSignedIn: boolean;
  incidents: SafetyIncident[];
  onTogglePinMode: () => void;
  onUseCurrentGps: () => LatLngPoint | null;
  onSignIn: () => void;
  onSubmitIncident: (input: {
    city: string;
    category: IncidentCategory;
    severity: IncidentSeverity;
    title: string;
    description: string;
    lat: number;
    lng: number;
    occurredTimeBand: TimeBand;
  }) => Promise<void>;
}

const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  harassment: 'Harassment',
  poor_lighting: 'Poor Street Lighting',
  stalking: 'Stalking / Following',
  unsafe_transit: 'Unsafe Transit / Stop',
  suspicious_activity: 'Suspicious Activity',
  safe_hub: 'Safe Hub / Well-Lit Spot',
};

export function IncidentReportPanel({
  city,
  defaultPoint,
  pinnedPoint,
  pinModeActive,
  isSignedIn,
  incidents,
  onTogglePinMode,
  onUseCurrentGps,
  onSignIn,
  onSubmitIncident,
}: IncidentReportPanelProps) {
  const [category, setCategory] = useState<IncidentCategory>('poor_lighting');
  const [severity, setSeverity] = useState<IncidentSeverity>('medium');
  const [timeBand, setTimeBand] = useState<TimeBand>('evening');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coords, setCoords] = useState<LatLngPoint>(defaultPoint);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (pinnedPoint) {
      setCoords(pinnedPoint);
    }
  }, [pinnedPoint]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const check = validateIncidentInput({
      title,
      description,
      city,
      lat: coords.lat,
      lng: coords.lng,
    });
    if (!check.valid) {
      setError(check.error ?? 'Invalid incident report.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitIncident({
        city,
        category,
        severity,
        title: title.trim(),
        description: description.trim(),
        lat: coords.lat,
        lng: coords.lng,
        occurredTimeBand: timeBand,
      });
      setTitle('');
      setDescription('');
      setSuccessMsg('Incident report recorded with unverified community status and plotted on the safety map.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save incident report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Report Incident or Safe Hub</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Reports improve route risk scoring and highlight hotspot clusters for commuters in {city}.
            </p>
          </div>

          {!isSignedIn ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-sm text-slate-700">
                Sign in with Google to submit verified community safety reports.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Sign in with Google
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <div className="text-xs">
                  <span className="text-slate-500">Coordinates:</span>{' '}
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const gps = onUseCurrentGps();
                      if (gps) setCoords(gps);
                    }}
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    Use GPS
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePinMode}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                      pinModeActive
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {pinModeActive ? 'Click Map Now' : 'Pick on Map'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inc-category" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="inc-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inc-severity" className="block text-xs font-medium text-slate-700 mb-1">
                    Severity
                  </label>
                  <select
                    id="inc-severity"
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="inc-timeband" className="block text-xs font-medium text-slate-700 mb-1">
                  Time Observed
                </label>
                <select
                  id="inc-timeband"
                  value={timeBand}
                  onChange={(e) => setTimeBand(e.target.value as TimeBand)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="day">Daytime (06:00–18:00)</option>
                  <option value="evening">Evening (18:00–22:00)</option>
                  <option value="late_night">Late Night (22:00–06:00)</option>
                </select>
              </div>

              <div>
                <label htmlFor="inc-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Short Summary
                </label>
                <input
                  id="inc-title"
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Broken streetlight near metro exit gate 2"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="inc-description" className="block text-xs font-medium text-slate-700 mb-1">
                  Details
                </label>
                <textarea
                  id="inc-description"
                  rows={3}
                  maxLength={600}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe visibility, crowd presence, or safety conditions..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {error}
                </p>
              )}
              {successMsg && (
                <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2">
                  {successMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60"
              >
                <PlusCircle className="w-4 h-4" />
                {submitting ? 'Submitting Report...' : 'Submit Safety Report'}
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="lg:col-span-7 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Recent Reports & Verified Safety Markers ({incidents.length})
          </h3>
          <span className="text-xs text-slate-500">All cities · Sorted by latest</span>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl bg-white overflow-hidden">
          {incidents.map((inc) => (
            <div key={inc.id} className="p-4 space-y-1.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  {inc.category === 'safe_hub' ? (
                    <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  ) : (
                    <AlertCircle
                      className={`w-4 h-4 shrink-0 ${
                        inc.severity === 'high'
                          ? 'text-red-600'
                          : inc.severity === 'medium'
                            ? 'text-amber-600'
                            : 'text-sky-600'
                      }`}
                    />
                  )}
                  <h4 className="text-sm font-semibold text-slate-900">{inc.title}</h4>
                </div>
                <span className="text-xs font-medium text-slate-600 shrink-0 capitalize">
                  {inc.status}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {inc.city} · {CATEGORY_LABELS[inc.category]} · {inc.severity} severity ·{' '}
                {inc.occurredTimeBand.replace('_', ' ')}
              </p>
              <p className="text-sm text-slate-700 leading-relaxed">{inc.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
