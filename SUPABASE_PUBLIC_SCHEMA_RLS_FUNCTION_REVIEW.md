# Hodoori — Public Schema RLS and Function Exposure Review

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: all public base tables, public views, and public function execute grants.

## Verified results

### 1. Row Level Security coverage
- 28 public base tables were inspected.
- All 28 have Row Level Security enabled.
- Every inspected table has at least one policy.
- No public views or materialized views were found in the inspected schema.

This is a positive baseline. It does not mean every policy implements the intended academic tenant scope; separate feature audits have already identified parity and authorization gaps for heads, QR attendance, exams, and results.

### 2. Public SECURITY DEFINER exposure
- One public SECURITY DEFINER function was found: the Auth profile provisioning trigger function.
- It has no EXECUTE privilege for anon or authenticated.
- It is invoked by its Auth trigger rather than exposed as a callable client RPC.
- Other public RPCs inspected are SECURITY INVOKER and rely on caller privileges/RLS.

### 3. Trigger helper execute grants
Several trigger helper functions show EXECUTE for anon/authenticated. They are trigger-returning functions or simple normalization helpers; trigger-returning functions cannot be invoked as ordinary RPCs. Their grants should still be reviewed and narrowed where they are not needed by client code, but no current public SECURITY DEFINER escalation was found from this set.

### 4. Table privilege issue remains the priority
Although RLS is enabled on all 28 tables, effective TRUNCATE, REFERENCES, and TRIGGER privileges were found for anon and authenticated on all 28. The separate candidate hardening file and rollback-only validation address this issue for existing tables and postgres-owned future defaults. The supabase_admin-owned default privilege ACL remains a separate owner-level task.

## Explicitly not done

- No RLS policies, function grants, schema grants, table grants, or default privileges were changed persistently.
- No data or Auth users were changed.
- No Firebase or production deployment was changed.
