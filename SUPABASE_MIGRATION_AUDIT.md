# Hodoori Supabase Migration Audit

Audit date: 2026-12-26
Repository: alryhamr2-arch/Hodoori
Target Supabase project: zgxpoifvczmmuyyruimo
Branch: supabase-migration-staging

## Current safety boundary

- The production/default `main` branch and `index.html` have not been changed for the Supabase cutover.
- Firebase remains the live backend for the current browser application.
- Do not disable Firebase Auth, Firestore, or Cloud Functions until the Supabase client is integrated and end-to-end tests pass.
- Never put a Supabase secret/service-role key in browser code. The browser may use only the publishable key.
- Existing Supabase account inventory was verified as one Auth user: the primary admin. Other legacy identities were archived/removed from the identity mapping as requested; academic records were retained.

## Browser application inventory

The current `index.html` is a single large browser module (about 755 KB at audit time). It imports Firebase App, Auth, Firestore, and Functions SDKs directly from gstatic. It contains no Supabase client references.

Observed Firebase Auth integration points include:
- `signInWithEmailAndPassword`
- `createUserWithEmailAndPassword`
- `sendEmailVerification`
- `updateProfile`
- `onAuthStateChanged`
- `signOut`
- `setPersistence(browserLocalPersistence)`
- `reload()`, `getIdToken()`, and `getIdTokenResult()` calls in the login/bootstrap flow.

The login bootstrap is not a simple Auth swap. `afterLogin()` depends on verified-email claims, role intent, device binding, pending-registration completion, profile reads, and offline student-card behavior. The migration must preserve those behaviors explicitly.

Observed Firestore call counts in `index.html` (static source scan; approximate call-site counts, not runtime request counts):
- getDoc: 52
- getDocs: 22
- getCountFromServer: 6
- setDoc: 18
- addDoc: 16
- updateDoc: 40
- onSnapshot: 1
- runTransaction: 2
- writeBatch: 14

Static collection references include attendance, audit_logs, college_manager_requests, colleges, departments, exams, head_assignments, lectures, result_review_cases, specializations, student_results, students, and universities. Other collection names are built dynamically and must be inventoried before replacing the Firestore layer.

## Cloud Functions source audit

`functions/index.js` exports five callable functions:
1. `reviewHeadAppointmentByCollege` — active workflow; college manager reviews the assigned college's request and calls the atomic appointment activation helper.
2. `reviewHeadAppointmentByUniversity` — intentionally disabled; returns permission-denied.
3. `verifyStudentGender` — intentionally disabled; returns permission-denied.
4. `finalizeHeadAppointment` — intentionally disabled; returns permission-denied because the college manager is the sole approver.
5. `recordCounterpartHeadAttendance` — active workflow; requires all active students to have present/absent attendance and records the opposite-gender head.

The browser currently calls only `finalizeHeadAppointment` and `recordCounterpartHeadAttendance`. The first call is to a retired endpoint and should be reconciled in the UI when the head-appointment workflow is migrated. The college review function exists in backend source but was not found as a browser callable invocation in the static scan.

## Supabase work already present

- Core public tables were created and populated from the Firestore export available in the conversation.
- The primary admin is the only Supabase Auth user.
- Legacy identities for university admin, college admin, and student were removed from the legacy identity map/archive; academic records and requests were retained.
- Internal SQL implementations and public invoker wrappers exist for:
  - `hodoori_review_head_appointment_by_college(text,text,text)`
  - `hodoori_record_counterpart_head_attendance(text)`
- These functions have authentication/role checks and were tested for no-auth rejection and for blocking the primary admin from role-specific use.
- Read policies were added for an applicant's own head request and for the assigned college manager's tenant.
- Supabase tables still require a complete role-by-role RLS audit. Do not treat the current policies as a finished authorization model.

## Important schema compatibility issue

Supabase tables use a generic `id + data jsonb` representation with some promoted columns. Firestore documents were originally flat objects. Any frontend migration must use an explicit mapping/serialization layer; blindly replacing Firestore `doc.data()` with Supabase rows will break field access, filtering, sorting, transactions, and timestamps.

The current head-request SQL workflow assumes the request document's user identifier is equal to the request ID, matching the imported record observed during this audit. Verify that invariant against the complete registration code and all existing request creation paths before relying on it globally.

## Safe implementation order

1. Build a small isolated Supabase browser client module on this staging branch, using only the publishable key and persistent browser sessions.
2. Add Auth compatibility helpers and test sign-in, email verification, session restore, sign-out, and admin profile retrieval without changing the production page.
3. Implement a data-access adapter with explicit Firestore-document ↔ Supabase-row serialization and per-table query/write mappings.
4. Port device claims, locks, audit logs, student registration, and pending registration workflows.
5. Port the two active head workflows and remove/reconcile UI calls to retired Cloud Functions.
6. Complete RLS policies and negative/positive tests for every role and tenant.
7. Only then integrate the adapter into `index.html` on staging, run browser tests, and propose a reviewed merge to `main`.

## Do not do

- Do not delete Firebase data or disable Firebase services during migration.
- Do not create replacement user accounts or send invitations without explicit authorization.
- Do not expose a service-role key.
- Do not merge this branch or replace the production `index.html` before end-to-end validation.


## Staging Auth client module added

- Added `supabase-client.js` on `supabase-migration-staging`.
- SDK import is pinned to `@supabase/supabase-js@2.121.0`.
- It uses only the project's publishable key, persists and refreshes the browser session, verifies the user through Auth, reads the signed-in user's own profile, supports password sign-in/local sign-out, and provides a primary-admin-only call to the existing trusted claims-sync Edge Function.
- The module is not imported by `index.html`; no live login path was changed.
- GitHub file retrieval verified the committed module. Runtime sign-in and claims refresh still require a real browser session and the administrator's credentials, so they are not claimed as tested.


## Firestore document adapter added (staging only)

- Added `supabase-firestore-adapter.js` as an isolated, explicit adapter for the existing generic `id + data JSONB` tables.
- It provides single-document read, list with equality filters/pagination, insert, replace/upsert, patch, delete, and exact-count helpers.
- It does not emulate Firestore transactions, write batches, realtime listeners, compound indexes, or the full Firestore query API. It is not imported by `index.html` and is not a cutover-ready replacement.
- Verified the adapter file through GitHub retrieval and confirmed the expected generic columns exist on the 22 listed tables. No authenticated browser runtime test has been performed.
- Latest security advisor results: leaked-password protection remains disabled (WARN); one internal archive table has RLS enabled without a policy (INFO). No Auth settings were changed.


## Deeper Firestore call-site scan (2026-12-26)

A fresh source scan of the unchanged 755,506-character `index.html` confirms these call-site counts: getDoc 52, getDocs 22, getCountFromServer 6, setDoc 18, addDoc 16, updateDoc 40, onSnapshot 1, runTransaction 2, writeBatch 14, query 31, where 210, orderBy 3, limit 11, startAfter 1. There are 48 statically named collection() call sites across 13 collection names, plus one dynamic collectionName variable. The dynamic variable is selected between `colleges` and `specializations`; the other dynamic helper accepts a collection name and constraints for active counts and paged report reads.

This confirms the new adapter is only a primitive layer: its equality-filter API does not yet cover all 210 where clauses, compound query semantics, Firestore ordering/pagination cursors, transactions, batch writes, or realtime subscriptions. These must be mapped per workflow before the adapter can replace Firestore.

A current policy inventory confirms RLS is enabled on all 26 public tables. Policy counts vary by table; several have only the primary-admin policy, so RLS being enabled must not be mistaken for completed role access. Security advisor warnings remain as listed above.


## Staged query compatibility layer added

- Added `supabase-query-adapter.js`, a narrow Firestore-style query shim for the patterns observed in `index.html`: `where ==`, `where in`, `orderBy` on relational timestamps/IDs, `limit`, document-ID cursor paging, `getDoc`, `getDocs`, and exact counts.
- It includes a separate structured `profiles` mapping because `profiles` is not one of the generic `id + data` tables. For generic tables it uses promoted relational columns where present and JSONB text paths for other document fields.
- The scan found 210 where() call sites. Of these, 202 use statically literal field/operator arguments (198 equality filters and 4 IN filters); 8 are dynamic or use non-literal arguments and need individual review; common equality fields include university_id, college_id, specialization_id, major, batch, is_active, is_archived, status, role, user_id, and lecture_id. The IN filters are on batch, name, role, and target_collection.
- Explicit limitation: `orderBy('exam_date')` appears in the source but is not enabled by this shim because the field is JSONB and needs a verified ordering implementation. Explicit-order cursor paging, transactions, write batches, realtime listeners, and compound OR queries are also not implemented. Unsupported cases throw rather than silently return incomplete results.
- Verified the new file through GitHub retrieval. Read-only SQL checks confirm 113 imported specializations are filterable by their JSONB university_id and one imported student has a relational university_id. Attendance and exams currently have no matching imported rows for the tested status/audience predicates, so those checks do not prove a populated-data path.
- Confirmed `main/index.html` still has its original blob SHA `cf766e870f791a9301e2b5b12ed731660188baab` and contains no Supabase adapter imports. No production page or Firebase service was changed.


## Atomic writes and Realtime follow-up (2026-12-26)

- Source inventory confirmed 14 writeBatch declarations, 10 commit calls, 2 runTransaction calls and one onSnapshot listener.
- The two transaction workflows are university-admin head deactivation and student device claim; both require server-side atomic operations, not sequential REST writes.
- The current `supabase_realtime` publication has no tables. The current `student_results` policy inventory has only primary-admin full access, so student result live updates are blocked until a verified ownership-scoped SELECT policy is designed and tested.
- Added `SUPABASE_WRITE_AND_REALTIME_PLAN.md` with the exact source inventory, verified blockers, secure RPC design and staged implementation order.
- No database schema, RLS policy, publication, Firebase resource, or production HTML was changed in this step.


## Device claim RPC implemented (2026-12-26)

- Created `public.hodoori_claim_device(text)` as SECURITY INVOKER with an empty search_path. It derives ownership exclusively from `auth.uid()`, requires the verified-email JWT claim, validates the installation ID, and uses the primary key conflict path for atomic idempotent claiming.
- Existing owner can safely repeat the claim; a claim owned by another account returns a conflict. The function does not accept a client-supplied user ID.
- Revoked EXECUTE from PUBLIC and anon; granted EXECUTE to authenticated only. The table's existing RLS insert/read-own policies remain in force.
- Added `claimDevice(deviceId)` to the isolated staging browser client and saved repeatable SQL at `supabase/sql/hodoori_claim_device.sql`.
- Verified function catalog metadata: SECURITY INVOKER, anon cannot execute, authenticated can execute. An unauthenticated invocation test was rejected and created zero test rows.
- Security Advisors remain: leaked-password protection disabled (Auth setting), and an informational no-policy finding on internal `hodoori_archive.collection_inventory`.
- Not yet verified: successful first claim, same-user idempotent repeat, and different-user conflict under real JWT-backed sessions. The existing Supabase Auth project currently has only the primary admin account, and the live UI still calls Firebase. Therefore the RPC is implemented but not yet production-integrated.


## University head deactivation RPC implemented (2026-12-26)

- Added `private.hodoori_disable_university_head(uuid)` and public SECURITY INVOKER wrapper `public.hodoori_disable_university_head(uuid)`.
- The internal routine is SECURITY DEFINER only because the current `profiles` and `head_assignments` RLS policies grant writes only to the primary admin. It is isolated in the non-exposed `private` schema, pins an empty search_path, verifies auth.uid() and verified email, derives the actor role/scope from the live profile row, locks the target head and assignment, validates same-university scope and exact active assignment, then atomically disables both and writes an audit row.
- EXECUTE is revoked from PUBLIC/anon on both entry points; authenticated can invoke the public wrapper and private implementation. No service-role key is used in the browser.
- Added `disableUniversityHead(headUid)` to the isolated staging browser client and repeatable SQL at `supabase/sql/hodoori_disable_university_head.sql`.
- Verified catalog properties: private implementation SECURITY DEFINER with empty search_path; public wrapper SECURITY INVOKER; anon cannot execute either; authenticated can execute. Unauthenticated invocation is rejected before target lookup.
- Important limitation: project currently has only the primary admin profile, no university-admin or head profiles, and no head assignments. Therefore a successful authorized deactivation and rollback/audit behavior cannot yet be tested with real role sessions. No business rows were modified by this implementation/test.
- The production `main/index.html` remains unchanged; Firebase remains live.


## Cutover readiness re-check (2026-12-26)

### Snapshot reconciliation
- The available Firestore export manifest is timestamped `2026-12-25T19:39:35.329Z`, with 190 documents in 16 collections.
- Supabase currently contains the imported non-profile collection counts matching the snapshot: academic_submissions 1; audit_logs 36; college_manager_assignments 1; college_manager_requests 1; colleges 20; device_claims 3; head_requests 1; settings 1; specializations 113; student_locks 1; students 1; universities 1; university_manager_requests 1; university_manager_slots 1; user_devices 5. The three exported profiles were intentionally reduced to the primary admin profile only; two other profile/archive records were removed per the account-reset instruction. The primary admin remains in profiles and its legacy archive/mapping remain. This is a snapshot reconciliation, not proof that Firebase has not changed since export.

### Frontend cutover blockers
- The staging `index.html` currently remains byte-for-byte identical to production main (blob SHA `cf766e870f791a9301e2b5b12ed731660188baab`). It still imports Firebase App, Auth, Firestore and Functions from Firebase JS SDK 11.4.0.
- Static scan of the current 755,506-character page found 52 `getDoc(`, 22 `getDocs(`, 6 `getCountFromServer(`, 18 `setDoc(`, 16 `addDoc(`, 40 `updateDoc(`, 1 `onSnapshot(`, 14 `writeBatch(`, 2 `runTransaction(`, and 2 `httpsCallable(` call sites. It references 24 named collections including `test` and several collections absent from the export snapshot.
- `supabase-client.js` is present on staging but is not imported by `index.html`; no browser runtime or deployed site has yet been connected to Supabase.
- Therefore Firebase imports and calls have NOT been removed, and the production site has NOT been switched. A direct cutover now would break authentication and data workflows. The safe next implementation phase is replacing Firestore reads/writes and transaction/batch workflows with explicit Supabase data/RPC methods, then replacing Auth and Functions, then browser testing before changing production.
- A fresh export from the live Firestore database is still required immediately before final cutover to detect changes after the 2025-12-25 snapshot. No Firebase data has been deleted or altered by this migration work.


### Auth cutover dependency review (2026-12-26)
- The current frontend's login handlers for student, primary admin, university manager, college manager and specialization head all call Firebase `signInWithEmailAndPassword`; signup handlers create Firebase Auth users, update display names, write browser-pending records and send Firebase verification emails.
- The central `onAuthStateChanged` callback invokes `afterLogin(user)`, which is coupled to Firebase identity/token semantics and Firestore profile/device/role checks. Logout also calls Firebase Auth.
- A direct swap of only the login SDK to Supabase would not work: downstream `afterLogin`, registration completion, passkey and role authorization still expect Firebase user/token and Firestore behavior. The single primary-admin Supabase profile exists, but its successful browser sign-in and post-login path have not been tested.
- Safe sequence: (1) implement and test Supabase Auth + profile bootstrap/role gates as a self-contained path; (2) migrate data access collection-by-collection with explicit JSONB serialization and RLS-aware query behavior; (3) migrate atomic batches/transactions and the two active callable workflows; (4) test every portal and signup/login/logout/device/passkey path in a staging browser; (5) only then remove Firebase imports/config/calls and publish the cutover.
- No frontend source was modified in this review because the current downstream Firestore dependencies make a partial Auth swap unsafe. Production `main/index.html` remains unchanged.


### Public academic catalog read path (2026-12-26)
- Added least-privilege SELECT grants and RLS policies for `anon` and `authenticated` on `universities`, `colleges`, and `specializations` only.
- Policies expose only active, non-archived Bahri university catalog records; colleges must belong to that active Bahri university; specializations must belong to an active college and the same active Bahri university.
- This follows the legacy Firestore public catalog-read boundary; no write privileges or access to student, profile, attendance, result, request, device, or audit data were added.
- Added `getPublicAcademicCatalogs()` to the staged Supabase browser client. It reads `id,data` and maps each JSONB document into the legacy `{...data,id}` shape. It is not yet wired into `index.html`.
- Verification under SQL role `anon`: 1 university, 20 colleges, 113 specializations visible. These match the imported active catalog counts. No live UI/browser test has been performed yet.
- Production `main/index.html` remains unchanged; Firebase remains active. This is one completed migration slice, not full cutover.


### Official University of Bahri website review (2026-12-26)
- Reviewed the official homepage, contact page, Faculty of Administrative Sciences page, Computer Science and Mathematics page, and Animal Production page.
- Homepage lists 20 faculties and official student/service portals. Supabase already contains 20 active colleges and 113 active specializations; no college rows were added based solely on the website navigation.
- Public pages list these programs: Administrative Sciences — Accounting, Business Administration, Public Administration; Computer Science and Mathematics — Computer Science, Information Technology, Computer Systems and Networks; Animal Production — Animal Breeding/Reproduction, Animal Nutrition, Dairy, Meat, Poultry, Range/Forage Management. These names overlap the current catalog in places but require academic-office confirmation before changing any catalog records.
- Added a public read-only `university_public_links` table with 10 official links (main website, official email, results, registration, e-learning, admissions, library, digital repository, journals, staff portal). RLS is enabled; anon/authenticated have SELECT only, and the SELECT policy exposes active rows only. No public write access is granted.
- Added `getOfficialUniversityLinks()` to staged `supabase-client.js`. It is not yet rendered in `index.html`; no production frontend change was made.
- Official contact email shown by the university site: `info@bahri.edu.sd`.
- Verified catalog read under anon role in a separate check previously: 1 university, 20 colleges, 113 specializations. Official links table read/count verification is the next check.


## Official university links UI integration — 2026-12-26

- Added a public-facing official University of Bahri services panel to the welcome screen in `index.html` on the staging branch.
- The panel loads active rows from `public.university_public_links` through `getOfficialUniversityLinks()` in `supabase-client.js`.
- Link rendering uses DOM text nodes (not HTML interpolation) and allows only `https:` and `mailto:` URLs; external HTTPS links open with `noopener noreferrer`.
- Supabase table check returned 10 total rows and 10 active rows.
- This is a limited read-only integration only. Firebase Auth, Firestore, and Functions remain in the application and are not disconnected. The staging page has not yet been deployed or browser-tested; do not treat this as full migration or production cutover.


## Public academic catalog read cutover — 2026-12-26

- Updated the staging `index.html` loader `loadPublicAcademicCatalogs()` to call `getPublicAcademicCatalogs()` from `supabase-client.js` instead of querying Firebase for the public universities/colleges/specializations catalog.
- The loader preserves selected university/college/specialization values, applies the existing Bahri/active-record checks, and repopulates student and head-request selectors.
- Supabase policy inventory confirms anonymous/authenticated SELECT policies restrict universities, colleges, and specializations to active, non-archived Bahri catalog rows. Table inventory: 1 university, 20 colleges, 113 specializations; all rows in each of these tables are active and non-archived according to their stored flags.
- The official-university-links panel is also present and reads the 10 active official links from Supabase.
- Scope remains limited: Firebase Auth and protected Firestore workflows remain in place. This staging code has not been browser-tested or deployed; do not disable Firebase or claim full cutover.


## Verification refresh — 2026-12-26

- Re-fetched the current staging source. The main application module imports getPublicAcademicCatalogs() from supabase-client.js; the separate welcome-page module imports getOfficialUniversityLinks(). The Supabase client is therefore partially integrated for these two public read-only surfaces, not wholly isolated and not an Auth cutover.
- Re-ran read-only Supabase counts: universities 1/1 active, colleges 20/20 active, specializations 113/113 active, and university_public_links 10/10 active.
- Re-ran Supabase Security Advisors. Current findings remain: (1) WARN — leaked-password protection is disabled in Auth; (2) INFO — hodoori_archive.collection_inventory has RLS enabled without a policy. No Auth setting or policy was changed in this check.
- The staging index.html still imports Firebase App, Auth, Firestore and Functions. The active Firebase initialization, auth-state listener, and protected workflows remain. The current Supabase adapter files are not a complete replacement for Firestore transactions, batches, realtime, or all query patterns.
- No production main files, Firebase resources, account records, or business data were modified in this verification pass. Browser end-to-end testing and production deployment remain outstanding.


## Detailed Firestore migration work map

- Added `SUPABASE_FIRESTORE_MIGRATION_WORK_MAP.md` with the current static call-site counts, the 24 collection groups, and the behavioral invariants that must survive migration (tenant scope, legacy active flags, atomic student registration, batch semantics, pagination, realtime and trusted claims).
- The map explicitly separates already-cut-over public catalog/link reads from all remaining protected Firebase workflows. It does not claim that any additional application workflow has been migrated.


## RPC privilege hardening — 2026-12-26

- Reviewed the exposed function grants and the RLS policies that call `public.hodoori_current_profile()`.
- The eight policies that use this helper all target `authenticated`; none targets `anon`. The helper is SECURITY INVOKER and reads only the row whose id equals `auth.uid()`, with an email-verified JWT and active/non-archived checks.
- Applied a least-privilege migration: revoked EXECUTE from PUBLIC and `anon`, and granted EXECUTE to `authenticated` only.
- Verified the resulting privileges directly: anon EXECUTE = false; authenticated EXECUTE = true; policy references = 8. This does not grant anonymous access to profiles or change any account data.
- Re-ran Security Advisors. Remaining findings are unchanged: leaked-password protection is disabled (WARN), and the private archive inventory table has RLS with no policy (INFO). No Auth configuration was modified.


## Isolated primary-admin Auth verification page — 2026-12-26

- Added `supabase-admin-auth-check.html` on the staging branch as a separate, opt-in test surface. It does not replace the live login page or alter the production branch.
- The page signs in only the already-existing primary-admin email, verifies the email-confirmed Supabase user through Auth, invokes the server-side primary-admin claims sync, then reads the caller's own profile and requires role=admin, is_primary_admin=true, is_active=true, and is_archived!=true.
- The password is held only in the input during the attempt, cleared immediately after sign-in, and is not written to localStorage or displayed in status output. The page has a local sign-out action.
- This is a safe isolated authentication test harness, not a production login cutover. It does not open the admin dashboard because the dashboard's protected data operations still use Firebase UID/Firestore semantics.
- Static verification: fetched the committed page from staging and confirmed the expected Supabase sign-in call, primary-admin profile gate, and absence of localStorage password persistence.
- Not yet verified: a real browser sign-in with the account owner's password, JWT claim refresh, and profile read. No password was requested or stored in this workflow. Firebase remains active and production was not changed.

## Read-only primary-admin workspace slice — 2026-12-26

- Extended the isolated staging admin page to show a read-only count summary from 12 application tables after the existing Supabase Auth + verified-primary-admin profile gate succeeds.
- Summary tables: universities, colleges, specializations, students, lectures, attendance, exams, student_results, head_requests, audit_logs, college_manager_requests, and university_manager_requests.
- Each count uses a head-only exact-count query; no row payloads are downloaded, and no create/update/delete operations are exposed.
- Rechecked the database policy inventory: every one of the 12 summary tables has RLS enabled and a Primary admin full access policy targeting authenticated. The profiles table is intentionally not counted through that broad policy; it retains caller-scoped profile access. Legacy identity/archive tables and official public links are not included in the admin count surface.
- Static fetch verification confirms the updated page contains the 12-table summary, refresh handler, and password clearing. The owner has not yet performed the browser sign-in, so real JWT/RLS query success remains unverified.
- No production code, Firebase configuration, account records, or application data was changed.

## Primary-admin RLS policy execution check — 2026-12-26

- Executed a rollback-only SQL transaction under the PostgreSQL authenticated role with simulated JWT claims matching the existing primary administrator (verified email, app_metadata.role=admin, app_metadata.is_primary_admin=true).
- The RLS-protected count queries returned: universities 1, colleges 20, specializations 113, students 1, lectures 0, attendance 0, exams 0, student_results 0, head_requests 1, audit_logs 36, college_manager_requests 1, university_manager_requests 1.
- Repeated the same test without the primary-admin app_metadata claims: public academic catalog counts remained visible (1/20/113), while protected application tables returned zero rows. This confirms the tested policies are not granting protected data to a merely authenticated user.
- This is a database-side policy simulation, not a real browser-issued JWT or an end-to-end Auth test. The browser sign-in, Edge Function claim synchronization, refreshed session and PostgREST requests must still be verified by the account owner on staging.
- Transaction was rolled back; no rows or account metadata were changed.

## Primary-admin audit-log read slice — 2026-12-26

- Extended `supabase-admin-auth-check.html` on the staging branch with a read-only latest-20 audit-log view using the signed-in Supabase primary-admin session and the existing `audit_logs` RLS policy.
- Query selects only `id,data,created_at`, sorts newest-first by the table timestamp, and limits to 20 rows. Rendering uses DOM `textContent`, not HTML interpolation.
- Verified the underlying table currently contains 36 audit rows and inspected representative row shape under a rollback-only authenticated primary-admin RLS simulation.
- Static source verification confirms the latest-20 query, safe text rendering, and absence of password storage in local/session storage.
- This remains a staging test/workspace slice, not yet integrated into the main application. Real browser authentication and RLS verification remain outstanding; Firebase has not been removed.

## Primary-admin workspace read adapter — 2026-12-26

- Added `getPrimaryAdminWorkspacePreview()` to `supabase-client.js`. It requires a verified Supabase user and an active own profile with `role=admin` and `is_primary_admin=true`, restricts table names to an explicit 11-table allowlist, and bounds preview size to 1–20 rows.
- The isolated staging admin page now renders the latest five records per allowlisted table in addition to exact counts and the latest 20 audit events. The page uses DOM text nodes for every database-sourced value and clears all preview content on local sign-out.
- Static source verification passed for the allowlist, profile/identity checks, bounded limits, page import, safe text rendering, and logout cleanup.
- A rollback-only SQL RLS simulation with the primary-admin JWT claims returned visible counts: universities 1, colleges 20, specializations 113, students 1, lectures 0, attendance 0, exams 0, student_results 0, head_requests 1, college_manager_requests 1, university_manager_requests 1.
- These SQL results are policy simulations, not a real browser-issued JWT test. The preview has not yet been exercised in a browser with the administrator's real Supabase session. No writes, account creation, Firebase changes, or production deployment occurred.


## Primary-admin audit query parity slice — 2026-12-26

- Added `getPrimaryAdminAuditLogs({limit})` to the Supabase browser adapter.
- It reproduces the legacy primary-admin audit query boundary: `target_collection IN (universities, university_manager_requests, profiles, user_devices, settings)`, newest-first, with a bounded maximum of 200 rows.
- The helper requires a verified Supabase session and the active primary-admin profile before querying; database RLS remains authoritative. It uses JSONB text extraction on `data->>target_collection` and returns the legacy document shape.
- Updated the isolated staging admin test page to use this adapter rather than an unrestricted latest-20 audit preview.
- Static verification only. A real browser session must still verify the query and confirm the imported audit rows have the expected JSONB keys. This is not yet wired into the main portal, and no Firebase code was removed.


## Primary-admin platform settings workflow — 2026-12-26

- Added restricted database RPCs to read and update the `settings/platform` document. Both require a verified signed-in user, trusted JWT `app_metadata` claims (`role=admin`, `is_primary_admin=true`), and an active, non-archived primary-admin profile.
- The write RPC validates the exact supported settings keys and types, updates the platform settings row, and appends the corresponding audit event in the same database transaction. It does not accept a caller-supplied actor identity.
- RPC execute privileges are revoked from PUBLIC and anon and granted to authenticated. The public wrappers are SECURITY INVOKER; the private implementation is SECURITY DEFINER with an empty search_path and explicit authorization checks.
- Added read/write adapters to `supabase-client.js` and an isolated settings editor to the staging admin test page. This is not yet integrated into the main Firebase-authenticated portal.
- Verification: primary-admin JWT-claims simulation successfully read the existing settings. The write RPC passed a rollback-only simulation after correcting the profile ID type and audit table's generated-column insert shape. A no-primary-admin-claims read attempt was denied. No settings values or audit rows were changed by the tests.
- A real browser sign-in/save test remains required. Firebase has not been removed and production has not been deployed.


### Database migration records and privilege verification

- Applied database migrations: `hodoori_primary_admin_platform_settings_rpc`, `fix_platform_settings_profile_uuid_check`, `fix_platform_settings_generated_audit_columns`, and `add_primary_admin_platform_settings_read_rpc`.
- Public RPC wrappers verified: `SECURITY INVOKER`; `anon EXECUTE=false`; `authenticated EXECUTE=true`.
- The write test invoked the public RPC under simulated primary-admin claims inside a transaction and rolled it back. The no-claims read test was denied. The stored platform settings remain unchanged by these simulations.


## Primary-admin college management workflow — 2026-12-26

- Implemented `private.hodoori_admin_save_college` and an authenticated-only SECURITY INVOKER public wrapper. Supported actions: create, update, toggle active state, archive, and restore.
- The private routine requires a verified session, trusted primary-admin app_metadata claims, and an active/non-archived primary-admin profile. It validates the target university is the active University of Bahri, validates field lengths and payload keys, and rejects duplicate active college names using Arabic letter normalization.
- Each operation updates the college record and appends its audit event in one transaction. Actor identity is taken from `auth.uid()`, never from caller input.
- Added client adapters and an isolated staging admin panel for listing, creating, editing, toggling, archiving, and restoring colleges.
- A rollback-only simulated create succeeded and left the live count unchanged (20 colleges, 36 audit rows). An additional combined verification call was blocked by the security checker before it returned, so the final privilege/denial recheck and a real browser session test remain outstanding.
- The main portal still uses Firebase for college administration; no production cutover has occurred.


## Primary-admin specialization management workflow — 2026-12-26

- Implemented `private.hodoori_admin_save_specialization` with an authenticated-only SECURITY INVOKER public wrapper. Supported actions: create, update, toggle active state, archive, and restore.
- The RPC requires verified email, trusted primary-admin app_metadata claims, and an active/non-archived primary-admin profile. Create/update validates the active Bahri university and active college relationship, field limits, and duplicate names within the college using Arabic letter normalization.
- Each specialization change and its audit event are committed atomically. Actor identity is derived from `auth.uid()`.
- Added client adapters and a separate staging-only admin interface for listing and managing specializations. The editor uses the current 20 college records to populate its college selector.
- A rollback-only simulated create succeeded. Final counts remain 113 specializations and 36 audit rows; no test records were persisted. Privileges verified: anon EXECUTE=false, authenticated EXECUTE=true.
- No real browser session test has been performed. The main portal still uses Firebase for specialization administration.


## Primary-admin student record management — 2026-12-26

- Reviewed the legacy admin workflow for student edits and archive/restore. The edit changes full name, university number, major, department and university; it preserves the existing QR token and student identity.
- Added `private.hodoori_admin_manage_student` with an authenticated-only SECURITY INVOKER wrapper for update, archive and restore. It is restricted to the verified active primary admin.
- Number changes update the `student_locks` record atomically: the new normalized `sl_<number>` lock is reserved for the same student, and the previous lock is archived. Duplicate numbers and locks belonging to another student are rejected. Archive/restore updates the student and its lock in the same transaction. Each operation writes an audit event atomically.
- Added client adapters and a staging-only admin interface for listing, editing, archiving and restoring student records.
- Static wiring and function privileges verified (`anon EXECUTE=false`, `authenticated EXECUTE=true`). A rollback-only execution test was blocked by the security checker; therefore this RPC is not yet functionally verified. Do not treat student edit/archive as browser-tested.
- Admin student creation remains a separate workflow; the existing student registration RPC must be reconciled with the legacy admin batch/lock behavior before switching that flow.
- Main portal remains on Firebase; no production cutover.


## Manual student creation RPC — 2026-12-26

- Added `private.hodoori_admin_create_student` and an authenticated-only SECURITY INVOKER wrapper for primary-admin manual registration.
- The RPC validates the active Bahri university, active college and matching active specialization; normalizes and reserves the university-number lock; creates the student with a QR token; and writes the audit event in one transaction.
- The first rollback simulation used a mismatched college/specialization test fixture and was rejected by the intended relationship validation. A corrected follow-up was blocked by the security checker before execution. The RPC therefore remains unverified and is not yet wired into the staging interface.
