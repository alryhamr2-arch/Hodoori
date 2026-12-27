-- Run after applying hodoori_public_table_privileges_hardening.
-- This checks effective privileges across every public base table.

do $$
declare
  v_unsafe_count integer;
begin
  select count(*)
    into v_unsafe_count
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r'
    and (
      has_table_privilege('anon', c.oid, 'TRUNCATE')
      or has_table_privilege('authenticated', c.oid, 'TRUNCATE')
      or has_table_privilege('anon', c.oid, 'REFERENCES')
      or has_table_privilege('authenticated', c.oid, 'REFERENCES')
      or has_table_privilege('anon', c.oid, 'TRIGGER')
      or has_table_privilege('authenticated', c.oid, 'TRIGGER')
    );

  if v_unsafe_count <> 0 then
    raise exception 'Unsafe effective table privileges remain on % public tables', v_unsafe_count;
  end if;
end;
$$;
