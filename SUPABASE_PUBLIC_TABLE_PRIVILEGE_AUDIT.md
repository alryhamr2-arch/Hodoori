# Hodoori — Public Table Privilege Hardening Audit

Date: 2026-12-27
Branch: `supabase-migration-staging`
Scope: effective table grants, default privileges, and rollback-only validation.

## Finding

All 28 public base tables currently grant effective `TRUNCATE`, `REFERENCES`, and `TRIGGER` privileges to both `anon` and `authenticated`. Sample ACLs show direct grants on the tables, not merely an RLS policy issue. RLS does not filter TRUNCATE, and these structural privileges are not required by the browser client.

This is a broad privilege-hardening issue affecting academic, attendance, identity, device, results, settings, and management tables. The current client access policies may still restrict ordinary row-level operations, but they do not neutralize these table-level privileges.

## Rollback-only validation

A transaction was run against the connected database:
1. Revoke `TRUNCATE`, `REFERENCES`, and `TRIGGER` from `anon`, `authenticated`, and `PUBLIC` on all existing public tables.
2. Revoke the same privileges from future table defaults for role `postgres`.
3. Check effective privileges across every public base table.
4. Roll back the transaction.

Result inside the transaction: **0 public tables retained any of the six unsafe effective privilege checks**.

The transaction was rolled back. The live database remains unchanged.

## Future default privilege limitation

The database also has default table ACLs owned by `supabase_admin` that grant these privileges to `anon` and `authenticated`. The connected `postgres` role was denied permission to change `supabase_admin`'s default privileges. This limitation is documented in the candidate SQL; an authorized owner/member of `supabase_admin` must harden those defaults separately. Therefore the candidate does not claim complete protection against future tables created under that role.

## Staging artifacts added

- `supabase/sql/hodoori_public_table_privileges_hardening.sql`: reviewed candidate only; not applied.
- `supabase/tests/hodoori_public_table_privileges_test.sql`: post-application assertion across all public base tables.
- This report.

## Explicitly not done

- No grants, default privileges, RLS policies, tables, functions, or data were changed permanently.
- No migration was applied to the connected database.
- No Firebase or production deployment was changed.
