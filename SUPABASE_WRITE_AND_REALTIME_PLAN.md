# Hodoori — Atomic Writes and Realtime Migration Plan

Audit date: 2026-12-26
Branch: `supabase-migration-staging`
Status: analysis only; no production cutover and no Firebase changes.

## Source-code inventory verified in index.html

- 14 occurrences of `writeBatch(`.
- 10 occurrences of `batch.commit(`.
- 2 occurrences of `runTransaction(`.
- 1 occurrence of `onSnapshot(`.
- The transaction workflows are:
  1. University administrator deactivates a head: read the current profile and assignment, re-check role/scope/status, then update both records together.
  2. Device claim: create the claim only if absent; if present, reject a different user. This prevents one installation from binding to multiple student accounts.
- Batch workflows include head appointment approval (student/profile/assignment/request), college manager approval/rejection, bulk result import and clearing, result-review resolution, catalog rename propagation, seeding colleges, student registration, student edit/archive and device-lock updates.
- Bulk result operations split work into chunks of 350 or 450 operations. The migration must preserve chunk boundaries and report partial progress accurately; a multi-chunk import is not one global transaction.

## Verified database blockers

- The existing public tables mostly use the generic `id + data JSONB + timestamps` model. Only selected fields have dedicated relational columns.
- `student_results`, `head_assignments`, and `student_locks` currently have only a primary-admin full-access policy in the inspected policy inventory. A student-facing result subscription cannot be enabled safely until an ownership-scoped SELECT policy is designed and tested.
- `device_claims` has user-owned INSERT and SELECT policies, but the inspected schema is generic JSONB. Atomic claim semantics still need a server-side function with a unique/locking strategy; a browser read-then-insert is race-prone.
- `supabase_realtime` publication currently contains no tables. Realtime subscriptions will not work until the specific table is added and the RLS SELECT policy is verified.
- No successful JWT-backed tests have yet been run for the non-admin roles. Do not infer access from SQL executed as the database owner.

## Required implementation design

### A. Device claim (atomic RPC)
- Require a verified authenticated user.
- Accept only the caller's device identifier; derive user identity from `auth.uid()`, never from client-supplied user_id.
- Insert the claim if absent; if it exists for the same user, return an idempotent success; if owned by another user, reject.
- Enforce a unique key on the device identifier and use `INSERT ... ON CONFLICT` with an ownership check or a row lock.
- Keep the function in a non-exposed schema and expose only a narrowly scoped SECURITY INVOKER wrapper where feasible. If SECURITY DEFINER is necessary, pin search_path, verify auth.uid(), revoke PUBLIC execute, and audit it.

### B. Deactivate head (atomic RPC)
- Derive the caller's profile from the verified session.
- Require active university_admin scope matching the target head and assignment.
- Lock/read both records, verify their current state, then update both in one transaction.
- Reject stale, mismatched, archived, or already inactive records.
- Append an audit record in the same transaction.

### C. Batch writes
- Do not emulate Firestore writeBatch with sequential REST calls and call it atomic.
- Translate each business workflow into a dedicated server-side transaction/RPC with an allow-listed operation shape.
- Preserve all current authorization and tenant checks inside the transaction, not only in the browser.
- For large imports, retain chunking and idempotency keys; return committed counts and failed chunk information so UI progress is truthful.

### D. Student result realtime
- First design and test a SELECT policy restricting a student to the result whose `data.student_uid` (or verified canonical ownership field) equals `auth.uid()`; confirm the exact existing data contract before selecting the field.
- Add only `student_results` to `supabase_realtime` after the policy passes tests.
- Subscribe with a filter on the student's own result ID and preserve the current ownership check in the callback.
- Test INSERT, UPDATE, DELETE, sign-out cleanup, account switching and reconnect behavior using a real authenticated student session.

## Explicit non-goals

- Do not change `main/index.html`.
- Do not disable or delete Firebase resources.
- Do not add broad authenticated write policies.
- Do not expose a service-role key to the browser.
- Do not claim realtime, batch atomicity, or role access works until session-based integration tests pass.

## Next implementation order

1. Inspect the exact source payload shapes and target row IDs for the two transactions.
2. Design and test the device-claim RPC.
3. Design and test the head-deactivation RPC.
4. Implement workflow-specific RPCs for high-risk batches.
5. Repair student result ownership policy, then enable Realtime for that table.
6. Build a browser test matrix for student, head, college manager, university manager and primary admin.
