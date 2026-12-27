# Hodoori — QR Attendance Security Compatibility Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: compare the legacy QR attendance flow with Supabase attendance RLS, schema, and current data.

## Outcome

**Do not enable Supabase QR attendance or cut over attendance writes yet.** The current direct INSERT policy checks the actor's head role and academic scope, but does not validate that the submitted student QR token belongs to the student row being marked present. The legacy UI validates the token by querying `students.qr_token` before writing; a browser-side check is not a security boundary.

## Verified findings

### 1. QR token is not validated by the INSERT policy

The authenticated INSERT policy on `public.attendance` verifies:
- verified email and a current head profile;
- `recorded_by` equals `auth.uid()`;
- attendance identity equals `lecture_id_student_id`;
- status is `present` or `absent`;
- source is `qr` or `manual`;
- lecture and student belong to the actor's university/specialization/major/batch scope, and are not archived.

It does **not** compare a submitted QR token with the student's stored `data.qr_token`. The legacy `recordAttendance(token, lectureId)` code does perform a lookup by `qr_token` before writing, but that validation happens in the client and can be bypassed by calling the database API directly.

### 2. Current schema and data readiness

- `students` stores the QR token inside its JSON `data` document.
- Current staging counts: 1 student row with a QR token, 0 lecture rows, 0 attendance rows.
- No active head/lecture/student fixture set exists to run a meaningful end-to-end attendance transaction.
- The current profile helper returns only verified, active, non-archived profiles; the attendance policy uses this helper to scope head access.

Counts are aggregate only; no token values or student identifiers are included.

### 3. Manual and QR writes need separate trust boundaries

The legacy workflow has separate paths:
- QR scan creates `status='present'`, `source='qr'`.
- Manual marking can create either `present` or `absent`, `source='manual'`.
- A duplicate attendance ID is rejected; archived attendance cannot be restored by an ordinary QR scan.

A secure Supabase design should validate QR attendance inside a trusted database function, not accept `source='qr'` from a browser INSERT. Manual attendance should remain a separate explicitly authorized path. Admin archive/restore should remain separately controlled.

## Recommended implementation (not applied)

1. Add a postgres-owned SECURITY DEFINER RPC such as `hodoori_record_qr_attendance(p_lecture_id, p_qr_token)`.
2. Inside that function, require verified `auth.uid()`, active non-archived head profile, active head assignment, active non-archived lecture, and an active non-archived student in the same academic scope.
3. Resolve the student by matching the supplied token to `students.data->>'qr_token'` within the actor's scope; do not return the token or expose it in errors.
4. Insert the attendance row atomically using the canonical ID `lecture_id_student_id`; let the unique/primary-key constraint reject duplicates.
5. Change the direct authenticated INSERT policy so it permits only the explicitly validated manual path (and only if the existing manual workflow is intentionally retained). QR rows must be insertable only by the trusted RPC.
6. Test wrong token, token from another batch/specialization, archived/inactive student, archived/inactive lecture, wrong actor, duplicate scan, manual present/absent, and direct forged `source='qr'` insert. Use rolled-back transactions and synthetic fixtures.
7. Only then add the staging client adapter and test with a real browser session.

## Explicitly not done

- No RPC, policy, trigger, or table was changed.
- No attendance or lecture rows were created.
- No QR token was read or exposed.
- No Firebase data or production deployment was changed.
- No real-browser end-to-end test was performed.
