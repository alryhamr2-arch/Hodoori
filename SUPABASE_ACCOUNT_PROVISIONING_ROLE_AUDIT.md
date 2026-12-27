# Hodoori — Account Provisioning and Role Lifecycle Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: profiles, Auth user provisioning trigger, role-assignment RLS, platform self-signup setting, and staging client account APIs.

## Outcome

**The current account inventory matches the requested clean baseline:** one active primary administrator profile, zero student profiles, and zero other role profiles. No extra college-manager, university-manager, or student accounts were found.

However, the account lifecycle is not ready for general account creation. The Auth trigger automatically creates a `student` profile for every newly inserted `auth.users` row, and it does not consult the platform setting `allow_student_self_signup`. The current setting is true, but turning it off would not stop this trigger from provisioning a student profile for a newly created Auth user.

## Verified findings

### 1. Clean profile baseline
Current `public.profiles` aggregate:
- Total profiles: 1
- Primary administrators: 1
- Student profiles: 0
- Other roles: 0

The existing profile is active and not archived. No user identifiers or email addresses are reproduced here.

### 2. Automatic Auth profile provisioning
An enabled trigger `hodoori_auth_user_profile_created` runs after every insert on `auth.users` and invokes `hodoori_provision_auth_profile()`.

The trigger function:
- inserts a profile for the new Auth UUID;
- sets role to `student`;
- sets `is_primary_admin=false`, `is_active=true`, `is_archived=false`;
- uses user metadata `full_name` only as a display name;
- uses `ON CONFLICT DO NOTHING`, so it does not overwrite an existing profile.

This default-role behavior is safer than allowing a browser-supplied role, because user metadata cannot promote an account to manager/admin. But it currently provisions every Auth user as a student, regardless of the self-signup setting.

### 3. Self-signup setting is not enforced by the trigger
The current `settings.platform.allow_student_self_signup` value is true.
The trusted settings update RPC validates and stores the boolean setting, but the Auth provisioning trigger does not read it. Therefore setting it to false would update the UI/configuration only; it would not block new student profile provisioning.

The staging `supabase-client.js` currently exposes no `signUp` helper. This audit did not attempt to create an Auth user.

### 4. Role and profile boundaries
- `profiles` RLS allows a user to read only their own profile; primary admin has full profile management access.
- `college_manager_assignments`, `college_manager_requests`, and `university_manager_requests` are RLS-enabled and expose direct full access only to the verified primary admin.
- No client-side helper exists in the staging module to create, approve, revoke, or archive manager accounts/assignments.
- The trusted admin RPCs currently present cover students, colleges, and specializations; no equivalent complete manager-account lifecycle API was found in the staging client exports.
- `legacy_identity_mappings` is RLS-enabled; do not treat an unverified legacy UID or user metadata as proof of account ownership.

### 5. Staging admin workspace note
The staging admin test page currently hardcodes a university record ID when creating/updating a college. This is brittle and should be replaced with a loaded, validated university selection (or a server-side default lookup) before the page is used as a reusable admin interface. No data was changed during this audit.

## Required implementation sequence

1. Decide and document whether self-signup should be allowed, and ensure the Auth signup control and database provisioning behavior enforce the same setting.
2. Design trusted provisioning paths for manually invited users separately from public self-signup. Never infer manager/admin role from `user_metadata`.
3. Add audited, primary-admin-only RPCs for manager request review, assignment creation, account activation/deactivation, and role revocation, with explicit university/college scope checks.
4. Link legacy Firebase identities only through a verified claim process that proves control of the destination Auth account.
5. Replace the hardcoded university ID in the staging admin UI.
6. Test signup-disabled, signup-enabled, duplicate Auth/profile, forged metadata role, manager cross-college access, manager revocation, archived profile, and unlinked legacy identity cases using synthetic fixtures and rollback.
7. Verify with separate browser sessions for primary admin, college manager, university manager, and student before cutover.

## Explicitly not done

- No Auth users or profiles were created, deleted, or modified.
- No role or assignment rows were created or changed.
- No platform setting or trigger was changed.
- No database migration was applied.
- No Firebase or production deployment was changed.
- No real-browser end-to-end test was performed.
