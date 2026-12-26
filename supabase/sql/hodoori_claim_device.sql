-- Hodoori device claim RPC
-- Applied to Supabase project zgxpoifvczmmuyyruimo on 2026-12-26.
-- Keep this function SECURITY INVOKER; ownership is derived from auth.uid().
create or replace function public.hodoori_claim_device(p_device_id text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_inserted_id text;
  v_existing_owner text;
begin
  if v_uid is null then
    raise exception using errcode = '28000', message = 'Authentication required.';
  end if;
  if coalesce((select auth.jwt() ->> 'email_verified'), 'false') <> 'true' then
    raise exception using errcode = '42501', message = 'A verified email is required.';
  end if;
  if p_device_id is null or p_device_id <> btrim(p_device_id)
     or length(p_device_id) < 8 or length(p_device_id) > 200 then
    raise exception using errcode = '22023', message = 'Invalid device identifier.';
  end if;

  insert into public.device_claims (id, data, created_at, updated_at)
  values (p_device_id, jsonb_build_object(
    'user_id', v_uid::text, 'device_id', p_device_id, 'created_at', pg_catalog.now()
  ), pg_catalog.now(), pg_catalog.now())
  on conflict (id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is not null then
    return jsonb_build_object('status', 'claimed', 'device_id', p_device_id);
  end if;

  select data ->> 'user_id' into v_existing_owner
  from public.device_claims where id = p_device_id;

  if v_existing_owner = v_uid::text then
    return jsonb_build_object('status', 'already_claimed', 'device_id', p_device_id);
  end if;

  raise exception using errcode = '23505',
    message = 'This device is already bound to another account.';
end;
$function$;

revoke all on function public.hodoori_claim_device(text) from public, anon;
grant execute on function public.hodoori_claim_device(text) to authenticated;
