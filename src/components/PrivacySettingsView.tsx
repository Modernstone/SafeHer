import React, { useState } from 'react';
import { Lock, Save, Shield, Trash2 } from 'lucide-react';
import { INDIA_CITIES } from '../data/seedCatalog';
import type {
  LocationHistoryPoint,
  RetentionPolicy,
  UserPrivateInfo,
  UserProfile,
} from '../types/platform';

interface PrivacySettingsViewProps {
  isSignedIn: boolean;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  locationHistory: LocationHistoryPoint[];
  onSignIn: () => void;
  onSaveProfile: (updates: {
    displayName: string;
    city: string;
    trackingConsent: boolean;
    retentionPolicy: RetentionPolicy;
    role?: 'user' | 'provider';
  }) => Promise<void>;
  onSavePrivateInfo: (updates: { phone?: string; emergencyNote?: string }) => Promise<void>;
  onPurgeHistory: () => Promise<void>;
}

export function PrivacySettingsView({
  isSignedIn,
  profile,
  privateInfo,
  locationHistory,
  onSignIn,
  onSaveProfile,
  onSavePrivateInfo,
  onPurgeHistory,
}: PrivacySettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [city, setCity] = useState(profile?.city ?? 'Bengaluru');
  const [role, setRole] = useState<'user' | 'provider'>(
    profile?.role === 'provider' ? 'provider' : 'user'
  );
  const [trackingConsent, setTrackingConsent] = useState(profile?.trackingConsent ?? false);
  const [retentionPolicy, setRetentionPolicy] = useState<RetentionPolicy>(
    profile?.retentionPolicy ?? '7d'
  );
  const [phone, setPhone] = useState(privateInfo?.phone ?? '');
  const [emergencyNote, setEmergencyNote] = useState(privateInfo?.emergencyNote ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isSignedIn || !profile) {
    return (
      <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-8 h-8 text-violet-400 mx-auto" />
        <h2 className="text-lg font-semibold text-zinc-50">Privacy, GPS Consent & Account</h2>
        <p className="text-sm text-zinc-300">
          Sign in with Google to manage your isolated emergency phone record, location-sharing consent, and data retention controls.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveProfile({
        displayName,
        city,
        trackingConsent,
        retentionPolicy,
        role: profile.role === 'admin' ? undefined : role,
      });
      await onSavePrivateInfo({ phone, emergencyNote });
      setFeedback('Profile and privacy preferences saved securely.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="lg:col-span-7 bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-50">
              Profile & Isolated Emergency Info
            </h2>
            <p className="text-xs text-zinc-400">
              Role: <span className="font-semibold capitalize text-zinc-200">{profile.role}</span> · Email:{' '}
              {privateInfo?.email}
            </p>
          </div>
          <Shield className="w-5 h-5 text-blue-400" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-zinc-300 mb-1">
              Display Name
            </label>
            <input
              id="prof-name"
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
            />
          </div>
          <div>
            <label htmlFor="prof-city" className="block text-xs font-medium text-zinc-300 mb-1">
              Default City
            </label>
            <select
              id="prof-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
            >
              {INDIA_CITIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="prof-phone" className="block text-xs font-medium text-zinc-300 mb-1">
              Emergency Phone (PII Isolated)
            </label>
            <input
              id="prof-phone"
              type="tel"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500 font-mono-tabular"
            />
          </div>

          {profile.role !== 'admin' && (
            <div>
              <label htmlFor="prof-role" className="block text-xs font-medium text-zinc-300 mb-1">
                Account Mode
              </label>
              <select
                id="prof-role"
                value={role}
                onChange={(e) => setRole(e.target.value as 'user' | 'provider')}
                className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
              >
                <option value="user">Working Woman / Commuter</option>
                <option value="provider">Accommodation Provider</option>
              </select>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="prof-med" className="block text-xs font-medium text-zinc-300 mb-1">
            Private Emergency Note (Blood group, allergies — owner & admin only)
          </label>
          <textarea
            id="prof-med"
            rows={2}
            maxLength={300}
            value={emergencyNote}
            onChange={(e) => setEmergencyNote(e.target.value)}
            placeholder="Optional note visible strictly to you and emergency responders"
            className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500"
          />
        </div>

        <div className="border-t border-white/10 pt-4 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-50">
            Location Consent & Data Retention
          </h3>
          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={trackingConsent}
              onChange={(e) => setTrackingConsent(e.target.checked)}
              className="mt-0.5 rounded border-white/20 bg-[#15151d] accent-violet-500"
            />
            <span>
              I explicitly opt in to device GPS tracking when I start a live sharing session or monitored route. Background tracking depends on browser/OS permissions.
            </span>
          </label>

          <div>
            <label htmlFor="prof-retention" className="block text-xs font-medium text-zinc-300 mb-1">
              Location History Retention Window
            </label>
            <select
              id="prof-retention"
              value={retentionPolicy}
              onChange={(e) => setRetentionPolicy(e.target.value as RetentionPolicy)}
              className="w-full sm:w-64 rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50"
            >
              <option value="none">Do not store breadcrumb history</option>
              <option value="24h">Keep for 24 hours</option>
              <option value="7d">Keep for 7 days</option>
              <option value="30d">Keep for 30 days</option>
            </select>
          </div>
        </div>

        {feedback && (
          <p className="text-xs font-medium text-blue-200 bg-blue-950/50 border border-blue-500/40 rounded-xl px-3 py-2">
            {feedback}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      <div className="lg:col-span-5 space-y-4">
        <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-50">
              Recorded Location Breadcrumbs ({locationHistory.length})
            </h3>
            {locationHistory.length > 0 && (
              <button
                type="button"
                onClick={() => void onPurgeHistory()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Purge History
              </button>
            )}
          </div>
          {locationHistory.length === 0 ? (
            <p className="text-xs text-zinc-400">
              No saved GPS breadcrumbs in your active session history.
            </p>
          ) : (
            <div className="divide-y divide-white/10 max-h-72 overflow-y-auto">
              {locationHistory.map((pt) => (
                <div key={pt.id} className="py-2 text-xs flex items-center justify-between">
                  <span className="font-mono-tabular text-zinc-200">
                    {pt.lat.toFixed(5)}, {pt.lng.toFixed(5)}
                  </span>
                  <span className="text-zinc-400">
                    ±{Math.round(pt.accuracyMeters)}m · {new Date(pt.recordedAt).toLocaleTimeString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#15151d] border border-white/10 rounded-2xl p-4 text-xs text-zinc-300 space-y-1.5">
          <p className="font-semibold text-zinc-100">Platform Privacy & Mapping Terms</p>
          <p className="text-zinc-400">
            Location sharing is strictly opt-in and revocable at any time. Mapping & routing services incorporate Google Maps Platform and are subject to Google Maps End User Terms and Google Privacy Policy.
          </p>
        </div>
      </div>
    </div>
  );
}
