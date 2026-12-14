# Hodoori security branch handoff

Branch: `security/head-tenant-isolation`

## Completed on this branch
- Head-of-specialization reads are scoped by both `university_id` and `specialization_id`, not the specialization name alone.
- The head role requires an active, non-archived university and specialization matching the profile.
- QR, manual, and head attendance creation payloads include tenant identifiers.
- Student lecture history and report student queries were adjusted to use tenant-scoped identifiers where the head role applies.
- Composite indexes are defined for tenant-scoped student, QR, lecture, and attendance queries.
- A legacy attendance migration plan was documented. No live records were changed.
- A Firestore Emulator workflow was added.
- Emulator security tests were added for same-name specializations across two universities.

## Validation evidence
- GitHub Actions run `49258906277` completed successfully for commit `04c946d9f7c79790e0e4ebd4fd507b4c230fe39b`.
- The log confirms the Firestore Emulator started, loaded the configured rules, ran the validation command, and shut down successfully.
- This first run checked that the emulator could start with the rules; it did not execute the later-added automated authorization test file.
- The later test file and updated workflow are committed, but no successful run of those tests has yet been confirmed.

## Remaining work before merge or production
1. Confirm the latest `validate-firestore-rules` workflow runs the test file and all tests pass.
2. Review actual Firestore query patterns against composite indexes and resolve any missing-index prompts from a staging/emulator test.
3. Back up live Firestore, inventory attendance records missing tenant fields, and produce a report that resolves each record only when its lecture and student agree on university and specialization.
4. Do not auto-migrate ambiguous records. Test a migration on a copy/staging dataset first.
5. Run UI smoke tests for student, head, university manager, and central admin portals.
6. Only after review and explicit approval: open/approve merge to `main`, deploy indexes/rules, and verify production behavior.

## Explicit safety status
- `main` has not been modified by this branch work.
- No Firestore production rules or indexes have been deployed.
- No production Firestore documents have been read, migrated, edited, or deleted by this work.
- Do not run the existing production deployment workflow or merge this branch without separate explicit approval.
