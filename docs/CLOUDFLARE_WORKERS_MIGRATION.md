# Hodoori backend migration: Firebase Spark + Cloudflare Workers

## Status

This branch is a migration workspace only. It does not change the production site, Firebase data, Firestore rules, or the existing Cloud Functions deployment workflow.

## Current backend contract

The current Firebase Functions backend exposes four privileged operations:

- `reviewHeadAppointmentByUniversity`
- `finalizeHeadAppointment`
- `verifyStudentGender`
- `recordCounterpartHeadAttendance`

These operations must remain server-side. They must not be replaced by browser-side writes or weaker Firestore rules.

## Target architecture

- GitHub Pages continues to host the static web app.
- Firebase Authentication remains the identity provider.
- Firestore remains the database on the Spark plan.
- A Cloudflare Worker provides the four authenticated HTTPS endpoints.
- The Worker verifies Firebase ID tokens, loads role/profile data, enforces tenant and gender boundaries, and performs privileged Firestore transactions using a server-side service identity.
- No service-account private key, API credential, or privileged token may be placed in the repository or browser bundle.

## Required security properties

1. Verify Firebase ID token signature, issuer, audience, expiry, subject, and `email_verified` before processing a request.
2. Read the caller's current profile from Firestore on every privileged request; never trust role, university, specialization, or gender supplied by the browser.
3. Enforce the two-stage appointment process: university manager recommendation, then central admin final approval.
4. Permit gender verification only to the protected central administrator after checking the reviewed academic submission.
5. For counterpart attendance, verify the caller's active head assignment, the opposite-gender active assignment, same university/specialization/college scope, and completion of every eligible student's present/absent record.
6. Make attendance writes idempotent and prevent self-registration.
7. Use Firestore transactions or equivalent conditional writes for state changes; reject stale or duplicate requests.
8. Keep a minimal audit trail for privileged changes without exposing sensitive credentials.
9. Apply request-size limits, method checks, CORS allow-listing, and bounded query sizes.
10. Keep all existing Firestore rules restrictive. The Worker must not require opening privileged collections to clients.

## Deployment secrets (Cloudflare dashboard only)

Expected secret/configuration names will be finalized with the implementation:

- `FIREBASE_SERVICE_ACCOUNT_JSON` (secret; never commit)
- `FIREBASE_PROJECT_ID` = `hodoori-4f344`
- `FIRESTORE_DATABASE_ID` = `ai-studio-hodoori-3dfdcb8c-547e-49de-90f0-56e552739641`
- `ALLOWED_ORIGINS` = the exact published Hodoori origin

The service identity should receive only the minimum Firestore data access required. Do not grant project Owner or broad editor permissions.

## Migration sequence

1. Implement the Worker endpoints and token verification.
2. Add unit tests for authorization, tenant isolation, gender checks, duplicate prevention, and attendance completeness.
3. Add emulator/contract tests against the existing Firestore schema.
4. Add frontend adapter support while retaining the existing UI.
5. Deploy the Worker to a non-production URL and run end-to-end tests.
6. Switch the frontend to the Worker only after all tests pass.
7. Keep a rollback path to the current deployment; do not remove old functions or change production rules until cutover is verified.

## Important free-tier note

Cloudflare's Workers Free plan has quotas and execution limits. The attendance completeness check must be bounded and designed for the actual size of a specialization. If a query exceeds safe limits, the endpoint must fail closed and report that the check could not be completed; it must never assume attendance is complete.

Cloudflare Workers does not make Firebase Cloud Functions deployable on Spark. It is a separate backend and requires a securely provisioned server identity. The migration is not complete until deployment and real end-to-end tests succeed.
