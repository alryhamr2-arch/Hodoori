# Hodoori — Device Binding and Ownership Integrity Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: `device_claims`, `user_devices`, RLS, immutability/protection triggers, and profile ownership consistency.

## Outcome

The device-claim design has useful protections: a device claim is insert-only and immutable, and a device identifier already claimed by another account is not disclosed to the caller. Active device-binding updates are guarded by a trigger against changing the approved device identity/key or reset counter.

However, the current database contains device records whose owner IDs do not match any current `profiles.id`. These records must be reconciled against verified legacy identity mappings before account/device cutover. Do not delete, reset, or reassign them based only on the profile mismatch.

## Verified findings

### 1. Current device records and profile reconciliation
Aggregate counts:
- `user_devices`: 5 rows, all status `active`.
- `device_claims`: 3 rows, all have a non-empty owner field.
- Current profile inventory: 1 profile (primary administrator).
- Direct matching of the stored device owner strings against current profile UUIDs: 0 for both tables.
- One of the five `user_devices` owner values matches the `legacy_uid` of the single linked `legacy_identity_mappings` row, and that mapping points to the current profile.
- The single `legacy_firebase_profiles` row also has a matching mapping.
- The three `device_claims` owner values have no match to the current legacy mapping.

No owner IDs, device IDs, public keys, or other identifying values are included in this report.

This refines the initial mismatch finding: at least one active device record is attributable through the existing linked legacy identity mapping. The remaining four active device records and all three claim records still need verified reconciliation; do not assume they are stale.

### 2. Device claim flow
`hodoori_claim_device(p_device_id)`:
- requires an authenticated user and verified email;
- validates device identifier length and whitespace;
- inserts a claim bound to `auth.uid()`;
- is idempotent for the same owner;
- returns a generic conflict when a device is already owned by another account.

The `device_claims` table has RLS policies allowing verified users to insert only their own claim and read only their own claim. A trigger rejects UPDATE and DELETE, preserving the claim once written.

### 3. Active device binding protection
`user_devices` has:
- one-row-per-user unique index;
- verified-user policies for own read/insert/update;
- a trigger that prevents non-admin users from changing an active device ID, public key, reset counter, binding time, or status;
- only limited activity metadata may be changed by the owner while the binding is active.

These are structural/code findings; no device ownership takeover test was performed.

## Required next steps

1. Preserve the one active device record that matches the existing linked legacy identity mapping; validate the associated account's control before any operational use.
2. Join the remaining device owner references and all claim owner references to `legacy_identity_mappings` using a verified mapping process, not by guessing or matching email alone.
3. Classify every non-matching record as a verified legacy account, stale test artifact, or unresolved orphan. Preserve unresolved rows.
3. Define a trusted, audited device reset/rebind workflow for primary admin, including reset counter and revocation semantics.
4. Test device claim by same user, claim conflict by another user, direct UPDATE/DELETE denial, active binding mutation denial, authorized admin reset, and stale owner reconciliation.
5. Add the appropriate browser/device-key flow only after the account identity lifecycle is complete.

## Explicitly not done

- No device claims or user-device records were created, modified, reset, or deleted.
- No profiles, Auth users, or identity mappings were changed.
- No trigger, policy, or function was changed.
- No Firebase or production state was changed.
- No real-device/browser test was performed.
