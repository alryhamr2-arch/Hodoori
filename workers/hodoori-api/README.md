# Hodoori API — Cloudflare Workers migration scaffold

This directory is an isolated, non-production scaffold. It does not change Firebase, Firestore rules, the published GitHub Pages app, or the existing `huduri` Worker.

## Current status

- Firebase ID token verification: implemented using Google's published Secure Token JWK set; checks RS256 signature, issuer, audience, expiry, issue time, subject, and verified email.
- CORS: restricted to the published GitHub Pages origin configured in `wrangler.toml`.
- `GET /health`: reports scaffold status.
- `GET /v1/session`: validates a Firebase ID token and returns the authenticated UID only.
- The four privileged actions deliberately remain disabled (501 after valid authentication) until their Firestore transactions, profile/role checks, tenant/gender scope checks, idempotency, and audit writes are ported and tested.

## Required actions still to port

1. `POST /v1/head-appointments/review` — university manager first-stage review.
2. `POST /v1/head-appointments/finalize` — primary administrator final approval.
3. `POST /v1/students/verify-gender` — primary administrator verification only.
4. `POST /v1/attendance/counterpart` — opposite-gender head attendance after all active students are marked present/absent.

## Security and deployment gates

- Do not place service-account JSON, private keys, OAuth tokens, or other secrets in this repository or the browser.
- Do not grant broad project Owner/Editor permissions to a service account. Any eventual server credential must be restricted to the target Firestore database and stored as a Cloudflare secret.
- Do not loosen Firestore rules to make the Worker work.
- Port all handlers using bounded Firestore transactions and live profile reads. Fail closed if the attendance completeness query cannot prove that every active student has a status.
- Add emulator/contract tests for each success and denial case before enabling any action.
- Do not deploy or switch the frontend until the handlers and browser E2E tests pass.

## Local checks

From this directory:

```sh
npm test
npm run check
```

The current tests validate scaffold fail-closed behavior and Firestore credential input validation; they are not evidence that the privileged workflows have been migrated.


## Production migration branch

Work is isolated on `migration/cloudflare-workers-production`. The published `main` branch and the existing `huduri` Worker are intentionally unchanged.

### Blocking dependency — Firestore server credential

The Worker cannot safely perform the four privileged operations with a Firebase ID token alone. A verified ID token identifies the caller; it does not grant server-side Firestore privileges. The production implementation must use a dedicated Google service identity, with only the minimum Firestore data access needed, and store its credential as a Cloudflare Worker secret. Never commit a service-account key or place it in browser code.

No service-account credential is currently available through the connected GitHub/Cloudflare access. Do not deploy a placeholder credential or weaken Firestore rules to bypass this requirement.

### Required implementation gates

- Implement Firestore server access and transaction semantics for all four routes.
- Re-check caller role and active profile from Firestore on every request; never trust role, university, college, specialization, or gender values sent by the browser.
- Preserve the original callable-function invariants, including the two-stage head appointment approval, reviewed academic submission and gender verification, active university/college/specialization checks, one active head per gender/specialization, and complete student attendance before counterpart-head attendance.
- Add positive and negative contract tests for every route, including cross-university and cross-specialization denial, replay/duplicate requests, inactive/archived records, and incomplete attendance.
- Configure the service credential as a Cloudflare secret only after the identity and its minimum IAM permissions are reviewed.
- Deploy to a separate Worker name first, validate health and authenticated test flows, then update the frontend API URL. Do not overwrite `huduri` or change the production frontend until the full test suite passes.

### Current honest status

This branch is a preparation area, not a production API. The four privileged endpoints remain disabled (fail closed). The remaining external prerequisite is creation/authorization of a dedicated Firestore service identity and secure delivery of its credential to Cloudflare; the implementation and end-to-end tests are also still required.


## Regression-test coverage added

The Worker test suite now also checks:
- explicit non-production health status;
- allowed and rejected browser origins;
- CORS preflight behavior without credential sharing;
- missing bearer-token rejection for each of the four privileged routes;
- missing-token rejection for session lookup; and
- 404 behavior for unknown API paths.

These are fail-closed boundary tests only. They do not prove successful Firebase token verification against live keys, Firestore reads/writes, role/tenant authorization, transaction behavior, or browser integration. The expanded suite and Firestore credential-parsing regressions passed GitHub Actions on commit `27554fc7742a9567483b489bc9ff40851582bff9` (16 tests total). This remains scaffold-level verification only, not live Firestore or end-to-end verification.

## Live environment re-check

The existing Cloudflare Worker named `huduri` still serves only the placeholder `Hello world` response. Its current settings show no bindings and the Worker secrets list is empty. Therefore it is not connected to Firestore and was not modified during this work.


## Firestore transport groundwork

A server-only Firestore REST transport now exists in `src/firestore.js`. It exchanges a service-account assertion for a short-lived Google OAuth access token and scopes requests to the configured project and named database. It expects one Cloudflare secret named `FIREBASE_SERVICE_ACCOUNT_JSON` containing the service-account JSON. The secret value must never be committed, printed, or sent in chat.

This transport is infrastructure only: it does not yet enable any of the four privileged API routes. Before deployment, each route still needs explicit live profile/role/tenant validation, transaction-safe writes, audit records, and positive/negative tests. The attendance completeness check also needs a consistency strategy so student attendance cannot change between the check and counterpart-head write.
