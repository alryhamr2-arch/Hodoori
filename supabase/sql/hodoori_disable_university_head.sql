-- Hodoori: atomically deactivate a university head and their active assignment.
-- Internal SECURITY DEFINER implementation is isolated in private schema.
-- Public API wrapper is SECURITY INVOKER and callable only by authenticated users.

create or replace function private.hodoori_disable_university_head(p_head_uid uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_actor_profile public.profiles%rowtype;
  v_head public.profiles%rowtype;
  v_slot_id text;
  v_slot public.head_assignments%rowtype;
  v_now timestamptz := pg_catalog.now();
begin
  if v_actor is null then
    raise exception using errcode='28000', message='Authentication required.';
  end if;
  if coalesce((select auth.jwt() ->> 'email_verified'),'false') <> 'true' then
    raise exception using errcode='42501', message='A verified email is required.';
  end if;
  if p_head_uid is null or p_head_uid = v_actor then
    raise exception using errcode='22023', message='Invalid head account.';
  end if;

  select * into v_actor_profile
  from public.profiles
  where id=v_actor and role='university_admin'
    and is_active is true and is_archived is false
  for share;

  if not found or v_actor_profile.university_id is null then
    raise exception using errcode='42501', message='Active university administrator access is required.';
  end if;

  select * into v_head from public.profiles where id=p_head_uid for update;
  if not found or v_head.role <> 'head'
     or v_head.university_id <> v_actor_profile.university_id
     or v_head.is_active is not true or v_head.is_archived is true then
    raise exception using errcode='P0002', message='Head not found, inactive, archived, or outside your university.';
  end if;

  v_slot_id := v_head.university_id || '__' || v_head.specialization_id || '__' || v_head.gender;
  select * into v_slot from public.head_assignments where id=v_slot_id for update;

  if not found
     or v_slot.data ->> 'uid' <> p_head_uid::text
     or v_slot.data ->> 'university_id' <> v_head.university_id
     or v_slot.data ->> 'specialization_id' <> v_head.specialization_id
     or v_slot.data ->> 'gender' <> v_head.gender
     or coalesce((v_slot.data ->> 'is_active')::boolean,false) is not true then
    raise exception using errcode='40001', message='The active assignment no longer matches this head. Refresh and retry.';
  end if;

  update public.profiles set is_active=false, updated_at=v_now where id=p_head_uid;
  update public.head_assignments
     set data=jsonb_set(data,'{is_active}','false'::jsonb,true), updated_at=v_now
   where id=v_slot_id;

  insert into public.audit_logs
    (id,data,created_at,updated_at,actor_uid,action,target_collection,target_id)
  values
    ('univ-head-disable-' || pg_catalog.gen_random_uuid()::text,
     jsonb_build_object(
       'action','university_disable_head',
       'target_collection','head_assignments',
       'target_id',v_slot_id,
       'target_label',coalesce(v_head.full_name,v_head.email,p_head_uid::text),
       'details','إيقاف رئيس التخصص وإلغاء التعيين النشط داخل الجامعة',
       'university_id',v_head.university_id,
       'actor_uid',v_actor::text,
       'actor_role','university_admin',
       'created_at',v_now
     ),
     v_now,v_now,v_actor::text,'university_disable_head','head_assignments',v_slot_id);

  return jsonb_build_object('status','disabled','head_uid',p_head_uid,'assignment_id',v_slot_id);
end;
$function$;

create or replace function public.hodoori_disable_university_head(p_head_uid uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.hodoori_disable_university_head(p_head_uid);
$function$;

revoke all on function private.hodoori_disable_university_head(uuid) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.hodoori_disable_university_head(uuid) to authenticated;
revoke all on function public.hodoori_disable_university_head(uuid) from public, anon;
grant execute on function public.hodoori_disable_university_head(uuid) to authenticated;
