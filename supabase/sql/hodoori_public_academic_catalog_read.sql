-- Hodoori public academic catalog read access.
-- Mirrors the legacy Firestore rules: active Bahri university, active colleges
-- within it, and active specializations whose college and university are active.
begin;
grant select on table public.universities, public.colleges, public.specializations to anon, authenticated;

drop policy if exists "Public read active Bahri university catalog" on public.universities;
create policy "Public read active Bahri university catalog"
on public.universities for select to anon, authenticated
using (
  data->>'is_active' = 'true'
  and data->>'is_archived' = 'false'
  and lower(coalesce(data->>'name','')) in (
    'جامعة بحري','جامعة بحرى','جامعه بحري','جامعه بحرى',
    'بحري','بحرى','university of bahri','bahri university'
  )
);

drop policy if exists "Public read active Bahri colleges" on public.colleges;
create policy "Public read active Bahri colleges"
on public.colleges for select to anon, authenticated
using (
  data->>'is_active' = 'true'
  and data->>'is_archived' = 'false'
  and exists (
    select 1 from public.universities u
    where u.id = public.colleges.data->>'university_id'
      and u.data->>'is_active' = 'true'
      and u.data->>'is_archived' = 'false'
      and lower(coalesce(u.data->>'name','')) in (
        'جامعة بحري','جامعة بحرى','جامعه بحري','جامعه بحرى',
        'بحري','بحرى','university of bahri','bahri university'
      )
  )
);

drop policy if exists "Public read active Bahri specializations" on public.specializations;
create policy "Public read active Bahri specializations"
on public.specializations for select to anon, authenticated
using (
  data->>'is_active' = 'true'
  and data->>'is_archived' = 'false'
  and exists (
    select 1 from public.colleges c
    join public.universities u on u.id = c.data->>'university_id'
    where c.id = public.specializations.data->>'college_id'
      and c.data->>'university_id' = public.specializations.data->>'university_id'
      and c.data->>'is_active' = 'true'
      and c.data->>'is_archived' = 'false'
      and u.data->>'is_active' = 'true'
      and u.data->>'is_archived' = 'false'
      and lower(coalesce(u.data->>'name','')) in (
        'جامعة بحري','جامعة بحرى','جامعه بحري','جامعه بحرى',
        'بحري','بحرى','university of bahri','bahri university'
      )
  )
);
commit;
