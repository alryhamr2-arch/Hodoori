# Hodoori — Firestore to Supabase Migration Work Map

Date: 2026-12-26
Branch: `supabase-migration-staging`

## Current verified boundary

The staging frontend currently reads only these public surfaces from Supabase:
- Active public academic catalog: `universities`, `colleges`, `specializations`.
- Active official university links: `university_public_links`.

Verified current row counts: universities 1/1 active, colleges 20/20 active, specializations 113/113 active, official links 10/10 active.

Firebase remains the active authentication provider and data source for protected application workflows. The production branch/site has not been switched. This document is a migration work map, not a declaration that these workflows have already moved.

## Static Firestore call-site inventory

A fresh static scan of staging `index.html` found these call counts. They are source call-site counts, not runtime request counts:

| API | Call sites |
| --- | ---: |
| getDoc | 52 |
| getDocs | 22 |
| getCountFromServer | 6 |
| setDoc | 18 |
| addDoc | 16 |
| updateDoc | 40 |
| onSnapshot | 1 |
| writeBatch | 14 |
| runTransaction | 2 |
| httpsCallable | 2 |

The application also uses a shared paged-read helper (`getAllDocsPaged`) with a default page size of 400 and a count helper (`getActiveCount`) that preserves legacy records where `is_active` is absent.

## Collection ownership and migration groups

The source contains these 24 Firestore collection names:

| Group | Collections | Required migration behavior |
| --- | --- | --- |
| Public academic reference | universities, colleges, specializations | Already cut over for public active-only reads. Admin writes, archive/restore, rename propagation and audit writes remain to migrate. |
| Identity and onboarding | profiles, students, student_locks, device_claims, user_devices | Supabase Auth identity must be authoritative; preserve verified-email checks, UID ownership, unique student-number reservation, device binding, lockout and archival behavior. |
| Roles and appointments | head_assignments, head_requests, college_manager_requests, college_manager_assignments, university_manager_requests, university_manager_slots | Scope every query/write to the authenticated actor's role and university/college/specialization. Approval/rejection and slot assignment must be atomic. |
| Teaching and attendance | departments, lectures, attendance, head_attendance | Preserve lecture ownership, specialization and batch scoping, QR/manual attendance, duplicate prevention, archival, counterpart-head attendance and reports. |
| Assessment | exams, student_results, result_review_cases | Preserve audience/college/batch/specialization visibility, CSV/PDF import validation, ambiguous-student review, result-type-specific clearing and chunked writes. |
| Platform governance | settings, audit_logs | Restrict settings writes to primary admin; append-only audit events must be emitted by trusted database functions for sensitive workflows. |
| Legacy / diagnostics | academic_submissions, test | Preserve any remaining business use; distinguish diagnostics from actual business records before removal. |

Other historical/archive tables in Supabase are not part of the 24 live Firestore collection names and must not be exposed as application APIs.

## Non-negotiable behavior to preserve

1. **Tenant boundaries:** Firestore rules are not post-query filters. Supabase RLS and RPC functions must enforce the same or narrower scope for each role; client-side filtering is not authorization.
2. **Legacy active-state semantics:** Some Firestore records omit `is_active`; existing helper logic treats missing as active unless archived. Do not silently reinterpret these as inactive during conversion.
3. **Atomic student registration:** Student record and university-number reservation/lock must commit together. The existing `hodoori_register_student` RPC is a candidate but still needs authenticated success, duplicate, and cross-user tests.
4. **Bulk results:** Existing code uses batches of up to 450 operations and deliberately preserves partial progress by chunk. Supabase implementation should use a bounded server-side RPC/job strategy, with an explicit all-or-nothing or resumable contract—not a naive client loop of independent writes.
5. **Appointment and attendance transactions:** Appointment review/finalization and counterpart-head attendance must use trusted atomic RPCs and write their audit event in the same transaction.
6. **Pagination:** Large student/attendance/report reads must not silently truncate at a single page. Implement deterministic keyset pagination and test boundary sizes around 400.
7. **Realtime:** The old app has one Firestore `onSnapshot` subscription. Supabase Realtime is not enabled for application tables yet; add only after tenant-scoped SELECT policies are verified.
8. **Auth claims:** Never authorize from editable user metadata. Use server-controlled app metadata/profile records and refresh JWT claims after role changes.

## Safe implementation order

1. Complete Supabase Auth bootstrap for the existing primary administrator in an isolated staging path; verify email-confirmed sign-in, profile load, trusted claims, refresh, sign-out and rejection of missing/inactive profiles.
2. Implement role/tenant authorization primitives and authenticated test fixtures without creating unwanted production accounts.
3. Move identity/onboarding workflows (student registration, device binding, profile completion) using transactional RPCs.
4. Move role requests and appointments with atomic review/finalization RPCs.
5. Move lectures, attendance and reporting; test duplicate scans and role-specific reports.
6. Move exams, result import/review/clear operations with resumable batch semantics.
7. Move settings, audit log and remaining catalog writes; then remove Firebase imports/config only after full regression.
8. Run browser end-to-end tests on staging, compare data counts and key invariants against a fresh Firebase export, then deploy and monitor.

## Explicitly not done

- No Firebase Auth, Firestore, Functions, or production hosting resource has been disabled or deleted.
- No production `main` branch source was changed.
- No successful authenticated browser end-to-end test has yet proved the new Supabase login and protected portal flows.
- No final data parity check against a fresh live Firebase export has been completed.


## Current execution checkpoint (2026-12-26)

- A standalone primary-admin Supabase Auth verification page now exists at `supabase-admin-auth-check.html` on this staging branch.
- It tests the existing account only: password sign-in, verified-email check, server-side trusted-claims synchronization, and active primary-admin profile validation.
- This is deliberately separate from the main app because its dashboard still relies on Firebase identity and Firestore reads/writes. Do not route the production or staging dashboard through Supabase Auth until those dependent workflows are migrated.
- Next gate: owner performs the real sign-in test on the isolated page; after that, migrate the admin dashboard's profile/bootstrap reads and then its protected data methods one workflow at a time.

## Primary administrator read-only slice — 2026-12-26

- The isolated primary-admin page now contains a read-only workspace summary for 12 core tables, gated by Supabase password sign-in, verified email, trusted primary-admin claim synchronization, and the caller's active primary-admin profile.
- The summary only issues exact-count/head queries for universities, colleges, specializations, students, lectures, attendance, exams, student_results, head_requests, audit_logs, college_manager_requests, and university_manager_requests.
- Database inspection confirmed RLS is enabled and a primary-admin-only authenticated policy exists on each of these 12 tables. Profile lookup remains caller-scoped through the dedicated profile policy; legacy identity tables remain outside the page.
- No edit controls are present. This is a safe read-only migration slice while full admin CRUD and atomic workflows are being ported.
- Real-browser verification remains a required gate: the account owner must sign in on the staging page so the JWT, edge-function claim refresh, own-profile read, and all 12 count queries can be tested end to end.

## Primary-admin workspace preview slice — 2026-12-26

- Added a bounded, allowlisted Supabase read helper for 11 primary-admin workspace tables and a staging-only page view that displays the latest five records per table.
- The helper checks the verified Auth user and active primary-admin profile before reading. RLS remains authoritative; the helper does not use a service-role key and exposes no write method.
- Primary-admin JWT-claims simulation confirms the expected visible-row counts across all 11 tables. Empty operational tables remain empty; this is not evidence that the corresponding workflows are migrated.
- Real browser sign-in, preview rendering, and end-to-end testing remain required before integrating this slice into the main app.


## Primary-admin audit query parity — 2026-12-26

- Implemented a Supabase adapter for the legacy admin audit filter (five target collections, newest first, bounded at 200) and switched the isolated admin test page to use it.
- Database inspection found 36 audit rows total; current JSONB target groups are `university_manager_requests` (3) and `user_devices` (33). No rows currently match the other three legacy filter values. This is a data-shape/count observation, not a missing-data diagnosis.
- SQL authenticated-role simulation with primary-admin claims returned the rows visible under RLS for the exact filter. This remains a simulated JWT test; a real browser-issued session is still required.
- The main portal's Firebase-backed audit page has not been switched yet; its Firebase identity/bootstrap and role flow remain dependencies.


## Platform settings workflow parity — 2026-12-26

- Legacy workflow identified: `loadSettings()` reads `settings/platform`; `saveSettings()` writes the platform name, Bahri institution label, academic year, semester, banner notice, and two registration/request toggles, then records `update_settings`.
- Supabase staging implementation now uses two narrowly scoped RPCs. Read and write are limited to the primary admin, based on trusted app_metadata plus the active profile. Write and audit insertion are atomic.
- RLS is enabled on `settings` with no direct policies, so the browser adapter intentionally does not query the table directly; the guarded read RPC is required.
- The staging-only settings editor is implemented. Main portal integration remains blocked on the overall Auth/session cutover and real browser verification.


## College management workflow parity — 2026-12-26

- Legacy workflow reviewed in `index.html`: add college, edit college, toggle active, archive and restore; each writes an audit record.
- Supabase staging now has a single atomic RPC covering the same five actions, restricted to the verified primary administrator and active Bahri university.
- Duplicate checking normalizes common Arabic letter variants (ة/ه, أ/إ/آ/ا, ى/ي) before comparing active college names.
- Staging client adapters and a separate test-page UI are present. This is not yet integrated into the main portal because the main portal still authenticates through Firebase.


## Specialization management workflow parity — 2026-12-26

- Legacy primary-admin actions reviewed: create specialization, edit name/code/university/college, activate/deactivate, archive, restore; each action records an audit event.
- Supabase staging implements the five action types in one guarded atomic RPC, validating that the selected college belongs to the active University of Bahri.
- Duplicate names are checked per college after Arabic character normalization.
- The isolated primary-admin test page now lists and manages the 113 migrated specialization records. No real browser test or production cutover has occurred.


## Student administration workflow — 2026-12-26

- Legacy admin edit workflow preserves the QR token, updates student identity fields and moves the unique university-number lock when the number changes.
- Legacy archive/restore updates both the student and global lock atomically for system administrators; scoped managers update only the student record.
- A primary-admin Supabase RPC and staging interface now cover edit, archive and restore. The RPC keeps lock migration and audit insertion transactional.
- Student creation is not yet switched. The existing `hodoori_register_student` path and admin-specific batch semantics require a separate parity review. Real-session and browser tests remain outstanding.


### Manual student creation parity — pending verification

- Added a primary-admin-only atomic Supabase RPC for manual student creation, including number-lock reservation, QR token generation and audit logging.
- This function is not yet connected to the staging UI because the rollback verification could not be completed. Do not cut over the legacy admin create flow until it is tested.



## Student workflow regression verification — 2026-12-27

- The primary-admin create-student RPC passed a SQL-level simulated-auth test. It created the student, university-number lock, and audit row inside a transaction; the transaction was rolled back and a separate query confirmed zero residual test rows.
- A full create → update university number → archive → restore test exposed a real conflict: the shared immutable-identity trigger rejected all updates to `student_locks`, breaking number-lock migration and archive/restore.
- A candidate trigger change was tested inside a transaction. It permits only UPDATEs to `student_locks` while executing under the verified `postgres` owner of the guarded SECURITY DEFINER student-management RPCs; direct authenticated updates remain blocked; deletes and `device_claims` mutations remain blocked.
- The candidate passed the full simulated-auth workflow assertions. The transaction was rolled back; no test student, lock, or audit row remains.
- Added `supabase/sql/hodoori_student_lock_trusted_updates.sql` and `SUPABASE_STUDENT_LOCK_TEST_REPORT.md` on this staging branch.
- The live trigger was deliberately not changed permanently. The migration must be reviewed and applied as a controlled database migration, then re-tested with a real browser session. Firebase and production `main` remain unchanged.


## Primary-admin manual student creation UI — 2026-12-27

- Added `createAdminStudent(payload)` to the staging Supabase client. It verifies the signed-in user and primary-admin profile, then calls the guarded atomic `hodoori_admin_create_student` RPC.
- Added a staging-only manual student form for name, university number, active college, and active specialization. The specialization list is filtered by the selected college and active Bahri university.
- On success the page refreshes the student list and workspace counts; database-side validation and audit logging remain authoritative.
- Source-level checks confirm the helper export, page import, form, handler, and catalog-loading calls are present.
- Not yet tested in a real browser session. The number-lock trigger migration is still a separate reviewed candidate and has not been applied permanently. Firebase and production `main` remain unchanged.


## Head appointment workflow compatibility audit — 2026-12-27

- Read-only audit added in `SUPABASE_HEAD_APPOINTMENT_COMPATIBILITY_AUDIT.md`.
- Found a mismatch between the legacy specialization-wide assignment key and the batch-specific key used by Supabase approval/counterpart attendance; university-head deactivation currently uses the specialization-wide key. The three Supabase workflows therefore do not target one consistent assignment row.
- Found that the current approval RPC casts the request's legacy Firebase UID directly to UUID instead of resolving it through `legacy_identity_mappings` to a Supabase Auth UUID.
- The staging client has a university-head deactivation adapter but no head-request approval/rejection adapter yet.
- No database writes, Auth changes, request reviews, Firebase changes, or production changes were made. Do not cut over this workflow until the identity mapping and assignment-key contract are corrected and transaction-tested.

- Follow-up aggregate check: the live staging database currently has zero head-assignment rows, and the existing head request has no matching linked identity in `legacy_identity_mappings`; the approval path is not testable against that request until the account is explicitly linked. No identity was created or modified.


## QR attendance security audit — 2026-12-27

- Added `SUPABASE_QR_ATTENDANCE_SECURITY_AUDIT.md` after comparing legacy QR scan flow with Supabase attendance RLS.
- The current authenticated INSERT policy allows `source='qr'` but does not verify the submitted QR token against the stored student token. Legacy UI validation is client-side only and can be bypassed by direct API calls.
- Recommended a trusted SECURITY DEFINER QR attendance RPC and separate manual-write authorization. Not applied pending transaction tests and a real fixture set.
- Staging currently has 1 student with a QR token, 0 lectures, and 0 attendance rows; no usable active head/lecture fixture set exists for end-to-end testing.
- No database changes, data writes, Firebase changes, or production deployment were made.


## Exams and student results access audit — 2026-12-27

- Added `SUPABASE_EXAMS_RESULTS_ACCESS_AUDIT.md` after comparing legacy portal workflows with Supabase RLS/RPC/client state.
- Both `exams` and `student_results` currently have only the primary-admin full-access policy. No student or college-manager read/write policies and no exam/result RPCs or client adapters were found.
- This blocks parity: legacy students read scoped college exam notices, college managers create college notices, and college managers publish results with ambiguous identity cases routed for review.
- Recommended explicit tenant-scoped read policies, trusted write/import/review RPCs, and published-only student visibility. No database, data, Firebase, or production changes were made.


## Account provisioning and role lifecycle audit — 2026-12-27

- Added `SUPABASE_ACCOUNT_PROVISIONING_ROLE_AUDIT.md`.
- Live profile inventory is the requested clean baseline: one active primary administrator profile, zero student profiles, zero other roles.
- Enabled `auth.users` AFTER INSERT trigger provisions every new Auth user as a student profile. It safely ignores user-supplied roles, but it does not consult `settings.platform.allow_student_self_signup`; disabling the setting therefore would not currently prevent trigger-based student profile creation.
- No complete manager-account lifecycle RPC/client adapter set was found. Assignment/request tables remain RLS-enabled and direct manager writes are not allowed.
- Staging admin UI hardcodes a university ID when saving colleges; replace with validated loaded university selection before reuse.
- No users, profiles, assignments, settings, triggers, database, Firebase, or production state were changed.


## Device binding and ownership integrity audit — 2026-12-27

- Added `SUPABASE_DEVICE_BINDING_INTEGRITY_AUDIT.md`.
- Device protection has useful safeguards: immutable device claims, verified-user own-row access, unique per-user active binding, and a trigger blocking owner-side changes to active device identity/key/reset fields.
- Reconciliation blocker: 5 active `user_devices` rows and 3 owned `device_claims` rows currently have zero owner UUID matches against the single current profile. Do not delete/reassign these rows until verified against legacy identity mappings and classified.
- No device rows, profiles, Auth users, mappings, policies, triggers, Firebase resources, or production deployments were changed.


## Public table privilege hardening audit — 2026-12-27

- Added `SUPABASE_PUBLIC_TABLE_PRIVILEGE_AUDIT.md`.
- Added candidate SQL `supabase/sql/hodoori_public_table_privileges_hardening.sql` and post-application assertion `supabase/tests/hodoori_public_table_privileges_test.sql`.
- Effective privilege check found all 28 public base tables expose TRUNCATE, REFERENCES, and TRIGGER to both `anon` and `authenticated`; RLS does not protect TRUNCATE.
- A rollback-only transaction verified that revoking those privileges from existing tables plus postgres-owned future defaults yields zero remaining unsafe effective privilege checks. The transaction was rolled back and changed no persistent state.
- The connected `postgres` role cannot alter `supabase_admin` default privileges; that owner-level follow-up remains required for full future-object hardening.
- No persistent database grants, policies, data, Firebase, or production state changed.


## Public schema RLS and function exposure review — 2026-12-27

- Added `SUPABASE_PUBLIC_SCHEMA_RLS_FUNCTION_REVIEW.md`.
- All 28 public base tables have RLS enabled and at least one policy; no public views/materialized views were found.
- Only one public SECURITY DEFINER function was found (Auth profile trigger), and it is not executable by anon/authenticated. Other public RPCs inspected are SECURITY INVOKER.
- This positive RLS baseline does not resolve feature-level tenant-scope gaps already documented for QR attendance, head appointments, and exams/results.
- Refined device mapping result: 1 of 5 active device records matches the single linked legacy mapping, which points to the current profile; 4 device records remain unmatched and all 3 device claims remain unmatched.
- No persistent DB, Auth, identity, Firebase, or production changes.


## Legacy identity claim workflow audit — 2026-12-27

- Added `SUPABASE_LEGACY_IDENTITY_CLAIM_AUDIT.md`.
- Found a lifecycle deadlock: Auth AFTER INSERT always provisions a default student profile, while `private.hodoori_claim_legacy_identity()` rejects any claimant whose Auth UUID already has a profile. Thus normal signup creates the exact condition that blocks legacy identity claim.
- Verified the rejection branch using a synthetic mapping and existing-profile JWT context inside a transaction; expected `23505` occurred and transaction rolled back.
- Recommended trusted provisioning intent and preserving primary-admin review; never trust user-editable metadata for account role. No persistent data/schema/auth/Firebase/production changes.


## Supabase Security Advisor review — 2026-12-27

- Added `SUPABASE_SECURITY_ADVISOR_REVIEW.md`.
- Advisor warns leaked-password protection is disabled; not changed. Enable through Auth password/security settings after reviewing the intended password policy.
- Advisor reports two `hodoori_archive` tables with RLS but no policies. Verified both are isolated: anon/authenticated have no schema USAGE and no table privileges. Preserve this isolation; no grants changed.
- No Auth settings, schema grants, table grants, RLS policies, data, Firebase, or production deployment changed.


## Auth cutover status clarification — 2026-12-27

- Staging `index.html` still uses Firebase Auth `createUserWithEmailAndPassword` for student registration and manager request flows. `supabase-client.js` explicitly states Firebase still owns Auth and protected workflows; it exposes Supabase sign-in/profile helpers but no Supabase signup/legacy claim adapter.
- The Supabase Auth provisioning/legacy-claim deadlock is therefore a future cutover blocker, not evidence that the current Firebase signup path is invoking Supabase Auth today.
- Do not switch the public UI to Supabase until the trusted signup intent, profile provisioning, legacy claim, and admin review sequence is redesigned and E2E tested.


## Firebase project deletion and Supabase-only recovery baseline — 2026-12-27

The owner has now reported that the original Firebase project was deleted. Treat Firebase as unavailable and do not attempt to initialize, query, or depend on the deleted Firebase project. The migration target is Supabase only.

### Verified surviving source snapshot

- Supabase archive `hodoori_archive.firestore_documents` contains 190 source documents exported at `2026-12-25 19:39:35 UTC` from Firebase project `hodoori-4f344` / database `ai-studio-hodoori-3dfdcb8c-547e-49de-90f0-56e552739641`.
- Those 190 documents span 16 collections: `academic_submissions` (1), `audit_logs` (36), `college_manager_assignments` (1), `college_manager_requests` (1), `colleges` (20), `device_claims` (3), `head_requests` (1), `profiles` (3), `settings` (1), `specializations` (113), `student_locks` (1), `students` (1), `universities` (1), `university_manager_requests` (1), `university_manager_slots` (1), `user_devices` (5).
- The archive is preserved as raw source evidence. It is not equivalent to a fully normalized, operational application database.
- The source inventory lists 24 live Firestore collection names. Eight were absent from this export: `attendance`, `departments`, `exams`, `head_assignments`, `lectures`, `result_review_cases`, `student_results`, and `test`. Their historical records cannot be reconstructed from this snapshot alone.
- Supabase currently has populated catalog and account/control tables, but key operational tables including attendance, departments, exams, lectures, head_assignments, result_review_cases, and student_results have zero rows in the latest inspected counts. Do not infer that their historical data was migrated.
- The repository root does not contain the earlier `firestore-all.jsonl`, `manifest.json`, or `hodoori-full-export.zip` export artifacts; only the HTML export utility and Firebase configuration/rules files were present in the inspected staging root.

### Supabase-only cutover blockers

- The main `index.html` still imports Firebase App, Auth, Firestore, and Functions SDKs and contains active Firebase auth/database/function call sites. A scan found 4 calls to `createUserWithEmailAndPassword`, 5 to `signInWithEmailAndPassword`, 50 `collection(` references, 116 `doc(` references, 52 `getDoc(`, 22 `getDocs(`, 16 `addDoc(`, 18 `setDoc(`, 40 `updateDoc(`, 14 `writeBatch(`, 2 `runTransaction(`, 1 `onSnapshot(`, and 2 `httpsCallable(` occurrences. These counts are an initial source inventory, not a completed semantic migration.
- `supabase-client.js` currently provides Supabase Auth sign-in/profile helpers and selected catalog/admin operations, but explicitly documents Firebase as the owner of authentication and protected workflows.
- The existing Supabase Firestore compatibility adapter is deliberately not a drop-in SDK replacement; it cannot safely replace Firebase semantics without porting each call site's query, transaction, batch, auth, and authorization contract.
- Auth provisioning and legacy identity claim have a known lifecycle incompatibility documented in `SUPABASE_LEGACY_IDENTITY_CLAIM_AUDIT.md`; redesign and real browser E2E tests are required before enabling Supabase signup.
- Feature blockers already documented include head appointment identity/key compatibility, server-verified QR attendance, exams/results tenant-scoped access and trusted imports, device identity reconciliation, and role/account provisioning.

### Execution constraints

- Work only on `supabase-migration-staging` until all migration and browser tests pass.
- Do not change `main`, publish the production site, or claim the deployed GitHub Pages site is already Supabase-only.
- Preserve the 190-document archive unchanged. Do not fabricate missing historical rows or create replacement accounts for legacy roles.
- Do not remove Firebase imports/config from the main application until every dependent workflow has a tested Supabase replacement. The deleted Firebase project means the current Firebase-dependent main page is expected to fail in those paths; do not conceal this by adding fake Firebase configuration.
- Build a collection-by-collection data reconciliation report, port workflows to Supabase with server-enforced authorization, then run browser E2E and data-integrity tests before deleting obsolete Firebase source/configuration from the staging app.


## First Supabase-only cutover implementation — 2026-12-27

- Applied database migration `allow_pristine_default_profile_legacy_claim` to project `zgxpoifvczmmuyyruimo`.
- The legacy identity claim routine now permits adoption of only the exact pristine default profile created by the Supabase Auth AFTER INSERT trigger: matching verified email, role=student, active, not archived, not primary admin, no prior legacy UID, and no student record attached to that Auth UID.
- The routine does not change or grant the profile role. Legacy role remains pending primary-admin review (`awaiting_admin_review`). Ambiguous email matches and any non-pristine/existing profile remain rejected.
- The SQL migration is committed on `supabase-migration-staging` at `supabase/migrations/20261227_allow_pristine_default_profile_legacy_claim.sql`.
- A transaction-only replacement was executed and rolled back before the live migration. The migration itself has been applied successfully. Full positive-path browser/Auth test remains pending because no disposable Auth account has been created; no account was created for testing.
- This resolves one concrete Supabase Auth cutover blocker. It does not yet convert the main app: `index.html` still contains Firebase Auth/Firestore/Functions imports and call sites. Continue porting by workflow; do not remove Firebase imports until each workflow has a verified Supabase implementation.

- Added browser-client primitives `signUpWithPassword(email,password,fullName)` and `claimLegacyIdentity()` in `supabase-client.js`. Signup accepts only display name as metadata (no role/scope claims); legacy claim calls the guarded RPC and returns review status. These helpers are not wired into the main HTML yet.
- Post-migration read-only verification: the only existing identity mapping remains `linked` (1 total; 0 needing accounts; 0 awaiting review), and the sole existing profile remains the active, non-archived primary admin with its legacy UID. No Auth users, profiles, mappings, or student records were created or changed by this work.
