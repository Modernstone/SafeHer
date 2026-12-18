import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BLUEPRINT_LIMITS,
  isValidId,
  validateAccommodationInput,
  validateIncidentInput,
  validateTrustedContactInput,
} from './src/utils/validation';

// Verifies both client-side blueprint validation parity and deployed firestore.rules constraints
const rulesText = fs.readFileSync('firestore.rules', 'utf8');

test('Dirty Dozen #1-2: User role self-escalation and shadow fields are blocked by firestore.rules', () => {
  assert.match(rulesText, /incoming\(\)\.role in \['user', 'provider'\] \|\| isAdmin\(\)/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
});

test('Dirty Dozen #3-4: Auto-verified accommodations and provider self-approval are blocked', () => {
  assert.match(rulesText, /incoming\(\)\.verificationStatus in \['unverified', 'pending_review'\]/);
  assert.match(rulesText, /match \/verifications\/\{docId\}[\s\S]*incoming\(\)\.reviewStatus == 'pending'[\s\S]*allow update: if isAdmin\(\)/);
});

test('Dirty Dozen #5-7: PII isolation and strict owner-scoped list queries', () => {
  assert.match(rulesText, /match \/private\/\{docId\}[\s\S]*docId == 'profile' && \(isOwner\(userId\) \|\| isAdmin\(\)\)/);
  assert.match(rulesText, /match \/trustedContacts\/\{contactId\}[\s\S]*allow list: if isSignedIn\(\) && \(existing\(\)\.ownerId == request\.auth\.uid \|\| isAdmin\(\)\)/);
});

test('Dirty Dozen #8-12: Array caps, terminal SOS lock, ID poisoning, server timestamps, immutable auditLogs', () => {
  assert.match(rulesText, /data\.sharedWithContactEmails\.size\(\) <= 10/);
  assert.match(rulesText, /existing\(\)\.status != 'resolved'/);
  assert.match(rulesText, /id\.size\(\) <= 128 && id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /match \/auditLogs\/\{logId\}[\s\S]*allow update, delete: if false;/);
});

test('Programmatic validation helpers reject malformed inputs matching blueprint limits', () => {
  assert.equal(isValidId('valid_id-123'), true);
  assert.equal(isValidId('bad/id/path'), false);
  assert.equal(isValidId('x'.repeat(BLUEPRINT_LIMITS.MAX_ID_LEN + 1)), false);

  assert.equal(
    validateTrustedContactInput({
      name: 'Priya Sharma',
      phone: '123',
      email: 'priya@example.com',
      relationship: 'Sister',
    }).valid,
    false
  );

  assert.equal(
    validateIncidentInput({
      title: 'Ok',
      description: 'Short',
      city: 'Bengaluru',
      lat: 999,
      lng: 77.6,
    }).valid,
    false
  );

  assert.equal(
    validateAccommodationInput({
      name: 'Tara Residency',
      city: 'Bengaluru',
      locality: 'Indiranagar',
      address: '12th Main Road, Bengaluru',
      priceInr: -500,
      safetySummary: '24x7 guard',
      lat: 12.97,
      lng: 77.64,
    }).valid,
    false
  );
});
