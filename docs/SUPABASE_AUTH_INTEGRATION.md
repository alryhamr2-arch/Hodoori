# Supabase Auth integration notes

This module is a migration building block, not yet wired into the live page.

## Files
- `src/lib/supabase-client.js`: singleton Supabase client and Auth helpers.
- Uses the project's publishable key only. It does not contain a service-role key.

## Important schema finding
The current database has a `profiles.id -> auth.users.id` foreign key but no Auth-user insert trigger was found that provisions a profile automatically. Therefore, do not wire public sign-up to the existing page yet: a successful Supabase Auth signup may leave the account without a `profiles` row, and the current role/portal resolver will correctly keep it out of privileged portals.

Before switching signup:
1. Add a trusted signup/profile-provisioning workflow. It must create only a `student` or unprivileged applicant profile; never accept a role from browser metadata.
2. Preserve the existing protected primary-admin profile and its dedicated claims synchronization.
3. Keep manager/head requests as requests. A request does not itself grant a manager/head role.
4. Ensure email confirmation is enabled and verify the confirmed state from the Auth user/JWT.
5. Test signup, duplicate email, confirmation link, expired link, resend, password reset, session restore, logout and profile absence.

## Integration contract
- Replace Firebase `signInWithEmailAndPassword` with `signInWithEmail`.
- Replace Firebase `createUserWithEmailAndPassword` with `registerWithEmail` only after profile provisioning exists.
- Replace Firebase auth-state listener with `onAuthStateChange`.
- Resolve routing only from `resolveMyPortal()`, not saved intent or user-editable metadata.
- Replace each Firestore data operation separately with an RLS-protected Supabase query or a validated RPC/Edge Function. Do not mechanically translate Firestore calls into unrestricted table writes.
