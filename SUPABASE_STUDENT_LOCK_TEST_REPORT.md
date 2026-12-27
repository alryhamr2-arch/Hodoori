# Hodoori — Student Lock Lifecycle Test

Date: 2026-12-27
Branch: supabase-migration-staging
Target project: zgxpoifvczmmuyyruimo

## Defect reproduced

The existing primary-admin student-management RPC attempted to update a student's previous number lock, but the shared `student_locks_immutable` trigger rejected every UPDATE. This prevented university-number changes and also prevented archive/restore, because those workflows update the lock's archive state.

The trigger function was shared with `device_claims`, which must remain immutable.

## Candidate fix tested transactionally

A candidate trigger-function change was applied only inside a SQL transaction and rolled back afterward. It permits UPDATE only when all of these conditions hold:
- The affected table is `student_locks`.
- The operation is UPDATE (never DELETE).
- The effective database role is `postgres`, matching the verified owner of the trusted SECURITY DEFINER student-management RPCs in this project.

All other cases continue to raise the immutable-record exception. `device_claims` UPDATE/DELETE remain blocked.

## Verification

Using a simulated authenticated primary-admin JWT and valid active Bahri academic references, a temporary student was created inside the transaction. The following assertions passed without raising an exception:
- Student creation and number-lock reservation.
- Updating the student's university number.
- Archiving the old number lock during the number change.
- Archiving the student and current number lock.
- Restoring the student and current number lock.
- Direct UPDATE of the lock as the authenticated role remained blocked by the trigger.

The entire transaction was rolled back. No persistent test student, lock, audit event, or Auth account was created.

## Status and limits

**PASS — transactional SQL simulation of the candidate fix.**

The live trigger function was not changed permanently. The candidate migration is stored separately at `supabase/sql/hodoori_student_lock_trusted_updates.sql` for review.

Before applying it permanently, confirm the deployment's function ownership remains `postgres`, review the SECURITY DEFINER owner boundary, and run the same assertions after applying the migration. A real browser-issued Supabase session and UI test are still required.
