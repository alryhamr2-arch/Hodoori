-- Hodoori student-lock lifecycle fix
-- Verified against the current Supabase project on 2026-12-27 inside a
-- transaction that was rolled back. Review and apply as a migration only
-- after the staging owner approves the DB change.
--
-- SECURITY BOUNDARY:
-- The current project owns the trusted SECURITY DEFINER student-management
-- RPCs as postgres. Those functions explicitly validate the verified JWT
-- and primary-admin profile before mutating student_locks. The trigger
-- therefore permits UPDATE only while executing under that trusted owner.
-- Authenticated/anon direct updates and all deletes remain blocked.
-- device_claims remains fully immutable.

create or replace function public.hodoori_immutable_identity_record()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_table_name = 'student_locks'
     and tg_op = 'UPDATE'
     and current_user = 'postgres' then
    return new;
  end if;

  raise exception 'Identity claim records are immutable.';
end;
$function$;

comment on function public.hodoori_immutable_identity_record() is
  'Protects identity claims. Allows student_locks UPDATE only inside trusted postgres-owned SECURITY DEFINER workflows; blocks direct authenticated mutations, all DELETEs, and device_claims UPDATE/DELETE.';
