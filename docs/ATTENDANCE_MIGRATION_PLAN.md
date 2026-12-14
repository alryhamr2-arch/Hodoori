# Safe plan for legacy attendance records

## Current state
The tenant-isolation rules and application queries now expect attendance records to carry both `university_id` and `specialization_id`. Older attendance documents may not contain these fields. No live records have been inspected or changed.

## Do not run an automatic migration
Never guess a tenant from `major` alone: two universities may use the same specialization name.

## Required safe sequence
1. Export/backup the affected Firestore database before any data change.
2. Produce a read-only inventory of attendance documents missing either tenant field.
3. For each document, resolve its `lecture_id` and `student_id` against the corresponding lecture and student documents.
4. Mark a record as safely resolvable only when both source documents exist, are not archived, and agree on the same `university_id` and `specialization_id`. Also confirm the lecture/student relationship is valid.
5. Put missing, conflicting, or ambiguous records into a separate review report. Do not update them automatically.
6. Test a migration on an emulator or copied staging dataset, then verify counts and sample reports.
7. Obtain explicit approval before running a one-time, logged, batched migration against live Firestore.
8. After migration, verify no in-scope attendance records remain missing tenant identifiers, then test student and head reports.

## Compatibility warning
Until this review/migration is completed, older attendance entries without tenant identifiers may not appear in the new head-of-specialization views. This is safer than exposing records across universities. Do not publish the stricter rules to production until the compatibility plan is approved and tested.
