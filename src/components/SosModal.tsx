import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Phone,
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
  statusMessage: string | null;
  externalWebhookConfigured: boolean;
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
  statusMessage,
  externalWebhookConfigured,
  onSignIn,
  onTriggerSos,
  onRetryNotifications,
  onResolveSos,
}: SosModalProps) {
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const coords = activeSos
    ? { lat: activeSos.lat, lng: activeSos.lng }
    : userLocation ?? fallbackLocation;
  const sosContacts = contacts.filter((c) => c.notifyOnSos);

  const handleCopyLocation = async () => {
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`;
    const text = `EMERGENCY SOS from Aashraya: My current coordinates are ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)} (${activeSos?.addressLabel ?? fallbackLabel}). Map: ${mapUrl}${activeSos?.note ? ` Note: ${activeSos.note}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard denied silently
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-[#0e0e13] border border-white/10 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-red-950/35">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-400" />
            <h2 id="sos-modal-title" className="text-base font-bold text-zinc-50">
              {activeSos ? 'Active Emergency SOS' : 'Emergency SOS Alert'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS panel"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Direct Emergency Call Shortcuts (India) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-zinc-300 uppercase tracking-wide">
              Direct Emergency Call Shortcuts (India)
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {EMERGENCY_HELPLINES_INDIA.slice(0, 2).map((line) => (
                <a
                  key={line.number}
                  href={`tel:${line.number}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-red-600 text-white hover:bg-red-500 transition-colors"
                >
                  <div>
                    <p className="text-xs text-red-100">{line.label}</p>
                    <p className="text-base font-bold font-mono-tabular">Dial {line.number}</p>
                  </div>
                  <PhoneCall className="w-4 h-4 shrink-0" />
                </a>
              ))}
            </div>
            <p className="text-xs text-zinc-400">
              Police and emergency services are not automatically dispatched by this web app. Use the dial buttons above to place an immediate voice call.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#15151d] px-3.5 py-2.5 text-xs text-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-zinc-50">
                {externalWebhookConfigured
                  ? 'Firebase + External Webhook Relay Configured'
                  : 'Built-In Firebase & Backend SOS Mode Active'}
              </p>
              <p className="text-zinc-400 mt-0.5">
                {statusMessage ||
                  (externalWebhookConfigured
                    ? 'Alerts notify saved contacts via Firebase and your configured HTTPS webhook.'
                    : 'Alerts are stored in Firebase and pushed live to signed-in contacts. Optional SMS/WhatsApp webhook (SOS_WEBHOOK_URL) can be added later.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyLocation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#1c1c26] text-xs font-semibold text-zinc-100 hover:border-violet-500/60 shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-blue-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Location'}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {!isSignedIn ? (
            <div className="rounded-xl border border-white/10 bg-[#15151d] p-4 space-y-3">
              <p className="text-sm font-medium text-zinc-50">
                Sign in to record SOS events and notify your trusted contacts
              </p>
              <p className="text-xs text-zinc-400">
                Voice dialing (112 / 1091) works immediately above. Sign in with Google to persist encrypted SOS logs and notify your saved trusted contacts.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500"
              >
                Sign in with Google
              </button>
            </div>
          ) : activeSos ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-red-300 uppercase">
                    Status: {activeSos.status}
                  </span>
                  <span className="text-xs font-mono-tabular text-zinc-300">
                    {activeSos.lat.toFixed(5)}, {activeSos.lng.toFixed(5)}
                  </span>
                </div>
                <p className="text-sm font-medium text-zinc-50">{activeSos.addressLabel}</p>
                {activeSos.note && <p className="text-xs text-zinc-300">{activeSos.note}</p>}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-300 uppercase tracking-wide">
                    Trusted Contact Delivery Status
                  </h3>
                  <button
                    type="button"
                    onClick={() => void onRetryNotifications()}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Re-sync Status
                  </button>
                </div>

                {notifications.length === 0 ? (
                  <p className="text-xs text-zinc-400 border border-white/10 bg-[#15151d] rounded-xl p-3">
                    No trusted contacts configured for SOS notifications yet. Add contacts in Trusted Contacts.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10 border border-white/10 rounded-xl overflow-hidden bg-[#15151d]">
                    {notifications.map((n) => (
                      <div key={n.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-50">{n.contactName}</p>
                          <p className="text-xs text-zinc-400 font-mono-tabular truncate">
                            {n.contactPhone} ·{' '}
                            {n.channel === 'sms_relay' ? 'SMS/Webhook Relay' : 'In-App Firebase Alert'} · Attempt{' '}
                            {n.attempts}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={`tel:${n.contactPhone}`}
                            aria-label={`Call ${n.contactName}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-white/15 bg-[#1c1c26] text-xs font-medium text-zinc-200 hover:border-violet-500/50"
                          >
                            <Phone className="w-3 h-3" />
                            Call
                          </a>
                          <span
                            className={`text-xs font-semibold capitalize ${
                              n.deliveryStatus === 'acknowledged' || n.deliveryStatus === 'sent'
                                ? 'text-blue-400'
                                : n.deliveryStatus === 'failed'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                            }`}
                          >
                            {n.deliveryStatus.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void onResolveSos()}
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500"
              >
                <CheckCircle2 className="w-4 h-4" />
                I Am Safe — Resolve SOS Event
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#15151d] p-3.5 text-xs space-y-1">
                <p className="font-semibold text-zinc-100">Location to attach to SOS</p>
                <p className="font-mono-tabular text-zinc-200">
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} ·{' '}
                  {userLocation ? 'Live GPS coordinates' : `${fallbackLabel} fallback`}
                </p>
                <p className="text-zinc-400">
                  {sosContacts.length} trusted contact(s) enabled for SOS notification.
                </p>
              </div>

              <div>
                <label htmlFor="sos-note-input" className="block text-xs font-medium text-zinc-300 mb-1">
                  Optional situation note for contacts
                </label>
                <textarea
                  id="sos-note-input"
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Example: Cab driver took an unexpected turn near flyover..."
                  className="w-full rounded-xl border border-white/10 bg-[#15151d] px-3 py-2 text-sm text-zinc-50 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void onTriggerSos(note)}
                className="w-full py-3.5 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-500 disabled:opacity-60 transition-colors"
              >
                {isSubmitting ? 'Sending SOS Alert...' : 'Confirm & Send SOS to Trusted Contacts'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
