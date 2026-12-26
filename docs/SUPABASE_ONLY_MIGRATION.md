# Hodoori: Firebase-to-Supabase-only migration

Status: migration branch prepared; production remains unchanged.

## Target state
- Supabase Auth is the only identity/session provider.
- Supabase Postgres/Data API and narrowly scoped RPCs/Edge Functions are the only application data and privileged-operation backend.
- Supabase Storage is used for result PDFs and other uploaded files after bucket policies and migration are verified.
- Firebase Auth, Firestore, Cloud Functions, Firebase config files, and Firebase SDK imports are removed from the shipped app only after parity tests pass.
- GitHub Pages remains the static hosting target until a separately tested hosting change is approved.

## Verified current state (2026-12-26)
- `index.html` is a 755 KB monolithic page with a large inline ES module importing Firebase JS SDK 11.4.0.
- It initializes Firebase Auth, Firestore (non-default database), and Firebase Functions; many UI workflows directly call Firestore APIs and callable Cloud Functions.
- `package.json` currently has Express only; the page is served as static HTML and imports Firebase modules from gstatic.
- Supabase project ref: `zgxpoifvczmmuyyruimo`; project URL is configured in deployment, not hard-coded in this document.
- Supabase currently contains a partial Hodoori schema, 20 colleges and 113 specializations (previously verified), RLS policies, private helper functions, and one active Edge Function: `sync-primary-admin-claims`.
- The current Edge Function synchronizes the protected primary administrator's app_metadata; it is not a general role-assignment endpoint.
- Existing orphaned/legacy manager approval and assignment rows must be reconciled with trusted identity records before they can confer access.
- A Firestore archive exists in `hodoori_archive`; it is protected by RLS and must remain private.
- No production app connection, Firebase data, or Supabase production data was changed as part of this branch preparation.

## Migration rules
1. Do not expose Supabase service-role/secret keys in browser code. Browser uses only the publishable key; all privileged role changes and sensitive workflows go through authenticated, validated backend functions.
2. Never authorize from user-editable Auth user metadata. Use verified Auth identity plus server-controlled app_metadata and database profile/assignment state.
3. Keep RLS enabled on every exposed table. Policies must enforce tenant scope (university, college, specialization, batch) and ownership.
4. Preserve the existing single primary admin. University manager and college managers are ordinary registered users until their requests are approved; do not pre-create manager accounts.
5. Do not import orphaned legacy assignments as active roles. Reconcile each with a valid Auth user and canonical request/assignment evidence first.
6. Do not remove the protected Firestore archive or disable Firebase project resources until the new app passes the full acceptance suite and a recoverable backup is confirmed.

## Workstreams and acceptance gates
### A. Auth and routing
- Implement Supabase email/password sign-up, sign-in, sign-out, session restore, email confirmation, resend confirmation, and password reset.
- Replace Firebase auth-state listener and token refresh with Supabase Auth session handling.
- Resolve portal from the trusted `profiles` row plus active assignment tables; never infer a manager role from a saved browser intent.
- Verify that a college-manager account opens only its assigned college portal and that refresh/deep links restore the correct portal.

### B. Authorization and approvals
- Implement server-side approval for the primary admin to approve a university-manager request.
- Implement server-side approval for the university manager to assign one college to a college-manager request, enforcing one active manager per college and one active college per manager as intended.
- Implement college-manager approval of head requests with one active male and one active female head per specialization/batch, subject to the canonical business rules.
- Keep profile role changes, app_metadata changes, assignments, and audit logs in one trusted backend transaction/workflow.
- Test all denial cases, including cross-college reads/writes and self-promotion attempts.

### C. Application data
- Inventory every Firestore collection/query/write and map it to a Supabase table, view, RPC, or Storage bucket.
- Migrate students, profiles, head requests/assignments, lectures, attendance, exams/results, academic submissions, countdowns/settings, device locks/claims, audit logs, and catalog data.
- Normalize student numbers consistently (digits/hyphens) and validate result matching against student identity and cohort.
- Keep student QR display available offline through a minimal PWA cache; all result, ad, attendance, and management data remains online.

### D. Files and storage
- Create private Storage buckets and policies for result PDFs and other private documents.
- Migrate files with checksums and metadata mapping; test upload, download, replacement, and tenant isolation.

### E. Cutover and Firebase removal
- Run role-by-role acceptance tests and compare counts/IDs/checksums against the trusted source and archive.
- Switch the production frontend only after all gates pass.
- Verify sign-up/login, confirmation, every portal, approvals, catalog dropdowns, student registration, device locking, QR attendance, reports, result PDF upload/matching, exam countdown, offline QR, and security denials.
- Then remove Firebase SDK imports, Firebase configuration files, callable function dependencies, Firestore rules/deploy references, and Firebase service-worker dependencies from the active app.
- Keep a documented rollback snapshot until the post-cutover verification window is complete.

## Immediate blockers
- The current UI is tightly coupled to Firebase SDK semantics across a very large inline module; swapping only the bootstrap or login calls would leave the other portals broken.
- Supabase tables and RLS are not yet proven to provide parity for all Firestore workflows.
- Legacy manager records have unresolved Auth/profile identity links.
- Result PDF storage and migration parity still need explicit verification.
- Therefore this branch is intentionally not wired to production Supabase yet.


## Progress update (2026-12-26)
- Added a Supabase JS v2 browser client using the project's publishable key (no service-role key).
- Added Auth helpers for session restore, sign-in, sign-up, password reset, confirmation resend, sign-out, auth-state changes, and trusted profile/portal resolution.
- Added a proposed Auth-user trigger migration that provisions new signups as role='student' only. It intentionally does not grant manager/head/admin roles from user metadata.
- Added integration notes documenting that the trigger migration is NOT applied to production and the live Firebase UI is NOT switched.
- The current auth/profile relationship was checked: profiles.id references auth.users.id, but no auth.users insert trigger was present in the inspected trigger inventory.
- Next: validate the provisioning trigger in a disposable/local migration test, add approval Edge Functions with role and tenant checks, then map Firestore workflows one by one. Do not deploy the auth trigger or alter production until the SQL is validated and signup/profile/RLS tests pass.


## Latest live database verification (2026-12-26)

Direct read-only checks of the connected Supabase project confirmed these current row counts:
- `profiles`: 1
- `colleges`: 20
- `specializations`: 113
- `students`: 1
- `attendance`: 0
- `lectures`: 0
- `student_results`: 0
- `head_requests`: 1
- `college_manager_requests`: 1
- `university_manager_requests`: 1

All 28 public tables discovered in the schema have RLS enabled. This does **not** establish that all roles have correct policies: the policy inventory shows many tables with primary-admin-only access, while only a subset has specialized student/head/manager access rules. The operational data tables for attendance, lectures and results are empty in this Supabase snapshot, so they are not yet migrated/verified as complete.

The existing `supabase-admin-check.html` confirms the project's browser-safe Supabase URL and publishable key are already used by a separate admin diagnostic page. It is not the main app and does not prove that the main UI has been migrated.

The branch already contains the earlier Auth-client/trigger artifacts described above, but their exact source paths and build integration still need a tree-level review before relying on them. The live app remains Firebase-backed.

## Required next actions before any claim of completion

- Reconcile Firebase export/archive coverage and import missing operational records and files; the earlier export had permission-denied gaps, so do not use its partial row count as a complete source.
- Verify the existing Auth helper and signup trigger files in the branch, then test against disposable identities without changing the protected production admin.
- Add missing role-scoped RLS and narrowly scoped approval workflows only after mapping the complete authorization matrix.
- Build a Firebase-to-Supabase compatibility layer or replace each Firestore call site in the monolithic page; test every workflow before removing Firebase imports.
- Keep production cutover blocked while attendance, lectures and results remain empty or their source records are unreconciled.

Additional checks from the same live snapshot:
- `auth.users`: 1; `profiles`: 1; `legacy_identity_mappings`: 1; `legacy_firebase_profiles`: 1.
- `college_manager_assignments`: 1; `university_manager_slots`: 1; `head_assignments`: 0.
- Supabase Storage currently has no buckets. Private result-file storage and its access policies must be created and tested before results migration.
These counts reinforce that the current Supabase project is not yet a complete production replacement for the Firebase application.
