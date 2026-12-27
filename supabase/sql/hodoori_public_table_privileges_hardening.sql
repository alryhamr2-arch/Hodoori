-- Hodoori: remove table privileges that bypass row-level security.
-- Review and apply only through a reviewed database migration.
-- This file has NOT been applied to the connected Supabase project.

begin;

-- TRUNCATE, REFERENCES, and TRIGGER are table-level privileges, not row-level
-- operations protected by RLS. Client roles do not need them.
revoke truncate, references, trigger
on all tables in schema public
from anon, authenticated, public;

-- Prevent the same privileges from being reintroduced by objects created
-- under the postgres role in this schema.
alter default privileges for role postgres in schema public
revoke truncate, references, trigger on tables
from anon, authenticated, public;

commit;

-- IMPORTANT:
-- The connected database also has default table privileges owned by
-- supabase_admin that grant these privileges to anon/authenticated.
-- The connected postgres role was not permitted to alter that role's default
-- privileges. An authorized owner/member of supabase_admin must harden those
-- defaults separately before claiming complete future-object coverage.
