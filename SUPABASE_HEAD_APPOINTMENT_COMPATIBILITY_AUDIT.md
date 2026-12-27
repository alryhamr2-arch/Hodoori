# Hodoori — Head Appointment Workflow Compatibility Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: read-only audit of the Supabase head-appointment RPCs, RLS policies, current staging client exports, and the legacy Firestore workflow.

## Outcome

**Do not connect or cut over head-appointment approval yet.** The current Supabase RPC has two data-contract incompatibilities with the legacy workflow, and the university-head deactivation RPC uses a different assignment key from the approval/counterpart-attendance paths.

No database writes were performed by this audit. No Firebase data, Supabase rows, Auth users, production branch, or deployed site were changed.

## Verified findings

### 1. Assignment key is inconsistent

The legacy Firestore approval path in `index.html` uses one active assignment per specialization and gender, independent of batch:

`[university_id, specialization_id, gender].join('__')`

The current Supabase college-approval function instead creates/locks:

`university_id__specialization_id__batch__gender`

The Supabase counterpart-head attendance function also looks up the batch-specific key, while `private.hodoori_disable_university_head` currently constructs the non-batch key:

`university_id__specialization_id__gender`

This means the three Supabase workflows do not agree on the same assignment row. It also differs from the legacy uniqueness rule, which explicitly prevents two active heads of the same gender in one specialization even across batches.

**Required resolution:** choose and document one canonical assignment key before writing UI adapters or migrating assignments. To preserve current Firestore behavior, the likely canonical key is specialization-wide (university + specialization + gender), with batch retained as assignment metadata and separately validated where attendance requires it. Then align approval, deactivation, counterpart attendance, uniqueness constraints, and existing migrated rows.

### 2. Legacy Firebase UID is treated as a Supabase Auth UUID

The current approval RPC casts `head_requests.data.user_id` to UUID and uses it to query `auth.users` and `profiles`. The inspected migrated request record uses a legacy Firebase-style UID as its document/user ID. Supabase has a separate `legacy_identity_mappings` table specifically to map legacy Firebase UIDs to Supabase Auth UUIDs.

**Required resolution:** resolve the request's legacy UID through the approved identity mapping, require a linked mapping with a non-null `auth_user_id`, and use that UUID for Auth/profile operations. Preserve the original Firestore UID as the request/student business identifier where applicable. Never cast an untrusted legacy UID directly to UUID or auto-create/promote an Auth user.

### 3. Missing staging client adapter

The staging `supabase-client.js` exports `disableUniversityHead`, but does not export a head-request review adapter for `hodoori_review_head_appointment_by_college`. The staging UI therefore has no Supabase-backed approval/rejection path in this client module yet. The main portal remains Firebase-backed.

### 4. RLS / RPC boundary observed

- `head_requests` has authenticated SELECT policies for the applicant's own request, assigned college managers, and the primary administrator.
- `head_assignments`, `college_manager_assignments`, and `college_manager_requests` currently expose full table access only through the primary-admin policy; manager approval is expected to happen through trusted RPCs, not direct browser writes.
- The review RPC is implemented as a public invoker wrapper calling a private postgres-owned SECURITY DEFINER function. The private function explicitly requires a verified authenticated actor, active college-admin profile, active college assignment, matching university/college, and a pending request.
- The disable-head RPC separately validates an active university administrator and checks the target head belongs to that university. Its assignment-key construction is nevertheless inconsistent as described above.

These are source/database inspection findings, not real-browser authorization proof.

## Safe next implementation sequence

1. Inspect `legacy_identity_mappings` status and determine the expected request-to-Auth mapping contract without exposing identity data.
2. Design a reviewed SQL correction for UID resolution and the canonical assignment key.
3. Test approve/reject, duplicate active slot, wrong-college actor, unlinked legacy UID, archived/inactive student, and deactivation in rolled-back transactions with synthetic fixtures.
4. Re-test direct table writes remain denied to non-primary managers.
5. Only then add the staging client adapter and approval UI.
6. Require a real browser session before declaring the workflow complete.

## Explicitly not done

- No migration or trigger was applied to the live database.
- No head request was approved/rejected and no assignment/profile was changed.
- No Supabase Auth user was created or linked.
- No Firebase resource or production deployment was changed.
- No real-browser end-to-end test was performed.


## Additional live-data checks — 2026-12-27

- The current `head_assignments` table contains zero rows, so there is no migrated assignment row to use as a parity fixture.
- The current `head_requests` table contains one request; a join by its legacy `data.user_id` matched zero rows in `legacy_identity_mappings` and zero linked Auth identities. The approval RPC therefore cannot safely approve the currently migrated request as written.
- The identity mapping table currently has one linked mapping overall, but it does not match the current head request. No attempt was made to create or alter a mapping.
- These aggregate checks reinforce the hold: identity linkage must be completed through the intended verified account-claim process before head approval can be tested. No user identifiers or email addresses are included in this report.
