# Hodoori — Exams and Student Results Access Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: compare legacy exam/result workflows with current Supabase schema, RLS policies, RPCs, and client adapter exports.

## Outcome

**Exams and student results are not ready for Supabase cutover.** Both tables currently have only the primary-administrator full-access RLS policy. There are no student, college-manager, or university-manager read/write policies and no dedicated exam/result RPCs found in the inspected public/private function set.

Because RLS is enabled, this is a functional access gap: the existing legacy app expects students to read eligible college exam notices, and college managers to create exam notices and publish results for their own college. Those users would not receive equivalent access through the current Supabase policies.

## Verified legacy behavior

### Exams
- Students load active college-audience exam notices scoped to their university and college, then apply batch/specialization filters client-side.
- Primary admins manage exam notices across university/college scope.
- College managers can create notices for their own college in the legacy UI.

### Results
- The college portal loads student results scoped by university and college.
- The legacy result-import workflow writes result documents keyed by student identity and includes college/university, batch, academic year, subject results, GPA, and academic status.
- Ambiguous student identity matches are sent to `result_review_cases`; when ambiguity exists, the legacy flow avoids replacing the whole result type and only publishes verified matches.
- The result-review workflow includes college-level review actions to resolve and link a result case to a student.

These are legacy source-code observations, not a statement that equivalent Supabase functionality is already implemented.

## Verified Supabase state

- `exams` and `student_results` each use `id text`, `data jsonb`, and timestamps.
- Both tables have RLS enabled.
- The only listed policy for either table is `Primary admin full access` (authenticated, verified primary admin).
- No exam/result-specific RPCs were found in the inspected `public` and `private` functions.
- The staging `supabase-client.js` exports no exam/result adapters.
- The inspected staging database currently contains 0 lecture rows; this audit did not expose result values or student identities.

## Required design before implementation

1. Define explicit read policies:
   - students can read only published results and exam notices intended for their own college, batch, and specialization;
   - college managers can read records within their assigned university/college;
   - university managers can read only their university scope;
   - primary admin retains cross-tenant access.
2. Define explicit write paths:
   - college exam creation/update must be scoped to the actor's assigned college;
   - result imports should use a trusted, auditable batch RPC or staging/import workflow, not unrestricted client writes;
   - result review must validate that the selected student belongs to the same university/college and preserve ambiguous cases without destructive replacement.
3. Keep draft/published state explicit; students must never see draft or pending-review results.
4. Test cross-college reads/writes, wrong-batch access, archived students, duplicate imports, ambiguous identity cases, partial import rollback, and unauthorized direct writes.
5. Add client adapters only after policy/RPC tests, then test real student and college-manager browser sessions.

## Explicitly not done

- No policies, RPCs, or table schemas were changed.
- No exam or result rows were created, updated, or deleted.
- No result import or review was performed.
- No Firebase data or production deployment was changed.
- No real-browser end-to-end test was performed.
