# Hodoori — Supabase Security Advisor Review

Date: 2026-12-27
Scope: Supabase Security Advisor results and reachability validation for archive schema findings.

## Advisor findings

### 1. Leaked password protection disabled
Supabase Auth reports leaked-password protection is disabled. Enabling it helps prevent users from choosing passwords already found in known breach datasets. This is an Auth security setting, not a SQL/RLS change. It has not been changed in this audit.

Recommended action: enable leaked password protection in the project's Auth password/security settings after confirming the desired signup and password policy.

### 2. Two archive tables have RLS enabled without policies
The advisor lists:
- `hodoori_archive.collection_inventory`
- `hodoori_archive.firestore_documents`

Both tables have RLS enabled and no policies. This is deny-by-default, but we checked whether client roles can reach them:
- `anon` has no USAGE on `hodoori_archive`.
- `authenticated` has no USAGE on `hodoori_archive`.
- Neither client role has SELECT/INSERT/UPDATE/DELETE/TRUNCATE privileges on either table.

Therefore these two advisor findings do not currently expose the archive data through ordinary client-role access. Preserve this isolation. Do not grant schema usage or table privileges unless a separate access design is approved.

## Related verified baseline

- All 28 public base tables have RLS enabled and at least one policy.
- No public views or materialized views were found.
- One public SECURITY DEFINER function exists (Auth profile provisioning trigger) and it is not executable by anon/authenticated.
- The broader table privilege hardening issue remains separately documented: anon/authenticated currently have effective TRUNCATE, REFERENCES, and TRIGGER privileges on public tables.

## Explicitly not done

- No Auth password policy was changed.
- No schema grants, table grants, RLS policies, or data were changed.
- No Firebase or production deployment was changed.
