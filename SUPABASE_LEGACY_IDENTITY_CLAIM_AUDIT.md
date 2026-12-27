# Hodoori — Legacy Identity Claim Workflow Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: `hodoori_claim_legacy_identity()`, Auth profile provisioning trigger, mapping RLS, and a rollback-only behavior test.

## Finding: legacy claim is blocked by automatic profile creation

The public RPC `hodoori_claim_legacy_identity()` delegates to `private.hodoori_claim_legacy_identity()`.

The private function:
1. Requires an authenticated user with verified email.
2. Finds exactly one mapping with the same normalized email, `status='needs_account'`, and no `auth_user_id`.
3. Locks the mapping row.
4. Rejects the claim if any `public.profiles` row already exists for the current Auth UUID.
5. Otherwise links `auth_user_id` and changes status to `awaiting_admin_review`; it does not itself grant the legacy role.

The enabled Auth `AFTER INSERT` trigger calls `hodoori_provision_auth_profile()` for every new Auth user. That trigger inserts a default active, non-primary `student` profile for the new Auth UUID.

Therefore, under the current normal signup path, the trigger creates exactly the profile that the claim function then rejects. The claim workflow is structurally incompatible with automatic profile provisioning for newly registered legacy users.

## Rollback-only behavior test

A transaction inserted a synthetic `needs_account` mapping, set a verified-email JWT context to the UUID of an existing profile, and called the private claim function. The expected `23505` rejection occurred. The transaction was rolled back, so the synthetic mapping was not retained.

This verifies the existing-profile rejection branch without changing live mappings or Auth users.

## Other controls verified

- Mapping and legacy Firebase profile tables both have RLS enabled.
- Their only policies allow verified primary-admin access.
- The private claim function is SECURITY DEFINER; the public wrapper is SECURITY INVOKER.
- The claim function requires verified email and unique email-to-legacy mapping, and moves the mapping only to `awaiting_admin_review`. This is preferable to automatically granting a manager role based on legacy metadata.

## Required design before implementation

Choose and test one explicit provisioning contract:

**Preferred option:** make Auth provisioning aware of account intent using trusted server-side app metadata and platform policy:
- public student self-signup: create a student profile only when the platform setting allows it;
- legacy-account claim: do not create the default profile before the verified claim RPC has linked the mapping, or allow the claim RPC to safely adopt only a known pristine default student profile;
- admin-created manager accounts: provision through a separate trusted admin-only path, never from user-editable metadata.

The implementation must not trust `raw_user_meta_data` for role or account type. It must preserve the primary-admin-only review step and reject ambiguous email matches. The exact behavior for invited users and users with existing student profiles must be specified before changing the trigger or claim function.

## Explicitly not done

- No Auth users, profiles, mappings, or roles were changed.
- No trigger, function, RLS policy, or database migration was changed.
- The test transaction was rolled back.
- No Firebase or production deployment was changed.
