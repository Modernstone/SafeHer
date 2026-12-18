// Programmatic validation synchronized verbatim with firebase-blueprint.json constraints

export const BLUEPRINT_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  PHONE_REGEX: /^\+?[0-9\-\s]{7,20}$/,
  SHARE_CODE_REGEX: /^[A-Z0-9-]+$/,
  MAX_ID_LEN: 128,
  MAX_NAME_LEN: 80,
  MAX_CITY_LEN: 60,
  MAX_PHONE_LEN: 20,
  MAX_EMAIL_LEN: 120,
  MAX_REL_LEN: 40,
  MAX_ADDRESS_LEN: 200,
  MAX_NOTE_LEN: 500,
  MAX_TITLE_LEN: 120,
  MAX_DESC_LEN: 600,
  MAX_SHARED_EMAILS: 10,
  MAX_AMENITIES: 15,
  MAX_PRICE_INR: 500000,
} as const;

export function isValidId(value: string): boolean {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= BLUEPRINT_LIMITS.MAX_ID_LEN &&
    BLUEPRINT_LIMITS.ID_REGEX.test(value)
  );
}

export function isValidPhone(value: string): boolean {
  return (
    typeof value === 'string' &&
    value.trim().length >= 7 &&
    value.trim().length <= BLUEPRINT_LIMITS.MAX_PHONE_LEN &&
    BLUEPRINT_LIMITS.PHONE_REGEX.test(value.trim())
  );
}

export function isValidEmail(value: string): boolean {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed.length >= 3 && trimmed.length <= BLUEPRINT_LIMITS.MAX_EMAIL_LEN && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateTrustedContactInput(input: {
  name: string;
  phone: string;
  email: string;
  relationship: string;
}): ValidationResult {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  const rel = input.relationship.trim();

  if (name.length < 1 || name.length > BLUEPRINT_LIMITS.MAX_NAME_LEN) {
    return { valid: false, error: 'Contact name must be between 1 and 80 characters.' };
  }
  if (!isValidPhone(phone)) {
    return { valid: false, error: 'Enter a valid phone number (7 to 20 digits, e.g. +91 98765 43210).' };
  }
  if (!isValidEmail(email)) {
    return { valid: false, error: 'Enter a valid email address for contact authorization.' };
  }
  if (rel.length < 1 || rel.length > BLUEPRINT_LIMITS.MAX_REL_LEN) {
    return { valid: false, error: 'Relationship label must be between 1 and 40 characters.' };
  }
  return { valid: true };
}

export function validateIncidentInput(input: {
  title: string;
  description: string;
  city: string;
  lat: number;
  lng: number;
}): ValidationResult {
  if (input.title.trim().length < 3 || input.title.trim().length > BLUEPRINT_LIMITS.MAX_TITLE_LEN) {
    return { valid: false, error: 'Incident title must be between 3 and 120 characters.' };
  }
  if (input.description.trim().length < 5 || input.description.trim().length > BLUEPRINT_LIMITS.MAX_DESC_LEN) {
    return { valid: false, error: 'Incident description must be between 5 and 600 characters.' };
  }
  if (input.city.trim().length < 1 || input.city.trim().length > BLUEPRINT_LIMITS.MAX_CITY_LEN) {
    return { valid: false, error: 'City is required.' };
  }
  if (!isValidLatLng(input.lat, input.lng)) {
    return { valid: false, error: 'Valid map coordinates are required.' };
  }
  return { valid: true };
}

export function validateAccommodationInput(input: {
  name: string;
  city: string;
  locality: string;
  address: string;
  priceInr: number;
  safetySummary: string;
  lat: number;
  lng: number;
}): ValidationResult {
  if (input.name.trim().length < 3 || input.name.trim().length > BLUEPRINT_LIMITS.MAX_TITLE_LEN) {
    return { valid: false, error: 'Property name must be between 3 and 120 characters.' };
  }
  if (input.city.trim().length < 2 || input.city.trim().length > BLUEPRINT_LIMITS.MAX_CITY_LEN) {
    return { valid: false, error: 'City must be at least 2 characters.' };
  }
  if (input.locality.trim().length < 2 || input.locality.trim().length > 80) {
    return { valid: false, error: 'Locality must be between 2 and 80 characters.' };
  }
  if (input.address.trim().length < 5 || input.address.trim().length > BLUEPRINT_LIMITS.MAX_ADDRESS_LEN) {
    return { valid: false, error: 'Full address must be between 5 and 200 characters.' };
  }
  if (!Number.isFinite(input.priceInr) || input.priceInr <= 0 || input.priceInr > BLUEPRINT_LIMITS.MAX_PRICE_INR) {
    return { valid: false, error: 'Price in INR must be between ₹1 and ₹5,00,000.' };
  }
  if (input.safetySummary.trim().length < 5 || input.safetySummary.trim().length > 300) {
    return { valid: false, error: 'Safety summary must be between 5 and 300 characters.' };
  }
  if (!isValidLatLng(input.lat, input.lng)) {
    return { valid: false, error: 'Valid property coordinates are required.' };
  }
  return { valid: true };
}
