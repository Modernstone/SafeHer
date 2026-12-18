import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Building2,
  Compass,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
  PhoneCall,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { AccommodationsView } from './components/AccommodationsView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { IncidentReportPanel } from './components/IncidentReportPanel';
import { PrivacySettingsView } from './components/PrivacySettingsView';
import { SafeRoutingPanel } from './components/SafeRoutingPanel';
import { SafetyMapCanvas } from './components/SafetyMapCanvas';
import { SosModal } from './components/SosModal';
import { TrustedContactsPanel } from './components/TrustedContactsPanel';
import { useAuth } from './context/AuthContext';
import {
  EMERGENCY_FACILITIES_DIRECTORY,
  EMERGENCY_HELPLINES_INDIA,
  INDIA_CITIES,
  SEED_ACCOMMODATIONS,
  SEED_INCIDENTS,
} from './data/seedCatalog';
import { useSafeRoutes } from './hooks/useSafeRoutes';
import { db, formatFirestoreTimestamp, handleFirestoreError, OperationType } from './lib/firebase';
import type {
  Accommodation,
  AuditLog,
  EmergencyFacility,
  EvaluatedRoute,
  IncidentCategory,
  IncidentSeverity,
  LatLngPoint,
  LocationHistoryPoint,
  PropertyReport,
  PropertyReview,
  SafetyIncident,
  SosEvent,
  SosNotification,
  StayType,
  TimeBand,
  TrackingSession,
  TravelModeOption,
  TrustedContact,
  UserProfile,
  VerificationDocument,
} from './types/platform';
import { checkRouteDeviation, haversineDistanceMeters } from './utils/safetyEngine';
import { clampString } from './utils/validation';

type ActiveTab = 'map' | 'routes' | 'stays' | 'incidents' | 'contacts' | 'settings' | 'admin';

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function generateShareCode(): string {
  return `ASH-${Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;
}

export default function App() {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  return (
    <APIProvider
      apiKey={mapsApiKey}
      libraries={['marker', 'places', 'routes']}
      language="en"
      region="IN"
    >
      <AppShell />
    </APIProvider>
  );
}

function AppShell() {
  const {
    authReady,
    user,
    profile,
    privateInfo,
    isAdmin,
    authError,
    signIn,
    signOut,
    updateProfilePreferences,
    updatePrivateInfo,
    getIdToken,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [selectedCityName, setSelectedCityName] = useState<string>('Bengaluru');
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Map overlay toggles
  const [showStaysOnMap, setShowStaysOnMap] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [pinModeActive, setPinModeActive] = useState(false);
  const [pinnedIncidentPoint, setPinnedIncidentPoint] = useState<LatLngPoint | null>(null);

  // Live GPS & Tracking state
  const [userLocation, setUserLocation] = useState<LatLngPoint | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number>(25);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [trackingActive, setTrackingActive] = useState(false);
  const [activeSession, setActiveSession] = useState<TrackingSession | null>(null);
  const [locationHistory, setLocationHistory] = useState<LocationHistoryPoint[]>([]);
  const watchIdRef = useRef<number | null>(null);
  const lastBreadcrumbAtRef = useRef<number>(0);

  // Shared Firestore state
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [sharedSessions, setSharedSessions] = useState<TrackingSession[]>([]);
  const [userSosEvents, setUserSosEvents] = useState<SosEvent[]>([]);
  const [sharedSosEvents, setSharedSosEvents] = useState<SosEvent[]>([]);
  const [sosNotifications, setSosNotifications] = useState<SosNotification[]>([]);
  const [liveIncidents, setLiveIncidents] = useState<SafetyIncident[]>([]);
  const [liveAccommodations, setLiveAccommodations] = useState<Accommodation[]>([]);
  const [reviewsByProperty, setReviewsByProperty] = useState<Record<string, PropertyReview[]>>({});

  // Admin state
  const [adminSosEvents, setAdminSosEvents] = useState<SosEvent[]>([]);
  const [adminReports, setAdminReports] = useState<PropertyReport[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AuditLog[]>([]);

  // Places proxy facilities
  const [googleFacilities, setGoogleFacilities] = useState<EmergencyFacility[]>([]);

  // SOS modal state
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);

  // Safe Routing & Deviation Monitor
  const { routes, isLoading: routesLoading, error: routesError, usedFallback, computeSafeRoutes } =
    useSafeRoutes();
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [activeNavigationRoute, setActiveNavigationRoute] = useState<EvaluatedRoute | null>(null);
  const [simulatedGpsOverride, setSimulatedGpsOverride] = useState<LatLngPoint | null>(null);

  // City Preset
  const cityPreset = useMemo(
    () => INDIA_CITIES.find((c) => c.name === selectedCityName) ?? INDIA_CITIES[0],
    [selectedCityName]
  );

  // Listen for Case A GMP quota events
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Sync user's saved default city once profile loads
  useEffect(() => {
    if (profile?.city && INDIA_CITIES.some((c) => c.name === profile.city)) {
      setSelectedCityName(profile.city);
    }
  }, [profile?.city]);

  // Support optional ?autostart=1 URL param for quick route preview
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setActiveTab('routes');
    }
  }, []);

  // Merged catalog + live Firestore items
  const incidents = useMemo(() => {
    const map = new Map<string, SafetyIncident>();
    SEED_INCIDENTS.forEach((item) => map.set(item.id, item));
    liveIncidents.forEach((item) => map.set(item.id, item));
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [liveIncidents]);

  const accommodations = useMemo(() => {
    const map = new Map<string, Accommodation>();
    SEED_ACCOMMODATIONS.forEach((item) => map.set(item.id, item));
    liveAccommodations.forEach((item) => map.set(item.id, item));
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [liveAccommodations]);

  const facilities = useMemo(() => {
    const cityDirectory = EMERGENCY_FACILITIES_DIRECTORY.filter(
      (f) => f.city === cityPreset.name
    );
    const merged = new Map<string, EmergencyFacility>();
    cityDirectory.forEach((f) => merged.set(f.id, f));
    googleFacilities.forEach((f) => merged.set(f.id, f));
    return Array.from(merged.values());
  }, [cityPreset.name, googleFacilities]);

  // Fetch nearby emergency facilities via server-side Google Places proxy
  const facilityFocus = userLocation ?? cityPreset.center;
  const facilityKey = `${cityPreset.name}:${facilityFocus.lat.toFixed(2)},${facilityFocus.lng.toFixed(2)}`;
  const lastFacilityKeyRef = useRef<string>('');

  useEffect(() => {
    if (lastFacilityKeyRef.current === facilityKey) return;
    lastFacilityKeyRef.current = facilityKey;

    let cancelled = false;
    fetch('/api/places/nearby-safety', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: facilityFocus.lat,
        lng: facilityFocus.lng,
        radiusMeters: 2500,
      }),
    })
      .then(async (resp) => {
        if (resp.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          return;
        }
        if (!resp.ok) return;
        const json = (await resp.json()) as { places?: EmergencyFacility[] };
        if (!cancelled && Array.isArray(json.places)) {
          setGoogleFacilities(
            json.places.map((p) => ({
              ...p,
              city: cityPreset.name,
            }))
          );
        }
      })
      .catch(() => {
        // Silent fallback to curated Indian directory
      });

    return () => {
      cancelled = true;
    };
  }, [facilityKey, facilityFocus.lat, facilityFocus.lng, cityPreset.name]);

  // Subscribe to public non-PII Incidents & Accommodations
  useEffect(() => {
    const incQuery = query(
      collection(db, 'incidents'),
      where('status', 'in', ['unverified', 'verified', 'resolved']),
      limit(50)
    );
    const unsubInc = onSnapshot(
      incQuery,
      (snap) => {
        const rows: SafetyIncident[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            reporterId: String(v.reporterId ?? ''),
            city: String(v.city ?? 'Bengaluru'),
            category: v.category as IncidentCategory,
            severity: v.severity as IncidentSeverity,
            title: String(v.title ?? ''),
            description: String(v.description ?? ''),
            lat: Number(v.lat ?? 0),
            lng: Number(v.lng ?? 0),
            occurredTimeBand: (v.occurredTimeBand as TimeBand) ?? 'evening',
            status: v.status as SafetyIncident['status'],
            createdAt: formatFirestoreTimestamp(v.createdAt),
            updatedAt: formatFirestoreTimestamp(v.updatedAt),
          };
        });
        setLiveIncidents(rows);
      },
      (err) => {
        console.warn('Incidents listener fallback:', err.message);
      }
    );

    const stayQuery = query(
      collection(db, 'accommodations'),
      where('verificationStatus', 'in', ['verified', 'pending_review', 'unverified']),
      limit(50)
    );
    const unsubStays = onSnapshot(
      stayQuery,
      (snap) => {
        const rows: Accommodation[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            providerId: String(v.providerId ?? ''),
            providerName: String(v.providerName ?? ''),
            name: String(v.name ?? ''),
            stayType: v.stayType as StayType,
            city: String(v.city ?? ''),
            locality: String(v.locality ?? ''),
            address: String(v.address ?? ''),
            lat: Number(v.lat ?? 0),
            lng: Number(v.lng ?? 0),
            priceInr: Number(v.priceInr ?? 0),
            priceUnit: (v.priceUnit as 'month' | 'night') ?? 'month',
            womenOnly: Boolean(v.womenOnly),
            amenities: Array.isArray(v.amenities) ? v.amenities.map(String) : [],
            imageUrl: String(v.imageUrl ?? ''),
            verificationStatus: v.verificationStatus as Accommodation['verificationStatus'],
            verificationNotes: String(v.verificationNotes ?? ''),
            safetySummary: String(v.safetySummary ?? ''),
            createdAt: formatFirestoreTimestamp(v.createdAt),
            updatedAt: formatFirestoreTimestamp(v.updatedAt),
          };
        });
        setLiveAccommodations(rows);
      },
      (err) => {
        console.warn('Accommodations listener fallback:', err.message);
      }
    );

    return () => {
      unsubInc();
      unsubStays();
    };
  }, []);

  // Auth-gated private listeners: Contacts, Tracking Sessions, SOS Events
  useEffect(() => {
    if (!authReady || !user) {
      setContacts([]);
      setSharedSessions([]);
      setUserSosEvents([]);
      setSharedSosEvents([]);
      setActiveSession(null);
      setLocationHistory([]);
      return;
    }

    const contactsQ = query(
      collection(db, 'trustedContacts'),
      where('ownerId', '==', user.uid),
      limit(25)
    );
    const unsubContacts = onSnapshot(
      contactsQ,
      (snap) => {
        setContacts(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              ownerId: String(v.ownerId),
              name: String(v.name),
              phone: String(v.phone),
              email: String(v.email),
              relationship: String(v.relationship),
              canViewLiveLocation: Boolean(v.canViewLiveLocation),
              notifyOnSos: Boolean(v.notifyOnSos),
              createdAt: formatFirestoreTimestamp(v.createdAt),
              updatedAt: formatFirestoreTimestamp(v.updatedAt),
            };
          })
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'trustedContacts');
      }
    );

    const ownSessionsQ = query(
      collection(db, 'trackingSessions'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(5)
    );
    const unsubOwnSessions = onSnapshot(
      ownSessionsQ,
      (snap) => {
        const activeDoc = snap.docs.find((d) => d.data().status === 'active');
        if (activeDoc) {
          const v = activeDoc.data();
          setActiveSession({
            id: activeDoc.id,
            ownerId: String(v.ownerId),
            ownerName: String(v.ownerName),
            status: 'active',
            shareCode: String(v.shareCode),
            lat: Number(v.lat),
            lng: Number(v.lng),
            accuracyMeters: Number(v.accuracyMeters),
            sharedWithContactEmails: Array.isArray(v.sharedWithContactEmails)
              ? v.sharedWithContactEmails.map(String)
              : [],
            startedAt: formatFirestoreTimestamp(v.startedAt),
            updatedAt: formatFirestoreTimestamp(v.updatedAt),
          });
          setTrackingActive(true);
        } else {
          setActiveSession(null);
          setTrackingActive(false);
        }
      },
      (err) => {
        console.warn('Own tracking session query:', err.message);
      }
    );

    const ownSosQ = query(
      collection(db, 'sosEvents'),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(10)
    );
    const unsubOwnSos = onSnapshot(
      ownSosQ,
      (snap) => {
        setUserSosEvents(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              ownerId: String(v.ownerId),
              userName: String(v.userName),
              status: v.status as SosEvent['status'],
              lat: Number(v.lat),
              lng: Number(v.lng),
              addressLabel: String(v.addressLabel),
              note: String(v.note ?? ''),
              sharedWithEmails: Array.isArray(v.sharedWithEmails)
                ? v.sharedWithEmails.map(String)
                : [],
              createdAt: formatFirestoreTimestamp(v.createdAt),
              updatedAt: formatFirestoreTimestamp(v.updatedAt),
            };
          })
        );
      },
      (err) => {
        console.warn('Own SOS listener:', err.message);
      }
    );

    let unsubSharedSessions = () => {};
    let unsubSharedSos = () => {};
    if (user.email) {
      const normalizedEmail = user.email.toLowerCase();
      const sharedSessQ = query(
        collection(db, 'trackingSessions'),
        where('sharedWithContactEmails', 'array-contains', normalizedEmail),
        limit(15)
      );
      unsubSharedSessions = onSnapshot(
        sharedSessQ,
        (snap) => {
          setSharedSessions(
            snap.docs.map((d) => {
              const v = d.data();
              return {
                id: d.id,
                ownerId: String(v.ownerId),
                ownerName: String(v.ownerName),
                status: v.status as TrackingSession['status'],
                shareCode: String(v.shareCode),
                lat: Number(v.lat),
                lng: Number(v.lng),
                accuracyMeters: Number(v.accuracyMeters),
                sharedWithContactEmails: Array.isArray(v.sharedWithContactEmails)
                  ? v.sharedWithContactEmails.map(String)
                  : [],
                startedAt: formatFirestoreTimestamp(v.startedAt),
                updatedAt: formatFirestoreTimestamp(v.updatedAt),
              };
            })
          );
        },
        (err) => console.warn('Shared sessions query:', err.message)
      );

      const sharedSosQ = query(
        collection(db, 'sosEvents'),
        where('sharedWithEmails', 'array-contains', normalizedEmail),
        limit(15)
      );
      unsubSharedSos = onSnapshot(
        sharedSosQ,
        (snap) => {
          setSharedSosEvents(
            snap.docs.map((d) => {
              const v = d.data();
              return {
                id: d.id,
                ownerId: String(v.ownerId),
                userName: String(v.userName),
                status: v.status as SosEvent['status'],
                lat: Number(v.lat),
                lng: Number(v.lng),
                addressLabel: String(v.addressLabel),
                note: String(v.note ?? ''),
                sharedWithEmails: Array.isArray(v.sharedWithEmails)
                  ? v.sharedWithEmails.map(String)
                  : [],
                createdAt: formatFirestoreTimestamp(v.createdAt),
                updatedAt: formatFirestoreTimestamp(v.updatedAt),
              };
            })
          );
        },
        (err) => console.warn('Shared SOS query:', err.message)
      );
    }

    return () => {
      unsubContacts();
      unsubOwnSessions();
      unsubOwnSos();
      unsubSharedSessions();
      unsubSharedSos();
    };
  }, [authReady, user]);

  // Active SOS (unresolved) & notification subcollection listener
  const activeSos = useMemo(
    () => userSosEvents.find((ev) => ev.status !== 'resolved') ?? null,
    [userSosEvents]
  );

  useEffect(() => {
    if (!authReady || !user || !activeSos) {
      setSosNotifications([]);
      return;
    }
    const notifQ = query(collection(db, 'sosEvents', activeSos.id, 'notifications'), limit(20));
    const unsub = onSnapshot(
      notifQ,
      (snap) => {
        setSosNotifications(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              eventId: String(v.eventId),
              ownerId: String(v.ownerId),
              contactName: String(v.contactName),
              contactPhone: String(v.contactPhone),
              contactEmail: String(v.contactEmail),
              channel: v.channel as SosNotification['channel'],
              deliveryStatus: v.deliveryStatus as SosNotification['deliveryStatus'],
              attempts: Number(v.attempts ?? 1),
              createdAt: formatFirestoreTimestamp(v.createdAt),
              updatedAt: formatFirestoreTimestamp(v.updatedAt),
            };
          })
        );
      },
      (err) => console.warn('SOS notification listener:', err.message)
    );
    return unsub;
  }, [authReady, user, activeSos]);

  // Location history breadcrumbs for active session
  useEffect(() => {
    if (!authReady || !user || !activeSession) {
      return;
    }
    const ptsQ = query(
      collection(db, 'trackingSessions', activeSession.id, 'points'),
      orderBy('recordedAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      ptsQ,
      (snap) => {
        setLocationHistory(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              ownerId: String(v.ownerId),
              lat: Number(v.lat),
              lng: Number(v.lng),
              accuracyMeters: Number(v.accuracyMeters),
              recordedAt: formatFirestoreTimestamp(v.recordedAt),
            };
          })
        );
      },
      (err) => console.warn('Location points listener:', err.message)
    );
    return unsub;
  }, [authReady, user, activeSession]);

  // Admin-gated listeners
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setAdminSosEvents([]);
      setAdminReports([]);
      setAdminUsers([]);
      setAdminAuditLogs([]);
      return;
    }

    const unsubAdminSos = onSnapshot(
      query(collection(db, 'sosEvents'), orderBy('createdAt', 'desc'), limit(25)),
      (snap) => {
        setAdminSosEvents(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              ownerId: String(v.ownerId),
              userName: String(v.userName),
              status: v.status as SosEvent['status'],
              lat: Number(v.lat),
              lng: Number(v.lng),
              addressLabel: String(v.addressLabel),
              note: String(v.note ?? ''),
              sharedWithEmails: Array.isArray(v.sharedWithEmails) ? v.sharedWithEmails.map(String) : [],
              createdAt: formatFirestoreTimestamp(v.createdAt),
              updatedAt: formatFirestoreTimestamp(v.updatedAt),
            };
          })
        );
      },
      (err) => console.warn('Admin SOS listener:', err.message)
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'propertyReports'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setAdminReports(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              propertyId: String(v.propertyId),
              propertyName: String(v.propertyName),
              reporterId: String(v.reporterId),
              reason: v.reason as PropertyReport['reason'],
              details: String(v.details),
              status: v.status as PropertyReport['status'],
              createdAt: formatFirestoreTimestamp(v.createdAt),
              updatedAt: formatFirestoreTimestamp(v.updatedAt),
            };
          })
        );
      },
      (err) => console.warn('Admin reports listener:', err.message)
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(30)),
      (snap) => {
        setAdminUsers(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              uid: String(v.uid ?? d.id),
              displayName: String(v.displayName ?? ''),
              role: (v.role as UserProfile['role']) ?? 'user',
              city: String(v.city ?? 'Bengaluru'),
              trackingConsent: Boolean(v.trackingConsent),
              retentionPolicy: (v.retentionPolicy as UserProfile['retentionPolicy']) ?? '7d',
              createdAt: formatFirestoreTimestamp(v.createdAt),
              updatedAt: formatFirestoreTimestamp(v.updatedAt),
            };
          })
        );
      },
      (err) => console.warn('Admin users listener:', err.message)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setAdminAuditLogs(
          snap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              actorId: String(v.actorId),
              actorEmail: String(v.actorEmail),
              action: String(v.action),
              targetCollection: String(v.targetCollection),
              targetId: String(v.targetId),
              summary: String(v.summary),
              createdAt: formatFirestoreTimestamp(v.createdAt),
            };
          })
        );
      },
      (err) => console.warn('Admin audit logs listener:', err.message)
    );

    return () => {
      unsubAdminSos();
      unsubReports();
      unsubUsers();
      unsubLogs();
    };
  }, [authReady, user, isAdmin]);

  // Helper to append immutable audit entry
  const writeAuditLog = useCallback(
    async (action: string, targetCollection: string, targetId: string, summary: string) => {
      if (!user) return;
      const logId = generateDocId('audit');
      await setDoc(doc(db, 'auditLogs', logId), {
        actorId: user.uid,
        actorEmail: clampString(user.email || 'admin@aashraya.local', 120),
        action: clampString(action, 80),
        targetCollection: clampString(targetCollection, 60),
        targetId: clampString(targetId, 128),
        summary: clampString(summary, 400),
        createdAt: serverTimestamp(),
      });
    },
    [user]
  );

  // Stop active GPS watcher
  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  useEffect(() => () => stopGpsWatch(), [stopGpsWatch]);

  // Start opt-in Live Location Tracking
  const handleStartTracking = useCallback(async () => {
    setGpsError(null);
    if (!user || !profile) {
      await signIn();
      return;
    }

    if (!profile.trackingConsent) {
      await updateProfilePreferences({ trackingConsent: true });
    }

    const pushPositionToSession = async (
      sessionId: string,
      pt: LatLngPoint,
      accuracy: number
    ) => {
      const liveEmails = contacts
        .filter((c) => c.canViewLiveLocation)
        .map((c) => c.email.toLowerCase())
        .slice(0, 10);

      try {
        await updateDoc(doc(db, 'trackingSessions', sessionId), {
          status: 'active',
          lat: pt.lat,
          lng: pt.lng,
          accuracyMeters: accuracy,
          sharedWithContactEmails: liveEmails,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore transient update collision
      }

      const now = Date.now();
      if (profile.retentionPolicy !== 'none' && now - lastBreadcrumbAtRef.current > 20_000) {
        lastBreadcrumbAtRef.current = now;
        const ptId = generateDocId('pt');
        try {
          await setDoc(doc(db, 'trackingSessions', sessionId, 'points', ptId), {
            ownerId: user.uid,
            lat: pt.lat,
            lng: pt.lng,
            accuracyMeters: accuracy,
            recordedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal
        }
      }
    };

    const createSessionAt = async (pt: LatLngPoint, accuracy: number) => {
      const sessionId = activeSession?.id ?? generateDocId('track');
      const liveEmails = contacts
        .filter((c) => c.canViewLiveLocation)
        .map((c) => c.email.toLowerCase())
        .slice(0, 10);

      if (!activeSession) {
        await setDoc(doc(db, 'trackingSessions', sessionId), {
          ownerId: user.uid,
          ownerName: clampString(profile.displayName, 80),
          status: 'active',
          shareCode: generateShareCode(),
          lat: pt.lat,
          lng: pt.lng,
          accuracyMeters: accuracy,
          sharedWithContactEmails: liveEmails,
          startedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await pushPositionToSession(sessionId, pt, accuracy);
      }

      setUserLocation(pt);
      setGpsAccuracy(accuracy);
      setTrackingActive(true);
      return sessionId;
    };

    if (!('geolocation' in navigator)) {
      await createSessionAt(cityPreset.center, 150);
      setGpsError('Browser geolocation unavailable; using selected city center coordinates.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const pt = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        const accuracy = Math.min(50000, Math.max(1, Math.round(pos.coords.accuracy || 25)));
        const sessionId = await createSessionAt(pt, accuracy);

        stopGpsWatch();
        watchIdRef.current = navigator.geolocation.watchPosition(
          (watchPos) => {
            const nextPt = {
              lat: Number(watchPos.coords.latitude.toFixed(6)),
              lng: Number(watchPos.coords.longitude.toFixed(6)),
            };
            const nextAcc = Math.min(
              50000,
              Math.max(1, Math.round(watchPos.coords.accuracy || 25))
            );
            setUserLocation(nextPt);
            setGpsAccuracy(nextAcc);
            setSimulatedGpsOverride(null);
            void pushPositionToSession(sessionId, nextPt, nextAcc);
          },
          () => {
            // Keep existing session active
          },
          { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
        );
      },
      async () => {
        await createSessionAt(cityPreset.center, 250);
        setGpsError('GPS permission denied or unavailable; sharing city-center anchor.');
      },
      { enableHighAccuracy: true, timeout: 8_000 }
    );
  }, [user, profile, signIn, updateProfilePreferences, contacts, activeSession, cityPreset.center, stopGpsWatch]);

  const handleStopTracking = useCallback(async () => {
    stopGpsWatch();
    setTrackingActive(false);
    if (!user || !activeSession) return;
    try {
      await updateDoc(doc(db, 'trackingSessions', activeSession.id), {
        status: 'stopped',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `trackingSessions/${activeSession.id}`);
    }
  }, [stopGpsWatch, user, activeSession]);

  const handlePurgeLocationHistory = useCallback(async () => {
    if (!user || !activeSession) return;
    const ptsSnap = await getDocs(
      query(collection(db, 'trackingSessions', activeSession.id, 'points'), limit(50))
    );
    const batch = writeBatch(db);
    ptsSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    setLocationHistory([]);
  }, [user, activeSession]);

  // Emergency SOS workflow
  const handleTriggerSos = useCallback(
    async (note: string) => {
      if (!user || !profile) return;
      setSosBusy(true);
      setSosError(null);
      try {
        const coords = simulatedGpsOverride ?? userLocation ?? cityPreset.center;
        const addressLabel = `${cityPreset.name} (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`;
        const sosContacts = contacts.filter((c) => c.notifyOnSos).slice(0, 10);
        const sharedEmails = sosContacts.map((c) => c.email.toLowerCase());
        const eventId = generateDocId('sos');

        await setDoc(doc(db, 'sosEvents', eventId), {
          ownerId: user.uid,
          userName: clampString(profile.displayName, 80),
          status: 'active',
          lat: coords.lat,
          lng: coords.lng,
          addressLabel: clampString(addressLabel, 200),
          note: clampString(note, 500),
          sharedWithEmails: sharedEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Create initial notification docs per trusted contact
        const notifPairs = await Promise.all(
          sosContacts.map(async (c) => {
            const notifId = generateDocId('notif');
            await setDoc(doc(db, 'sosEvents', eventId, 'notifications', notifId), {
              eventId,
              ownerId: user.uid,
              contactName: clampString(c.name, 80),
              contactPhone: clampString(c.phone, 20),
              contactEmail: clampString(c.email.toLowerCase(), 120),
              channel: 'in_app',
              deliveryStatus: 'queued',
              attempts: 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return { notifId, email: c.email.toLowerCase(), contact: c };
          })
        );

        // Call server dispatch endpoint to attempt SMS/webhook relay
        try {
          const token = await getIdToken();
          const resp = await fetch('/api/sos/dispatch', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              eventId,
              userName: clampString(profile.displayName, 80),
              lat: coords.lat,
              lng: coords.lng,
              addressLabel,
              note: clampString(note, 500),
              contacts: sosContacts.map((c) => ({
                name: c.name,
                phone: c.phone,
                email: c.email.toLowerCase(),
              })),
            }),
          });

          if (resp.ok) {
            const payload = (await resp.json()) as {
              receipts?: Array<{ contactEmail: string; deliveryStatus: SosNotification['deliveryStatus'] }>;
            };
            await Promise.all(
              notifPairs.map(async (pair) => {
                const match = payload.receipts?.find((r) => r.contactEmail === pair.email);
                if (match && match.deliveryStatus !== 'queued') {
                  await updateDoc(doc(db, 'sosEvents', eventId, 'notifications', pair.notifId), {
                    deliveryStatus: match.deliveryStatus,
                    attempts: 1,
                    updatedAt: serverTimestamp(),
                  });
                }
              })
            );
          } else {
            throw new Error(`HTTP ${resp.status}`);
          }
        } catch {
          // Network/dispatch failure: mark retry_pending cleanly without losing event
          await Promise.all(
            notifPairs.map((pair) =>
              updateDoc(doc(db, 'sosEvents', eventId, 'notifications', pair.notifId), {
                deliveryStatus: 'retry_pending',
                attempts: 1,
                updatedAt: serverTimestamp(),
              })
            )
          );
          setSosError(
            'SOS saved in database, but external relay request failed. Notifications marked retry_pending; use Retry Delivery or dial 112/1091 directly.'
          );
        }
      } catch (err) {
        setSosError(err instanceof Error ? err.message : 'Unable to create SOS event.');
      } finally {
        setSosBusy(false);
      }
    },
    [user, profile, simulatedGpsOverride, userLocation, cityPreset, contacts, getIdToken]
  );

  const handleRetrySosNotifications = useCallback(async () => {
    if (!user || !activeSos) return;
    setSosBusy(true);
    setSosError(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/sos/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          eventId: activeSos.id,
          userName: activeSos.userName,
          lat: activeSos.lat,
          lng: activeSos.lng,
          addressLabel: activeSos.addressLabel,
          note: activeSos.note,
          contacts: sosNotifications.map((n) => ({
            name: n.contactName,
            phone: n.contactPhone,
            email: n.contactEmail,
          })),
        }),
      });
      const payload = resp.ok
        ? ((await resp.json()) as {
            receipts?: Array<{ contactEmail: string; deliveryStatus: SosNotification['deliveryStatus'] }>;
          })
        : null;

      await Promise.all(
        sosNotifications.map(async (n) => {
          const nextStatus =
            payload?.receipts?.find((r) => r.contactEmail === n.contactEmail)?.deliveryStatus ??
            'retry_pending';
          await updateDoc(doc(db, 'sosEvents', activeSos.id, 'notifications', n.id), {
            deliveryStatus: nextStatus,
            attempts: Math.min(20, n.attempts + 1),
            updatedAt: serverTimestamp(),
          });
        })
      );
    } catch {
      setSosError('Retry failed due to network error. Emergency dial buttons remain available.');
    } finally {
      setSosBusy(false);
    }
  }, [user, activeSos, sosNotifications, getIdToken]);

  const handleResolveSos = useCallback(async () => {
    if (!user || !activeSos) return;
    setSosBusy(true);
    try {
      await updateDoc(doc(db, 'sosEvents', activeSos.id), {
        status: 'resolved',
        updatedAt: serverTimestamp(),
      });
      setSosModalOpen(false);
    } catch (err) {
      setSosError(err instanceof Error ? err.message : 'Unable to resolve SOS event.');
    } finally {
      setSosBusy(false);
    }
  }, [user, activeSos]);

  // Route Deviation Monitoring
  const effectiveGps = simulatedGpsOverride ?? userLocation;
  const deviationStatus = useMemo(() => {
    if (!activeNavigationRoute || !effectiveGps) return null;
    return checkRouteDeviation(effectiveGps, activeNavigationRoute.path, 250);
  }, [activeNavigationRoute, effectiveGps]);

  // Sync selectedRouteId when routes array updates
  useEffect(() => {
    if (routes.length > 0 && (!selectedRouteId || !routes.some((r) => r.routeId === selectedRouteId))) {
      setSelectedRouteId(routes[0].routeId);
    }
  }, [routes, selectedRouteId]);

  // Handlers for Incidents, Contacts, Accommodations, Admin
  const handleSubmitIncident = useCallback(
    async (input: {
      city: string;
      category: IncidentCategory;
      severity: IncidentSeverity;
      title: string;
      description: string;
      lat: number;
      lng: number;
      occurredTimeBand: TimeBand;
    }) => {
      if (!user) return;
      const id = generateDocId('inc');
      await setDoc(doc(db, 'incidents', id), {
        reporterId: user.uid,
        city: clampString(input.city, 60),
        category: input.category,
        severity: input.severity,
        title: clampString(input.title, 120),
        description: clampString(input.description, 600),
        lat: input.lat,
        lng: input.lng,
        occurredTimeBand: input.occurredTimeBand,
        status: 'unverified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPinModeActive(false);
    },
    [user]
  );

  const handleAddContact = useCallback(
    async (input: {
      name: string;
      phone: string;
      email: string;
      relationship: string;
      canViewLiveLocation: boolean;
      notifyOnSos: boolean;
    }) => {
      if (!user) return;
      const id = generateDocId('tc');
      await setDoc(doc(db, 'trustedContacts', id), {
        ownerId: user.uid,
        name: clampString(input.name, 80),
        phone: clampString(input.phone, 20),
        email: clampString(input.email.toLowerCase(), 120),
        relationship: clampString(input.relationship, 40),
        canViewLiveLocation: input.canViewLiveLocation,
        notifyOnSos: input.notifyOnSos,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    [user]
  );

  const handleToggleContactPermission = useCallback(
    async (contact: TrustedContact, field: 'canViewLiveLocation' | 'notifyOnSos') => {
      await updateDoc(doc(db, 'trustedContacts', contact.id), {
        [field]: !contact[field],
        updatedAt: serverTimestamp(),
      });
    },
    []
  );

  const handleDeleteContact = useCallback(async (contactId: string) => {
    await deleteDoc(doc(db, 'trustedContacts', contactId));
  }, []);

  const handleAcknowledgeSharedSos = useCallback(async (eventId: string) => {
    await updateDoc(doc(db, 'sosEvents', eventId), {
      status: 'acknowledged',
      updatedAt: serverTimestamp(),
    });
  }, []);

  const handleLoadReviews = useCallback(async (propertyId: string) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'accommodations', propertyId, 'reviews'), limit(20))
      );
      setReviewsByProperty((prev) => ({
        ...prev,
        [propertyId]: snap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            propertyId: String(v.propertyId),
            authorId: String(v.authorId),
            authorName: String(v.authorName),
            safetyRating: Number(v.safetyRating),
            comment: String(v.comment),
            createdAt: formatFirestoreTimestamp(v.createdAt),
          };
        }),
      }));
    } catch {
      // Property may be seeded locally before Firestore sync
    }
  }, []);

  const handleCreateProperty = useCallback(
    async (input: {
      name: string;
      stayType: StayType;
      city: string;
      locality: string;
      address: string;
      lat: number;
      lng: number;
      priceInr: number;
      priceUnit: 'month' | 'night';
      womenOnly: boolean;
      amenities: string[];
      safetySummary: string;
      docType: VerificationDocument['docType'];
      referenceNumber: string;
      documentSummary: string;
    }) => {
      if (!user || !profile) return;
      const propertyId = generateDocId('stay');
      const imageByCity: Record<string, string> = {
        Bengaluru: '/src/assets/images/stay_bengaluru_coliving_1797598027706.jpg',
        Mumbai: '/src/assets/images/stay_mumbai_hostel_1797598027434.jpg',
        'Delhi NCR': '/src/assets/images/stay_delhi_pg_1797598027588.jpg',
        Pune: '/src/assets/images/stay_pune_shortstay_1797598029278.jpg',
        Hyderabad: '/src/assets/images/stay_hyderabad_home_1797598028136.jpg',
      };

      await setDoc(doc(db, 'accommodations', propertyId), {
        providerId: user.uid,
        providerName: clampString(profile.displayName, 80),
        name: clampString(input.name, 120),
        stayType: input.stayType,
        city: clampString(input.city, 60),
        locality: clampString(input.locality, 80),
        address: clampString(input.address, 200),
        lat: input.lat,
        lng: input.lng,
        priceInr: input.priceInr,
        priceUnit: input.priceUnit,
        womenOnly: input.womenOnly,
        amenities: input.amenities.slice(0, 15),
        imageUrl: imageByCity[input.city] || imageByCity.Bengaluru,
        verificationStatus: 'pending_review',
        verificationNotes: 'Submitted verification document; awaiting administrator review.',
        safetySummary: clampString(input.safetySummary, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const docId = generateDocId('verdoc');
      await setDoc(doc(db, 'accommodations', propertyId, 'verifications', docId), {
        propertyId,
        providerId: user.uid,
        docType: input.docType,
        referenceNumber: clampString(input.referenceNumber, 80),
        documentSummary: clampString(input.documentSummary, 400),
        reviewStatus: 'pending',
        reviewComment: '',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    [user, profile]
  );

  const handleSubmitEnquiry = useCallback(
    async (input: {
      property: Accommodation;
      moveInDate: string;
      durationNote: string;
      message: string;
    }) => {
      if (!user || !profile) return;
      // Ensure property exists in Firestore if seeded
      if (input.property.isSeeded) {
        throw new Error(
          'This demo catalog stay has not been synced to Firestore yet. Ask an Admin to sync the baseline catalog or enquire on a live provider listing.'
        );
      }
      const enquiryId = generateDocId('enq');
      await setDoc(doc(db, 'bookingEnquiries', enquiryId), {
        propertyId: input.property.id,
        propertyName: clampString(input.property.name, 120),
        providerId: input.property.providerId,
        requesterId: user.uid,
        requesterName: clampString(profile.displayName, 80),
        moveInDate: clampString(input.moveInDate, 20),
        durationNote: clampString(input.durationNote, 120),
        message: clampString(input.message, 400),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    [user, profile]
  );

  const handleSubmitReview = useCallback(
    async (input: { propertyId: string; safetyRating: number; comment: string }) => {
      if (!user || !profile) return;
      const reviewId = generateDocId('rev');
      await setDoc(doc(db, 'accommodations', input.propertyId, 'reviews', reviewId), {
        propertyId: input.propertyId,
        authorId: user.uid,
        authorName: clampString(profile.displayName, 80),
        safetyRating: Math.max(1, Math.min(5, Math.round(input.safetyRating))),
        comment: clampString(input.comment, 500),
        createdAt: serverTimestamp(),
      });
      await handleLoadReviews(input.propertyId);
    },
    [user, profile, handleLoadReviews]
  );

  const handleReportProperty = useCallback(
    async (input: {
      property: Accommodation;
      reason: 'misleading_safety' | 'unverified_claim' | 'harassment' | 'unsafe_premises';
      details: string;
    }) => {
      if (!user) return;
      const reportId = generateDocId('rep');
      await setDoc(doc(db, 'propertyReports', reportId), {
        propertyId: input.property.id,
        propertyName: clampString(input.property.name, 120),
        reporterId: user.uid,
        reason: input.reason,
        details: clampString(input.details, 500),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    [user]
  );

  // Admin actions
  const handleReviewAccommodation = useCallback(
    async (property: Accommodation, decision: 'verified' | 'rejected', comment: string) => {
      await updateDoc(doc(db, 'accommodations', property.id), {
        verificationStatus: decision,
        verificationNotes: clampString(comment, 400),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        `property_${decision}`,
        'accommodations',
        property.id,
        `${decision.toUpperCase()} property ${property.name}: ${comment}`
      );
    },
    [writeAuditLog]
  );

  const handleModerateIncident = useCallback(
    async (incident: SafetyIncident, status: 'verified' | 'resolved' | 'dismissed') => {
      await updateDoc(doc(db, 'incidents', incident.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        `incident_${status}`,
        'incidents',
        incident.id,
        `Updated incident "${incident.title}" to ${status}`
      );
    },
    [writeAuditLog]
  );

  const handleUpdateSosStatus = useCallback(
    async (eventId: string, status: 'acknowledged' | 'resolved') => {
      await updateDoc(doc(db, 'sosEvents', eventId), {
        status,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog('sos_status_update', 'sosEvents', eventId, `SOS event marked ${status}`);
    },
    [writeAuditLog]
  );

  const handleModerateReport = useCallback(
    async (reportId: string, status: 'reviewed' | 'dismissed') => {
      await updateDoc(doc(db, 'propertyReports', reportId), {
        status,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog('report_moderated', 'propertyReports', reportId, `Report marked ${status}`);
    },
    [writeAuditLog]
  );

  const handleSeedCatalogToFirestore = useCallback(async () => {
    if (!user || !isAdmin) return;
    const batch = writeBatch(db);
    SEED_ACCOMMODATIONS.forEach((stay) => {
      const { isSeeded: _omit, createdAt: _c, updatedAt: _u, ...rest } = stay;
      batch.set(doc(db, 'accommodations', stay.id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    SEED_INCIDENTS.slice(0, 5).forEach((inc) => {
      const { isSeeded: _omit, createdAt: _c, updatedAt: _u, ...rest } = inc;
      batch.set(doc(db, 'incidents', inc.id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    await writeAuditLog(
      'seed_baseline_catalog',
      'accommodations',
      'batch',
      'Synced baseline Indian accommodations and safety incidents to Firestore.'
    );
  }, [user, isAdmin, writeAuditLog]);

  const handleSimulateOffRouteCheck = useCallback(() => {
    if (!activeNavigationRoute || activeNavigationRoute.path.length === 0) return;
    const anchor = activeNavigationRoute.path[Math.floor(activeNavigationRoute.path.length / 2)];
    const candidateOffsets = [
      { dLat: 0.0045, dLng: 0.0 },
      { dLat: -0.0045, dLng: 0.0 },
      { dLat: 0.0, dLng: 0.0045 },
      { dLat: 0.0, dLng: -0.0045 },
      { dLat: 0.006, dLng: 0.006 },
    ];
    for (const off of candidateOffsets) {
      const candidate = {
        lat: Number((anchor.lat + off.dLat).toFixed(6)),
        lng: Number((anchor.lng + off.dLng).toFixed(6)),
      };
      if (checkRouteDeviation(candidate, activeNavigationRoute.path, 250).deviated) {
        setSimulatedGpsOverride(candidate);
        return;
      }
    }
    setSimulatedGpsOverride({
      lat: Number((anchor.lat + 0.008).toFixed(6)),
      lng: Number((anchor.lng + 0.008).toFixed(6)),
    });
  }, [activeNavigationRoute]);

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'map', label: 'Safety Map', icon: MapIcon },
    { id: 'routes', label: 'Safe Routes', icon: Navigation },
    { id: 'stays', label: 'Verified Stays', icon: Building2 },
    { id: 'incidents', label: 'Report', icon: AlertTriangle },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'settings', label: 'Privacy', icon: Settings },
    ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin', icon: ShieldCheck }] : []),
  ];

  const nearestSupportHubs = useMemo(() => {
    const focus = effectiveGps ?? cityPreset.center;
    return facilities
      .map((f) => ({
        facility: f,
        distanceMeters: Math.round(haversineDistanceMeters(focus, { lat: f.lat, lng: f.lng })),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 4);
  }, [facilities, effectiveGps, cityPreset.center]);

  return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        {/* Mandatory Case A Quota Exceeded Sticky Banner */}
        {quotaExceeded && (
          <div
            role="alert"
            className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
          >
            <p className="font-medium">
              Google Maps API quota reached for this demo key. Map features may be degraded. Check quota details or switch to your own Google Cloud project key in AI Studio.
            </p>
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noreferrer"
              className="font-semibold underline text-amber-900 whitespace-nowrap"
            >
              View quota guide
            </a>
          </div>
        )}

        {/* 3-Zone Top Bar Contract (single-line controls, clean hierarchy) */}
        <header className="sticky top-0 z-40 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="leading-tight">
              <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
                Aashraya
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 ml-2 whitespace-nowrap">
                Women’s Safety & Verified Stays
              </span>
            </div>
          </div>

          {/* Center Navigation Links (Desktop) */}
          <nav aria-label="Primary sections" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Action Cluster: SOS Trigger + Auth */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSosModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-4 h-4" />
              {activeSos ? 'Active SOS' : 'Trigger SOS'}
            </button>

            {authReady && user ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{profile?.displayName?.split(' ')[0] || 'Sign out'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signIn()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in
              </button>
            )}
          </div>
        </header>

        {authError && (
          <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-800 text-center">
            {authError}
          </div>
        )}

        {/* Main Shell: Workspace First on Mobile, Persistent Left Rail on Desktop */}
        <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 py-5 pb-20 lg:pb-8 flex flex-col lg:flex-row gap-6">
          {/* Desktop Left Rail */}
          <aside className="order-2 lg:order-1 w-full lg:w-72 shrink-0 space-y-4">
            {/* City Focus & Live GPS Sharing */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
              <div>
                <label htmlFor="city-focus-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  Active Indian Metro Region
                </label>
                <select
                  id="city-focus-select"
                  value={selectedCityName}
                  onChange={(e) => {
                    setSelectedCityName(e.target.value);
                    setSimulatedGpsOverride(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900"
                >
                  {INDIA_CITIES.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Radio className={`w-3.5 h-3.5 ${trackingActive ? 'text-teal-700' : 'text-slate-400'}`} />
                    Opt-In Live GPS Share
                  </span>
                  <span className="text-xs font-mono-tabular text-slate-500">
                    {trackingActive ? 'Active' : 'Paused'}
                  </span>
                </div>

                {activeSession && (
                  <p className="text-xs font-mono-tabular text-teal-800 bg-teal-50 border border-teal-200 rounded-xl px-2.5 py-1.5">
                    Share Code: {activeSession.shareCode} · ±{Math.round(gpsAccuracy)}m
                  </p>
                )}

                {effectiveGps && (
                  <p className="text-xs font-mono-tabular text-slate-600">
                    GPS: {effectiveGps.lat.toFixed(5)}, {effectiveGps.lng.toFixed(5)}
                  </p>
                )}

                {gpsError && <p className="text-xs text-amber-700">{gpsError}</p>}

                {trackingActive ? (
                  <button
                    type="button"
                    onClick={() => void handleStopTracking()}
                    className="w-full py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Stop Live Tracking
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartTracking()}
                    className="w-full py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                  >
                    Start Live Location Share
                  </button>
                )}
              </div>
            </div>

            {/* Active Monitored Route Summary */}
            {activeNavigationRoute && (
              <div className="bg-white border border-teal-200 rounded-2xl p-4 space-y-2">
                <p className="text-xs font-semibold text-teal-800 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5" />
                  Monitoring: {activeNavigationRoute.label}
                </p>
                <p className="text-xs text-slate-600 font-mono-tabular">
                  {deviationStatus?.deviated
                    ? `Deviation: ${deviationStatus.deviationMeters}m off corridor`
                    : `On corridor (${deviationStatus?.deviationMeters ?? 0}m variance)`}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSimulateOffRouteCheck}
                    className="text-xs font-semibold text-amber-800 underline"
                  >
                    Test Deviation
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNavigationRoute(null);
                      setSimulatedGpsOverride(null);
                    }}
                    className="text-xs font-medium text-slate-600 underline"
                  >
                    End Monitor
                  </button>
                </div>
              </div>
            )}

            {/* Nearby Support Facilities & India Helplines */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                Nearby Emergency Support ({cityPreset.name})
              </h2>
              <div className="divide-y divide-slate-100">
                {nearestSupportHubs.map(({ facility, distanceMeters }) => (
                  <div key={facility.id} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">{facility.name}</p>
                      <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
                        {distanceMeters < 1000
                          ? `${distanceMeters}m`
                          : `${(distanceMeters / 1000).toFixed(1)}km`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 capitalize">
                      {facility.type.replace('_', ' ')} ·{' '}
                      {facility.source === 'google_places' ? 'Google Places' : 'Directory'}
                    </p>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">India 24x7 Helplines</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {EMERGENCY_HELPLINES_INDIA.slice(0, 2).map((line) => (
                    <a
                      key={line.number}
                      href={`tel:${line.number}`}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-800 hover:bg-red-100 font-mono-tabular"
                    >
                      <PhoneCall className="w-3 h-3" />
                      Dial {line.number}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* Primary Workspace Area */}
          <main className="order-1 lg:order-2 flex-1 min-w-0 space-y-5">
            {activeTab === 'map' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-lg font-bold text-slate-900">
                      Geospatial Safety & Support Map — {cityPreset.name}
                    </h1>
                    <p className="text-xs text-slate-500">
                      Explore community-reported safety hotspots, police & hospital hubs, and verified women-friendly stays.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowHotspots((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl border font-medium ${
                        showHotspots
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {showHotspots ? 'Hotspots On' : 'Hotspots Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStaysOnMap((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl border font-medium ${
                        showStaysOnMap
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {showStaysOnMap ? 'Stays On Map' : 'Stays Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('routes')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-700 text-white font-semibold hover:bg-teal-800"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Plan Safe Route
                    </button>
                  </div>
                </div>

                <SafetyMapCanvas
                  center={cityPreset.center}
                  userLocation={effectiveGps}
                  incidents={incidents}
                  facilities={facilities}
                  accommodations={accommodations}
                  activeSos={activeSos}
                  routes={routes}
                  selectedRouteId={selectedRouteId}
                  showStaysOnMap={showStaysOnMap}
                  showHotspots={showHotspots}
                  pinModeActive={pinModeActive}
                  onMapClickForPin={(pt) => {
                    setPinnedIncidentPoint(pt);
                    setPinModeActive(false);
                    setActiveTab('incidents');
                  }}
                  onSelectStay={() => setActiveTab('stays')}
                />

                {/* Quick Summary Strip (Zero-pill clean metrics) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                    <p className="text-xs text-slate-500">Mapped Safety Reports</p>
                    <p className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
                      {incidents.filter((i) => i.city === cityPreset.name).length}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                    <p className="text-xs text-slate-500">Support Hubs Nearby</p>
                    <p className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
                      {facilities.length}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                    <p className="text-xs text-slate-500">Verified Stays ({cityPreset.name})</p>
                    <p className="text-xl font-bold font-mono-tabular text-teal-700 mt-0.5">
                      {
                        accommodations.filter(
                          (a) => a.city === cityPreset.name && a.verificationStatus === 'verified'
                        ).length
                      }
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                    <p className="text-xs text-slate-500">Trusted SOS Contacts</p>
                    <p className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
                      {contacts.filter((c) => c.notifyOnSos).length}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'routes' && (
              <div className="space-y-5">
                <SafeRoutingPanel
                  cityPreset={cityPreset}
                  userLocation={effectiveGps}
                  routes={routes}
                  selectedRouteId={selectedRouteId}
                  isLoading={routesLoading}
                  error={routesError}
                  usedFallback={usedFallback}
                  activeNavigationRoute={activeNavigationRoute}
                  deviationStatus={deviationStatus}
                  onComputeRoutes={(params: {
                    origin: LatLngPoint;
                    destination: LatLngPoint;
                    travelMode: TravelModeOption;
                    timeBand: TimeBand;
                  }) => {
                    void computeSafeRoutes({
                      ...params,
                      incidents,
                      facilities,
                    });
                  }}
                  onSelectRoute={setSelectedRouteId}
                  onStartNavigation={(route) => {
                    setActiveNavigationRoute(route);
                    setSelectedRouteId(route.routeId);
                    setSimulatedGpsOverride(null);
                  }}
                  onStopNavigation={() => {
                    setActiveNavigationRoute(null);
                    setSimulatedGpsOverride(null);
                  }}
                  onSimulateOffRouteCheck={handleSimulateOffRouteCheck}
                  onTriggerSosFromDeviation={() => setSosModalOpen(true)}
                />

                <SafetyMapCanvas
                  center={cityPreset.center}
                  userLocation={effectiveGps}
                  incidents={incidents}
                  facilities={facilities}
                  accommodations={accommodations}
                  activeSos={activeSos}
                  routes={routes}
                  selectedRouteId={selectedRouteId}
                  showStaysOnMap={false}
                  showHotspots={true}
                  pinModeActive={false}
                />
              </div>
            )}

            {activeTab === 'stays' && (
              <AccommodationsView
                accommodations={accommodations}
                reviewsByProperty={reviewsByProperty}
                isSignedIn={Boolean(user)}
                defaultCity={selectedCityName}
                onSignIn={() => void signIn()}
                onLoadReviews={handleLoadReviews}
                onCreateProperty={handleCreateProperty}
                onSubmitEnquiry={handleSubmitEnquiry}
                onSubmitReview={handleSubmitReview}
                onReportProperty={handleReportProperty}
              />
            )}

            {activeTab === 'incidents' && (
              <div className="space-y-5">
                {pinModeActive && (
                  <SafetyMapCanvas
                    center={cityPreset.center}
                    userLocation={effectiveGps}
                    incidents={incidents}
                    facilities={facilities}
                    accommodations={accommodations}
                    activeSos={activeSos}
                    routes={[]}
                    selectedRouteId={null}
                    showStaysOnMap={false}
                    showHotspots={true}
                    pinModeActive={pinModeActive}
                    onMapClickForPin={(pt) => {
                      setPinnedIncidentPoint(pt);
                      setPinModeActive(false);
                    }}
                  />
                )}
                <IncidentReportPanel
                  city={selectedCityName}
                  defaultPoint={effectiveGps ?? cityPreset.center}
                  pinnedPoint={pinnedIncidentPoint}
                  pinModeActive={pinModeActive}
                  isSignedIn={Boolean(user)}
                  incidents={incidents}
                  onTogglePinMode={() => setPinModeActive((v) => !v)}
                  onUseCurrentGps={() => effectiveGps}
                  onSignIn={() => void signIn()}
                  onSubmitIncident={handleSubmitIncident}
                />
              </div>
            )}

            {activeTab === 'contacts' && (
              <TrustedContactsPanel
                isSignedIn={Boolean(user)}
                contacts={contacts}
                sharedSessions={sharedSessions}
                sharedSosEvents={sharedSosEvents}
                onSignIn={() => void signIn()}
                onAddContact={handleAddContact}
                onToggleContactPermission={handleToggleContactPermission}
                onDeleteContact={handleDeleteContact}
                onAcknowledgeSharedSos={handleAcknowledgeSharedSos}
              />
            )}

            {activeTab === 'settings' && (
              <PrivacySettingsView
                key={`${profile?.uid ?? 'guest'}-${profile?.updatedAt ?? '0'}`}
                isSignedIn={Boolean(user)}
                profile={profile}
                privateInfo={privateInfo}
                locationHistory={locationHistory}
                onSignIn={() => void signIn()}
                onSaveProfile={updateProfilePreferences}
                onSavePrivateInfo={updatePrivateInfo}
                onPurgeHistory={handlePurgeLocationHistory}
              />
            )}

            {activeTab === 'admin' && (
              <AdminDashboardView
                isAdmin={isAdmin}
                isSignedIn={Boolean(user)}
                accommodations={accommodations}
                incidents={incidents}
                sosEvents={adminSosEvents}
                propertyReports={adminReports}
                users={adminUsers}
                auditLogs={adminAuditLogs}
                onSignIn={() => void signIn()}
                onReviewAccommodation={handleReviewAccommodation}
                onModerateIncident={handleModerateIncident}
                onUpdateSosStatus={handleUpdateSosStatus}
                onModerateReport={handleModerateReport}
                onSeedCatalogToFirestore={handleSeedCatalogToFirestore}
              />
            )}
          </main>
        </div>

        {/* Mobile Bottom Thumb Navigation (Height <= 56px to respect <= 15% sticky chrome cap) */}
        <nav
          aria-label="Mobile sections"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white border-t border-slate-200 flex items-center px-1"
        >
          {[
            { id: 'map' as const, label: 'Map', icon: MapIcon },
            { id: 'routes' as const, label: 'Routes', icon: Navigation },
            { id: 'stays' as const, label: 'Stays', icon: Building2 },
            { id: 'incidents' as const, label: 'Report', icon: AlertTriangle },
            { id: 'contacts' as const, label: 'Contacts', icon: Users },
            {
              id: (isAdmin ? 'admin' : 'settings') as ActiveTab,
              label: isAdmin ? 'Admin' : 'Privacy',
              icon: isAdmin ? ShieldCheck : MapPin,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap ${
                  active ? 'text-teal-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <SosModal
          isOpen={sosModalOpen}
          onClose={() => setSosModalOpen(false)}
          isSignedIn={Boolean(user)}
          userLocation={effectiveGps}
          fallbackLocation={cityPreset.center}
          fallbackLabel={cityPreset.name}
          contacts={contacts}
          activeSos={activeSos}
          notifications={sosNotifications}
          isSubmitting={sosBusy}
          error={sosError}
          onSignIn={() => void signIn()}
          onTriggerSos={handleTriggerSos}
          onRetryNotifications={handleRetrySosNotifications}
          onResolveSos={handleResolveSos}
        />
      </div>
  );
}
