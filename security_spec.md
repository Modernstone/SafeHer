# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`trustedContacts`, `trackingSessions`, `sosEvents`, `incidents`, `accommodations`, `bookingEnquiries`, `propertyReports`) must bind its owner/author field (`ownerId`, `reporterId`, `providerId`, `requesterId`, `authorId`) to `request.auth.uid` on creation and keep it immutable on update.
2. **No Self-Assigned Privileges**: Users creating `/users/{userId}` can only choose `role in ['user', 'provider']` and are strictly blocked from setting `role == 'admin'` or writing `/admins/{userId}`.
3. **PII Isolation**: Email, phone, and emergency medical notes live strictly in `/users/{userId}/private/profile`, readable only by the owner or an admin.
4. **Verification Workflow Integrity**: New `/accommodations/{propertyId}` documents can only be created with `verificationStatus in ['unverified', 'pending_review']`. Only verified admins (`isAdmin()`) may transition `verificationStatus` to `'verified'` or `'rejected'`.
5. **Terminal State Locking**: Once an `sosEvents/{eventId}` reaches `status == 'resolved'`, non-admins cannot reopen or modify it.
6. **Master Gate Relational Sync**: Subcollections (`points`, `notifications`, `verifications`) validate parent document ownership via `get()` and enforce path ID regex (`^[a-zA-Z0-9_\-]+$`).
7. **Temporal Integrity**: All `createdAt`, `updatedAt`, `startedAt`, `submittedAt`, and `recordedAt` fields must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation**: Create `/users/u1` with `{ uid: "u1", role: "admin" }` -> DENIED.
2. **Shadow Field Injection on Profile**: Create `/users/u1` with extra ghost field `{ isVerifiedAdmin: true }` -> DENIED.
3. **Auto-Verified Property Bypass**: Provider creates `/accommodations/p1` with `verificationStatus: "verified"` -> DENIED.
4. **Provider Self-Approving Verification Doc**: Provider updates `/accommodations/p1/verifications/d1` setting `reviewStatus: "approved"` -> DENIED.
5. **PII Cross-User Read**: User `u2` calls `get` on `/users/u1/private/profile` -> DENIED.
6. **Cross-Owner Contact Spoofing**: User `u2` creates `/trustedContacts/c1` with `ownerId: "u1"` -> DENIED.
7. **Blanket List Scraping on Contacts**: User `u2` runs unfiltered `list` on `/trustedContacts` -> DENIED.
8. **Unbounded Array Denial-of-Wallet**: User `u1` creates `/trackingSessions/s1` with `sharedWithContactEmails` containing 15 items (`> 10`) -> DENIED.
9. **Reopening Resolved SOS**: User `u1` updates `/sosEvents/s1` (currently `status: "resolved"`) back to `status: "active"` -> DENIED.
10. **Path ID Poisoning**: User `u1` attempts `create` on `/incidents/` with 200-char ID or invalid characters -> DENIED.
11. **Client Timestamp Forgery**: User `u1` creates `/incidents/i1` with a backdated `createdAt` not equal to `request.time` -> DENIED.
12. **Audit Log Tampering**: Non-admin or admin attempts `update` or `delete` on `/auditLogs/log1` -> DENIED.
