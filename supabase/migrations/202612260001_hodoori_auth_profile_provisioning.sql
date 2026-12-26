-- Supabase Auth signup provisioning for Hodoori.
-- Review and apply only after validating the existing auth.users/profile data.
-- New signups always begin as unprivileged students/applicants.
-- No browser-supplied role or app_metadata value is trusted.

create or replace function public.hodoori_provision_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  insert into public.profiles (
    id,
    full_name,
    email,
    role,
    is_primary_admin,
    is_active,
    is_archived
  )
  values (
    new.id,
    coalesce(v_name, split_part(coalesce(new.email, ''), '@', 1)),
    lower(coalesce(new.email, '')),
    'student',
    false,
    true,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.hodoori_provision_auth_profile() from public;
revoke all on function public.hodoori_provision_auth_profile() from anon, authenticated;

drop trigger if exists hodoori_auth_user_profile_created on auth.users;
create trigger hodoori_auth_user_profile_created
  after insert on auth.users
  for each row execute function public.hodoori_provision_auth_profile();
