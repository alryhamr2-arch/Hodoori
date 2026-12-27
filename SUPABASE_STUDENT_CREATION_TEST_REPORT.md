# Hodoori — Student Creation RPC Verification

Date: 2026-12-27
Repository: alryhamr2-arch/Hodoori
Branch: supabase-migration-staging
Target: Supabase project zgxpoifvczmmuyyruimo

## Scope

Verified the existing primary-administrator student-creation RPC without creating a persistent student, account, or test fixture.

## Checks performed

- Confirmed the public wrapper `public.hodoori_admin_create_student(jsonb)` is executable by `authenticated` and not executable by `anon`.
- Inspected the private implementation: SECURITY DEFINER with an empty search_path; it checks verified-email JWT claims, primary-admin app_metadata, and the active primary-admin profile.
- Ran the public RPC inside a transaction using a simulated authenticated JWT claim set for the existing primary-admin profile and a valid active University of Bahri / college / specialization tuple.
- The RPC returned successfully and, inside the transaction, created the expected student row, normalized university-number lock, and audit event.
- Rolled the transaction back.
- Ran a separate post-rollback query: residual student rows = 0, residual lock rows = 0, residual audit rows = 0.

## Result

**PASS — transactional SQL simulation only.** The primary-admin student-creation RPC completed its expected writes and all test writes were rolled back.

## Limitations

- This was a SQL-level role/JWT simulation, not a real browser-issued Supabase session.
- No Auth user, email, invitation, or persistent student record was created.
- This does not verify UI wiring, QR scanning, real JWT refresh, or browser-side error handling.
- Do not treat the student-creation workflow as production-cutover ready until the owner completes a real sign-in/browser test on the staging admin page and the UI is connected to the RPC.

## Safety boundary retained

Firebase remains live and unchanged. Production `main` and the published site were not modified. No Firebase resource was disabled or deleted.


## Additional negative-path checks — 2026-12-27

- Attempting a second registration with the same normalized university number was rejected with the expected unique-violation path.
- Calling the primary-admin-only manual creation RPC with a non-admin app_metadata role was rejected with insufficient privilege.
- Both checks ran inside the same rolled-back simulated-auth transaction. No test rows persisted.
