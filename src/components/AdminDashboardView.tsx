import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  Accommodation,
  AuditLog,
  PropertyReport,
  SafetyIncident,
  SosEvent,
  UserProfile,
} from '../types/platform';

interface AdminDashboardViewProps {
  isAdmin: boolean;
  isSignedIn: boolean;
  accommodations: Accommodation[];
  incidents: SafetyIncident[];
  sosEvents: SosEvent[];
  propertyReports: PropertyReport[];
  users: UserProfile[];
  auditLogs: AuditLog[];
  onSignIn: () => void;
  onReviewAccommodation: (
    property: Accommodation,
    decision: 'verified' | 'rejected',
    comment: string
  ) => Promise<void>;
  onModerateIncident: (
    incident: SafetyIncident,
    status: 'verified' | 'resolved' | 'dismissed'
  ) => Promise<void>;
  onUpdateSosStatus: (eventId: string, status: 'acknowledged' | 'resolved') => Promise<void>;
  onModerateReport: (reportId: string, status: 'reviewed' | 'dismissed') => Promise<void>;
  onSeedCatalogToFirestore: () => Promise<void>;
}

export function AdminDashboardView({
  isAdmin,
  isSignedIn,
  accommodations,
  incidents,
  sosEvents,
  propertyReports,
  users,
  auditLogs,
  onSignIn,
  onReviewAccommodation,
  onModerateIncident,
  onUpdateSosStatus,
  onModerateReport,
  onSeedCatalogToFirestore,
}: AdminDashboardViewProps) {
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);

  if (!isSignedIn || !isAdmin) {
    return (
      <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-3">
        <ShieldCheck className="w-8 h-8 text-violet-400 mx-auto" />
        <h2 className="text-lg font-semibold text-zinc-50">Administrator Console</h2>
        <p className="text-sm text-zinc-300">
          Access to property document verification, SOS monitoring, report moderation, and audit logs is restricted to verified platform administrators.
        </p>
        {!isSignedIn && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500"
          >
            Sign in with Google
          </button>
        )}
      </div>
    );
  }

  const pendingStays = accommodations.filter(
    (a) => a.verificationStatus === 'pending_review' || a.verificationStatus === 'unverified'
  );
  const verifiedStays = accommodations.filter((a) => a.verificationStatus === 'verified');
  const activeSosList = sosEvents.filter((s) => s.status !== 'resolved');
  const unverifiedIncidents = incidents.filter((i) => i.status === 'unverified');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-50">
            Administrative Governance & Safety Operations
          </h2>
          <p className="text-xs text-zinc-400">
            Role-protected verification queue, live SOS triage, incident moderation, and immutable audit trail.
          </p>
        </div>

        <button
          type="button"
          onClick={async () => {
            setBusyId('seed');
            setAdminMessage(null);
            try {
              await onSeedCatalogToFirestore();
              setAdminMessage('Sample Indian safety incidents and accommodations synced to Firestore.');
            } catch (err) {
              setAdminMessage(err instanceof Error ? err.message : 'Seed sync failed.');
            } finally {
              setBusyId(null);
            }
          }}
          disabled={busyId === 'seed'}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/15 bg-[#15151d] text-xs font-semibold text-zinc-100 hover:border-violet-500/50 shrink-0"
        >
          <Database className="w-4 h-4 text-blue-400" />
          {busyId === 'seed' ? 'Syncing...' : 'Sync Baseline Catalog to Firestore'}
        </button>
      </div>

      {adminMessage && (
        <p className="text-xs font-medium text-blue-200 bg-blue-950/50 border border-blue-500/40 rounded-xl px-4 py-2.5">
          {adminMessage}
        </p>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-4">
          <p className="text-xs text-zinc-400">Active SOS Events</p>
          <p className="text-2xl font-bold font-mono-tabular text-red-400 mt-1">
            {activeSosList.length}
          </p>
        </div>
        <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-4">
          <p className="text-xs text-zinc-400">Pending Stay Verifications</p>
          <p className="text-2xl font-bold font-mono-tabular text-amber-300 mt-1">
            {pendingStays.length}
          </p>
        </div>
        <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-4">
          <p className="text-xs text-zinc-400">Verified Accommodations</p>
          <p className="text-2xl font-bold font-mono-tabular text-blue-400 mt-1">
            {verifiedStays.length}
          </p>
        </div>
        <div className="bg-[#0e0e13] border border-white/10 rounded-2xl p-4">
          <p className="text-xs text-zinc-400">Unverified Incidents</p>
          <p className="text-2xl font-bold font-mono-tabular text-zinc-50 mt-1">
            {unverifiedIncidents.length}
          </p>
        </div>
      </div>

      {/* Emergency SOS Monitoring */}
      <section className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-50 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-red-400" />
          Emergency Event Monitoring ({sosEvents.length})
        </h3>
        {sosEvents.length === 0 ? (
          <p className="text-xs text-zinc-400">No SOS events logged yet.</p>
        ) : (
          <div className="divide-y divide-white/10">
            {sosEvents.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-zinc-50">
                    {ev.userName} · <span className="uppercase text-xs text-red-300">{ev.status}</span>
                  </p>
                  <p className="text-xs text-zinc-400 font-mono-tabular">
                    {ev.lat.toFixed(5)}, {ev.lng.toFixed(5)} · {ev.addressLabel}
                  </p>
                </div>
                {ev.status !== 'resolved' && (
                  <div className="flex items-center gap-2 shrink-0">
                    {ev.status === 'active' && (
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={async () => {
                          setBusyId(ev.id);
                          await onUpdateSosStatus(ev.id, 'acknowledged');
                          setBusyId(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-950/50 text-xs font-semibold text-amber-200 hover:bg-amber-950/80"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === ev.id}
                      onClick={async () => {
                        setBusyId(ev.id);
                        await onUpdateSosStatus(ev.id, 'resolved');
                        setBusyId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Accommodation Verification Queue */}
      <section className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-50 flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-violet-400" />
          Accommodation Verification Queue ({pendingStays.length})
        </h3>
        {pendingStays.length === 0 ? (
          <p className="text-xs text-zinc-400">All listed properties have been reviewed.</p>
        ) : (
          <div className="divide-y divide-white/10">
            {pendingStays.map((stay) => (
              <div key={stay.id} className="py-3.5 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-zinc-50">
                      {stay.name}{' '}
                      <span className="text-xs font-normal text-zinc-400">
                        · {stay.city} ({stay.providerName})
                      </span>
                    </p>
                    <p className="text-xs text-zinc-400">{stay.verificationNotes}</p>
                  </div>
                  <span className="text-xs font-mono-tabular text-amber-300 font-semibold">
                    {stay.verificationStatus}
                  </span>
                </div>

                {stay.isSeeded ? (
                  <p className="text-xs text-zinc-400">
                    Sync catalog to Firestore above before persisting status change on seeded listings.
                  </p>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={reviewComments[stay.id] ?? ''}
                      onChange={(e) =>
                        setReviewComments((prev) => ({ ...prev, [stay.id]: e.target.value }))
                      }
                      placeholder="Verification audit note (e.g. Police NOC & ownership verified)"
                      className="flex-1 rounded-xl border border-white/10 bg-[#15151d] px-3 py-1.5 text-xs text-zinc-50 placeholder:text-zinc-500"
                    />
                    <button
                      type="button"
                      disabled={busyId === stay.id}
                      onClick={async () => {
                        setBusyId(stay.id);
                        await onReviewAccommodation(
                          stay,
                          'verified',
                          reviewComments[stay.id] || 'Documents verified by Admin.'
                        );
                        setBusyId(null);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === stay.id}
                      onClick={async () => {
                        setBusyId(stay.id);
                        await onReviewAccommodation(
                          stay,
                          'rejected',
                          reviewComments[stay.id] || 'Insufficient verification documentation.'
                        );
                        setBusyId(null);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-500"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Incident Moderation & Property Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-50">
            Incident Moderation ({incidents.filter((i) => !i.isSeeded).length} live reports)
          </h3>
          <div className="divide-y divide-white/10 max-h-72 overflow-y-auto">
            {incidents
              .filter((i) => !i.isSeeded)
              .map((inc) => (
                <div key={inc.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-zinc-50">{inc.title}</p>
                    <p className="text-xs text-zinc-400">
                      {inc.city} · {inc.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onModerateIncident(inc, 'verified')}
                      className="px-2.5 py-1 rounded-lg bg-violet-950/60 border border-violet-500/30 text-violet-200 hover:bg-violet-900/60 text-xs font-medium"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => void onModerateIncident(inc, 'resolved')}
                      className="px-2.5 py-1 rounded-lg bg-[#15151d] border border-white/10 text-zinc-300 hover:text-white text-xs font-medium"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void onModerateIncident(inc, 'dismissed')}
                      className="px-2.5 py-1 rounded-lg bg-red-950/50 border border-red-500/30 text-red-300 hover:bg-red-900/50 text-xs font-medium"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            {incidents.filter((i) => !i.isSeeded).length === 0 && (
              <p className="text-xs text-zinc-400 py-2">No live user-submitted incidents pending.</p>
            )}
          </div>
        </section>

        <section className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-50">
            Accommodation Safety Reports ({propertyReports.length})
          </h3>
          <div className="divide-y divide-white/10 max-h-72 overflow-y-auto">
            {propertyReports.map((rep) => (
              <div key={rep.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-zinc-50">
                    {rep.propertyName} · {rep.reason.replace('_', ' ')}
                  </p>
                  <p className="text-xs text-zinc-400">{rep.details}</p>
                </div>
                {rep.status === 'open' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onModerateReport(rep.id, 'reviewed')}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
                    >
                      Mark Reviewed
                    </button>
                  </div>
                )}
              </div>
            ))}
            {propertyReports.length === 0 && (
              <p className="text-xs text-zinc-400 py-2">No safety reports filed against stays.</p>
            )}
          </div>
        </section>
      </div>

      {/* Users & Immutable Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-50">Registered Users ({users.length})</h3>
          <div className="divide-y divide-white/10 max-h-60 overflow-y-auto text-xs">
            {users.map((u) => (
              <div key={u.uid} className="py-2 flex items-center justify-between">
                <span className="font-medium text-zinc-200">{u.displayName}</span>
                <span className="text-zinc-400 capitalize">
                  {u.city} · {u.role}
                </span>
              </div>
            ))}
            {users.length === 0 && <p className="text-zinc-400">No user documents loaded.</p>}
          </div>
        </section>

        <section className="bg-[#0e0e13] border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-50">Immutable Audit Logs ({auditLogs.length})</h3>
          <div className="divide-y divide-white/10 max-h-60 overflow-y-auto text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-2 space-y-0.5">
                <p className="font-semibold text-zinc-200">
                  {log.action} · <span className="font-mono-tabular text-blue-400">{log.targetCollection}</span>
                </p>
                <p className="text-zinc-400">{log.summary}</p>
              </div>
            ))}
            {auditLogs.length === 0 && <p className="text-zinc-400">No audit entries recorded yet.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
