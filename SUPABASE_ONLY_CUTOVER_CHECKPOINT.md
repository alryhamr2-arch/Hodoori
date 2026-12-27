# Supabase-only cutover — execution checkpoint (2026-12-27)

## Scope and safety
- Work is confined to `supabase-migration-staging`.
- The deleted Firebase project is unavailable. No Firebase endpoint was queried.
- No changes were made to `main`, GitHub Pages, production data, or the existing 190-document Firestore archive.
- No accounts, rows, or test fixtures were created. No destructive SQL was run.

## Live Supabase verification
Project: `zgxpoifvczmmuyyruimo` (ACTIVE_HEALTHY, PostgreSQL 17).

| Table | Current rows |
|---|---:|
| profiles | 1 |
| universities | 1 |
| colleges | 20 |
| specializations | 113 |
| students | 1 |
| departments | 0 |
| lectures | 0 |
| attendance | 0 |
| exams | 0 |
| student_results | 0 |
| head_assignments | 0 |
| head_requests | 1 |
| audit_logs | 36 |
| legacy_identity_mappings | 1 |

Auth currently contains 1 user. These counts verify current Supabase contents only; they do not prove historical completeness.

The project migration ledger contains 16 applied migrations, through `allow_pristine_default_profile_legacy_claim` (2026-12-27).

## Main application audit
The staging `index.html` is approximately 758 KB and still imports Firebase App, Auth, Firestore, and Functions SDKs. It still initializes Firebase from `firebase-applet-config.json`, registers Firebase Auth state listeners, and uses Firebase Auth for login and signup. Protected feature workflows also call Firestore APIs and Firebase callable functions.

The existing `supabase-client.js` is an isolated browser client. It uses the Supabase publishable key and currently provides verified-user/profile helpers, signup and legacy-claim primitives, public academic catalog access, and selected primary-admin operations. Its own module header explicitly says Firebase still owns Auth and protected workflows.

## Live security and performance advisor audit
- RLS is enabled on the inspected public tables.
- Two tables in the `hodoori_archive` schema (`collection_inventory` and `firestore_documents`) have RLS enabled but no policies. Keep this archive inaccessible to browser roles unless a deliberately scoped access model is implemented.
- Supabase Auth leaked-password protection is disabled (WARN); enable it in Auth password/security settings before opening public signup.
- Performance advisors report 11 RLS policies with auth-function initplan opportunities, 17 multiple-permissive-policy findings, one unindexed foreign key on `legacy_identity_mappings`, and four currently unused indexes. These are optimization findings, not evidence that the authorization model is safe to change automatically.
- The one existing profile is active and marked as the primary admin; one Auth user exists. No user/profile data was changed.

## Cutover decision
**Do not remove Firebase imports/configuration or switch the live portal to Supabase yet.** Doing so now would break login and protected workflows. A broad Firestore compatibility shim is not an acceptable substitute for porting each feature's query, batch, transaction, realtime, and authorization semantics.

## Remaining implementation gates
1. Replace all portal login/logout/session and signup flows with Supabase Auth; preserve email verification and the trusted legacy-identity claim / admin-review sequence.
2. Port profile, student, device-binding, and account-lock workflows to Supabase with server-enforced authorization.
3. Port head, college-admin, university-admin, and primary-admin workflows, including their requests and approvals.
4. Port lectures, QR attendance, exams, results, review cases, and reporting; resolve tenant-scope and server-verification gaps before enabling writes.
5. Reconcile every legacy collection against the 190 archived documents; explicitly record collections absent from the export rather than inventing historical rows.
6. Run real-browser end-to-end tests with disposable accounts and controlled test data; verify RLS, negative authorization cases, device binding, and data integrity.
7. Only after all gates pass, remove obsolete Firebase source/configuration from staging, verify zero Firebase references, and then request a separate production release approval.

## Verification performed for this checkpoint
- Supabase project status and schema/table inventory read successfully.
- Live table counts and Auth user count queried read-only.
- Migration ledger read successfully.
- RLS policies, public functions, and security/performance advisors inspected.
- Staging source and Supabase browser client inspected at the Firebase initialization, login, signup, student completion, and email verification paths.
- No application code, Auth configuration, database rows, or production state changed in this checkpoint.
