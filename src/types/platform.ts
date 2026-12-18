export type UserRole = 'user' | 'provider' | 'admin';
export type RetentionPolicy = '24h' | '7d' | '30d' | 'none';
export type StayType = 'home' | 'pg' | 'hostel' | 'short_stay';
export type VerificationStatus = 'unverified' | 'pending_review' | 'verified' | 'rejected';
export type IncidentCategory =
  | 'harassment'
  | 'poor_lighting'
  | 'stalking'
  | 'unsafe_transit'
  | 'suspicious_activity'
  | 'safe_hub';
export type IncidentSeverity = 'low' | 'medium' | 'high';
export type TimeBand = 'day' | 'evening' | 'late_night';
export type SosStatus = 'active' | 'acknowledged' | 'resolved';
export type DeliveryStatus = 'queued' | 'sent' | 'retry_pending' | 'acknowledged' | 'failed';
export type TravelModeOption = 'WALKING' | 'DRIVING' | 'TWO_WHEELER' | 'TRANSIT';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  city: string;
  trackingConsent: boolean;
  retentionPolicy: RetentionPolicy;
  createdAt: string;
  updatedAt: string;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  emergencyNote?: string;
  updatedAt: string;
}

export interface TrustedContact {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  relationship: string;
  canViewLiveLocation: boolean;
  notifyOnSos: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrackingSession {
  id: string;
  ownerId: string;
  ownerName: string;
  status: 'active' | 'stopped';
  shareCode: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  sharedWithContactEmails: string[];
  startedAt: string;
  updatedAt: string;
}

export interface LocationHistoryPoint {
  id: string;
  ownerId: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  recordedAt: string;
}

export interface SosEvent {
  id: string;
  ownerId: string;
  userName: string;
  status: SosStatus;
  lat: number;
  lng: number;
  addressLabel: string;
  note: string;
  sharedWithEmails: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SosNotification {
  id: string;
  eventId: string;
  ownerId: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  channel: 'sms_relay' | 'email_alert' | 'in_app';
  deliveryStatus: DeliveryStatus;
  attempts: number;
  statusDetail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SafetyIncident {
  id: string;
  reporterId: string;
  city: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  title: string;
  description: string;
  lat: number;
  lng: number;
  occurredTimeBand: TimeBand;
  status: 'unverified' | 'verified' | 'resolved' | 'dismissed';
  createdAt: string;
  updatedAt: string;
  isSeeded?: boolean;
}

export interface Accommodation {
  id: string;
  providerId: string;
  providerName: string;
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
  imageUrl: string;
  verificationStatus: VerificationStatus;
  verificationNotes: string;
  safetySummary: string;
  createdAt: string;
  updatedAt: string;
  isSeeded?: boolean;
}

export interface VerificationDocument {
  id: string;
  propertyId: string;
  providerId: string;
  docType: 'ownership_deed' | 'police_noc' | 'fire_safety' | 'business_id';
  referenceNumber: string;
  documentSummary: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  reviewComment: string;
  submittedAt: string;
  updatedAt: string;
}

export interface PropertyReview {
  id: string;
  propertyId: string;
  authorId: string;
  authorName: string;
  safetyRating: number;
  comment: string;
  createdAt: string;
}

export interface BookingEnquiry {
  id: string;
  propertyId: string;
  propertyName: string;
  providerId: string;
  requesterId: string;
  requesterName: string;
  moveInDate: string;
  durationNote: string;
  message: string;
  status: 'pending' | 'responded' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface PropertyReport {
  id: string;
  propertyId: string;
  propertyName: string;
  reporterId: string;
  reason: 'misleading_safety' | 'unverified_claim' | 'harassment' | 'unsafe_premises';
  details: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface EmergencyFacility {
  id: string;
  name: string;
  type: 'police' | 'hospital' | 'metro' | 'women_helpdesk';
  city: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  source: 'verified_directory' | 'google_places';
}

export interface RiskFactorBreakdown {
  label: string;
  impactPoints: number;
  sourceType: 'Verified Data' | 'Community Report' | 'Estimated Context';
  detail: string;
}

export interface EvaluatedRoute {
  routeId: string;
  label: string;
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  path: LatLngPoint[];
  estimatedRiskScore: number;
  riskTier: 'Low Estimated Risk' | 'Moderate Estimated Risk' | 'Elevated Estimated Risk';
  incidentExposureCount: number;
  highSeverityCount: number;
  nearbySafeHubCount: number;
  factors: RiskFactorBreakdown[];
  disclaimer: string;
  dataOrigin: 'google_routes_api' | 'corridor_fallback';
}
