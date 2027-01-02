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

The current tests validate the scaffold's fail-closed behavior; they are not evidence that the privileged workflows have been migrated.
