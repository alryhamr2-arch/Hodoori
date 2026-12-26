# Supabase Auth integration notes

This module is a migration building block and is not yet wired into the live page. Portal resolution now fetches the authenticated user once, then reads that user's own profile. The profile-provisioning trigger described below has been applied to the Supabase production database and verified.

## Files
- `src/lib/supabase-client.js`: singleton Supabase client, Auth helpers, portal resolution, and public Bahri catalog reads (`listBahriColleges`, `listCollegeSpecializations`).
- Uses the project's publishable key only. It does not contain a service-role key.
- Pins `@supabase/supabase-js@2.121.0` (current verified release on 2026-12-26); keep the version pinned rather than loading an unversioned CDN build.

## Important schema finding
The database has a `profiles.id -> auth.users.id` foreign key. The `hodoori_auth_user_profile_created` trigger is now installed and verified: each new Auth user receives only a `student` profile, and browser-supplied role metadata is ignored. The trigger function has an empty search_path and EXECUTE is revoked from PUBLIC, anon, and authenticated. Existing account counts were unchanged by installation. This enables profile provisioning, but it does not mean the live page has been switched to Supabase. An `anon` role smoke test also confirmed that RLS returns the current active catalog (20 colleges, 113 specializations, 1 university) while denying access to `profiles`.

Before switching signup on the live page:
1. Preserve the existing protected primary-admin profile and its dedicated claims synchronization.
2. Keep manager/head requests as requests. A request does not itself grant a manager/head role.
3. Ensure email confirmation is enabled and verify the confirmed state from the Auth user/JWT. Because this client uses PKCE, configure the exact GitHub Pages callback URL (including `/Hodoori/`) in Supabase Auth Redirect URLs and verify the confirmation email template/redirect exchange before switching signup.
4. Test signup, duplicate email, confirmation link, expired link, resend, password reset, session restore, logout and profile absence.

## Integration contract
- Replace Firebase `signInWithEmailAndPassword` with `signInWithEmail`.
- Replace Firebase `createUserWithEmailAndPassword` with `registerWithEmail` only after profile provisioning exists.
- Replace Firebase auth-state listener with `onAuthStateChange`.
- Resolve routing only from `resolveMyPortal()`, not saved intent or user-editable metadata.
- Replace each Firestore data operation separately with an RLS-protected Supabase query or a validated RPC/Edge Function. Do not mechanically translate Firestore calls into unrestricted table writes.
