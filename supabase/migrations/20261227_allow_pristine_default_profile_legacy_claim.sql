-- Supabase-only cutover: allow legacy identity claims to adopt only the
-- pristine default student profile created by the Auth AFTER INSERT trigger.
-- No role is granted or modified here. Legacy role activation remains an
-- explicit primary-admin review workflow.

create or replace function private.hodoori_claim_legacy_identity()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(btrim(coalesce(auth.jwt()->>'email','')));
  v_match_count integer;
  v_mapping public.legacy_identity_mappings%rowtype;
  v_profile public.profiles%rowtype;
begin
  if v_uid is null then
    raise exception using errcode='28000', message='يجب تسجيل الدخول أولاً.';
  end if;
  if coalesce(auth.jwt()->>'email_verified','false') <> 'true' or v_email = '' then
    raise exception using errcode='42501', message='يجب استخدام بريد إلكتروني موثّق.';
  end if;

  select count(*) into v_match_count
  from public.legacy_identity_mappings
  where lower(coalesce(email,''))=v_email
    and status='needs_account'
    and auth_user_id is null;

  if v_match_count = 0 then
    raise exception using errcode='P0002', message='لا يوجد حساب قديم قابل للربط بهذا البريد.';
  elsif v_match_count > 1 then
    raise exception using errcode='21000', message='البريد مرتبط بأكثر من حساب قديم؛ يلزم تدخل مدير النظام.';
  end if;

  select * into v_mapping
  from public.legacy_identity_mappings
  where lower(email)=v_email
    and status='needs_account'
    and auth_user_id is null
  for update;

  select * into v_profile
  from public.profiles
  where id=v_uid
  for update;

  if found then
    if lower(coalesce(v_profile.email,'')) <> v_email
      or v_profile.role <> 'student'
      or v_profile.is_primary_admin is distinct from false
      or v_profile.is_active is distinct from true
      or v_profile.is_archived is distinct from false
      or v_profile.legacy_firebase_uid is not null
      or exists (
        select 1 from public.students s
        where s.id=v_uid::text or s.user_id=v_uid::text
      )
    then
      raise exception using errcode='23505',
        message='يوجد ملف حساب قائم أو غير افتراضي؛ راجع مدير النظام لربط الهوية.';
    end if;
  end if;

  update public.legacy_identity_mappings
  set auth_user_id=v_uid,
      status='awaiting_admin_review',
      updated_at=now()
  where legacy_uid=v_mapping.legacy_uid;

  return jsonb_build_object(
    'ok',true,
    'status','awaiting_admin_review',
    'legacy_role',v_mapping.legacy_role,
    'legacy_uid',v_mapping.legacy_uid,
    'adopted_default_profile', (v_profile.id is not null)
  );
end;
$function$;
