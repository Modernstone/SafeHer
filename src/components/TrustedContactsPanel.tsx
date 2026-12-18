import React, { useState } from 'react';
import { Bell, CheckCircle2, Eye, Trash2, UserPlus, Users } from 'lucide-react';
import type { SosEvent, TrackingSession, TrustedContact } from '../types/platform';
import { validateTrustedContactInput } from '../utils/validation';

interface TrustedContactsPanelProps {
  isSignedIn: boolean;
  contacts: TrustedContact[];
  sharedSessions: TrackingSession[];
  sharedSosEvents: SosEvent[];
  onSignIn: () => void;
  onAddContact: (input: {
    name: string;
    phone: string;
    email: string;
    relationship: string;
    canViewLiveLocation: boolean;
    notifyOnSos: boolean;
  }) => Promise<void>;
  onToggleContactPermission: (
    contact: TrustedContact,
    field: 'canViewLiveLocation' | 'notifyOnSos'
  ) => Promise<void>;
  onDeleteContact: (contactId: string) => Promise<void>;
  onAcknowledgeSharedSos: (eventId: string) => Promise<void>;
}

export function TrustedContactsPanel({
  isSignedIn,
  contacts,
  sharedSessions,
  sharedSosEvents,
  onSignIn,
  onAddContact,
  onToggleContactPermission,
  onDeleteContact,
  onAcknowledgeSharedSos,
}: TrustedContactsPanelProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('Family');
  const [canViewLiveLocation, setCanViewLiveLocation] = useState(true);
  const [notifyOnSos, setNotifyOnSos] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isSignedIn) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-3">
        <Users className="w-8 h-8 text-teal-700 mx-auto" />
        <h2 className="text-lg font-semibold text-slate-900">Trusted Emergency Network</h2>
        <p className="text-sm text-slate-600">
          Sign in with Google to authorize family members or colleagues to receive your SOS alerts and live location sessions.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const check = validateTrustedContactInput({ name, phone, email, relationship });
    if (!check.valid) {
      setError(check.error ?? 'Invalid contact details.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddContact({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        relationship: relationship.trim(),
        canViewLiveLocation,
        notifyOnSos,
      });
      setName('');
      setPhone('');
      setEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save trusted contact.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
        >
          <h2 className="text-base font-semibold text-slate-900">Add Trusted Contact</h2>
          <p className="text-xs text-slate-500">
            Contacts added here can be granted live location access and receive SOS notifications.
          </p>

          <div>
            <label htmlFor="tc-name" className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="tc-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ananya Deshmukh"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tc-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                id="tc-phone"
                type="tel"
                maxLength={20}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="tc-rel" className="block text-xs font-medium text-slate-700 mb-1">
                Relationship
              </label>
              <input
                id="tc-rel"
                type="text"
                maxLength={40}
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                placeholder="Sister / Colleague"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tc-email" className="block text-xs font-medium text-slate-700 mb-1">
              Google Account Email (for Live View & SOS Ack)
            </label>
            <input
              id="tc-email"
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contact@gmail.com"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnSos}
                onChange={(e) => setNotifyOnSos(e.target.checked)}
                className="rounded border-slate-300 text-teal-700"
              />
              Notify immediately when I trigger Emergency SOS
            </label>
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={canViewLiveLocation}
                onChange={(e) => setCanViewLiveLocation(e.target.checked)}
                className="rounded border-slate-300 text-teal-700"
              />
              Allow live GPS viewing during active sharing sessions
            </label>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" />
            {submitting ? 'Saving Contact...' : 'Save Trusted Contact'}
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-6">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Your Authorized Contacts ({contacts.length})
          </h3>
          {contacts.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center text-sm text-slate-500">
              No trusted contacts saved yet. Add at least one family member or trusted friend.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl bg-white overflow-hidden">
              {contacts.map((c) => (
                <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {c.name}{' '}
                      <span className="text-xs font-normal text-slate-500">· {c.relationship}</span>
                    </p>
                    <p className="text-xs text-slate-600 font-mono-tabular mt-0.5">
                      {c.phone} · {c.email}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onToggleContactPermission(c, 'canViewLiveLocation')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                        c.canViewLiveLocation
                          ? 'border-teal-200 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {c.canViewLiveLocation ? 'Live GPS On' : 'Live GPS Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onToggleContactPermission(c, 'notifyOnSos')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                        c.notifyOnSos
                          ? 'border-red-200 bg-red-50 text-red-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {c.notifyOnSos ? 'SOS On' : 'SOS Off'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${c.name}`}
                      onClick={() => void onDeleteContact(c.id)}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Incoming Shared Live Sessions & SOS Alerts */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Shared With You (Live Tracking & SOS Alerts)
          </h3>

          {sharedSosEvents.length === 0 && sharedSessions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-500">
              When someone shares a live tracking session or triggers an SOS alert listing your email, it appears here in real time.
            </div>
          ) : (
            <div className="space-y-2.5">
              {sharedSosEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-red-900">
                      SOS Alert from {ev.userName} ({ev.status})
                    </p>
                    <p className="text-xs text-red-800 font-mono-tabular mt-0.5">
                      {ev.lat.toFixed(5)}, {ev.lng.toFixed(5)} · {ev.addressLabel}
                    </p>
                  </div>
                  {ev.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => void onAcknowledgeSharedSos(ev.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Acknowledge Alert
                    </button>
                  )}
                </div>
              ))}

              {sharedSessions.map((sess) => (
                <div
                  key={sess.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {sess.ownerName} · Live Session ({sess.status})
                    </p>
                    <p className="text-xs text-slate-600 font-mono-tabular mt-0.5">
                      Coordinates: {sess.lat.toFixed(5)}, {sess.lng.toFixed(5)} · Share Code {sess.shareCode}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
