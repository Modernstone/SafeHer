import React, { useState } from 'react';
import {
  CheckCircle2,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { EMERGENCY_HELPLINES_INDIA } from '../data/seedCatalog';
import type {
  LatLngPoint,
  SosEvent,
  SosNotification,
  TrustedContact,
} from '../types/platform';

interface SosModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  userLocation: LatLngPoint | null;
  fallbackLocation: LatLngPoint;
  fallbackLabel: string;
  contacts: TrustedContact[];
  activeSos: SosEvent | null;
  notifications: SosNotification[];
  isSubmitting: boolean;
  error: string | null;
  onSignIn: () => void;
  onTriggerSos: (note: string) => Promise<void>;
  onRetryNotifications: () => Promise<void>;
  onResolveSos: () => Promise<void>;
}

export function SosModal({
  isOpen,
  onClose,
  isSignedIn,
  userLocation,
  fallbackLocation,
  fallbackLabel,
  contacts,
  activeSos,
  notifications,
  isSubmitting,
  error,
  onSignIn,
  onTriggerSos,
  onRetryNotifications,
  onResolveSos,
}: SosModalProps) {
  const [note, setNote] = useState('');
  if (!isOpen) return null;

  const coords = userLocation ?? fallbackLocation;
  const sosContacts = contacts.filter((c) => c.notifyOnSos);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-red-50/70">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-700" />
            <h2 id="sos-modal-title" className="text-base font-bold text-slate-900">
              {activeSos ? 'Active Emergency SOS' : 'Emergency SOS Alert'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS panel"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 hover:bg-red-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Direct Emergency Call Shortcuts (India) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
              Direct Emergency Call Shortcuts (India)
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {EMERGENCY_HELPLINES_INDIA.slice(0, 2).map((line) => (
                <a
                  key={line.number}
                  href={`tel:${line.number}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-red-600 text-white hover:bg-red-700 transition-colors"
                >
                  <div>
                    <p className="text-xs opacity-90">{line.label}</p>
                    <p className="text-base font-bold font-mono-tabular">Dial {line.number}</p>
                  </div>
                  <PhoneCall className="w-4 h-4 shrink-0" />
                </a>
              ))}
            </div>
            <p className="text-xs text-slate-600">
              Police and emergency services are not automatically dispatched by this web app. Use the dial buttons above to place an immediate voice call.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {!isSignedIn ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-sm font-medium text-slate-900">
                Sign in to record SOS events and notify your trusted contacts
              </p>
              <p className="text-xs text-slate-600">
                Voice dialing (112 / 1091) works immediately above. Sign in with Google to persist encrypted SOS logs and notify your saved trusted contacts.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
              >
                Sign in with Google
              </button>
            </div>
          ) : activeSos ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-red-800 uppercase">
                    Status: {activeSos.status}
                  </span>
                  <span className="text-xs font-mono-tabular text-slate-600">
                    {activeSos.lat.toFixed(5)}, {activeSos.lng.toFixed(5)}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-900">{activeSos.addressLabel}</p>
                {activeSos.note && <p className="text-xs text-slate-700">{activeSos.note}</p>}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                    Trusted Contact Delivery Status
                  </h3>
                  <button
                    type="button"
                    onClick={() => void onRetryNotifications()}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry Delivery
                  </button>
                </div>

                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 border border-slate-200 rounded-xl p-3">
                    No trusted contacts configured for SOS notifications yet. Add contacts in Trusted Contacts.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {notifications.map((n) => (
                      <div key={n.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{n.contactName}</p>
                          <p className="text-xs text-slate-500 font-mono-tabular">
                            {n.contactPhone} · {n.channel.replace('_', ' ')} · Attempt {n.attempts}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold capitalize ${
                            n.deliveryStatus === 'acknowledged' || n.deliveryStatus === 'sent'
                              ? 'text-teal-700'
                              : n.deliveryStatus === 'failed'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {n.deliveryStatus.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void onResolveSos()}
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
              >
                <CheckCircle2 className="w-4 h-4" />
                I Am Safe — Resolve SOS Event
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                <p className="font-semibold text-slate-800">Location to attach to SOS</p>
                <p className="font-mono-tabular text-slate-700">
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} ·{' '}
                  {userLocation ? 'Live GPS coordinates' : `${fallbackLabel} fallback`}
                </p>
                <p className="text-slate-500">
                  {sosContacts.length} trusted contact(s) enabled for SOS notification.
                </p>
              </div>

              <div>
                <label htmlFor="sos-note-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Optional situation note for contacts
                </label>
                <textarea
                  id="sos-note-input"
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Example: Cab driver took an unexpected turn near flyover..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600"
                />
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void onTriggerSos(note)}
                className="w-full py-3.5 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 disabled:opacity-60 transition-colors"
              >
                {isSubmitting ? 'Dispatching SOS Alert...' : 'Confirm & Send SOS to Trusted Contacts'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
