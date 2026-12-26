-- Public official links verified from https://bahri.edu.sd/
begin;
create table if not exists public.university_public_links (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.university_public_links enable row level security;
grant select on public.university_public_links to anon, authenticated;
drop policy if exists "Public read active official university links" on public.university_public_links;
create policy "Public read active official university links"
on public.university_public_links for select to anon, authenticated
using (data->>'is_active' = 'true');

insert into public.university_public_links (id,data)
values
('official-website', jsonb_build_object('label','الموقع الرسمي لجامعة بحري','category','university','url','https://bahri.edu.sd/','is_active',true,'sort_order',1,'source_url','https://bahri.edu.sd/')),
('official-email', jsonb_build_object('label','البريد الرسمي للجامعة','category','contact','url','mailto:info@bahri.edu.sd','is_active',true,'sort_order',2,'source_url','https://bahri.edu.sd/')),
('student-results', jsonb_build_object('label','نظام النتيجة','category','student-services','url','https://stu.bahri.edu.sd/','is_active',true,'sort_order',3,'source_url','https://bahri.edu.sd/')),
('registration', jsonb_build_object('label','نظام التسجيل الإلكتروني','category','student-services','url','https://reg.bahri.edu.sd/','is_active',true,'sort_order',4,'source_url','https://bahri.edu.sd/')),
('e-learning', jsonb_build_object('label','التعليم الإلكتروني','category','student-services','url','https://lms.bahri.edu.sd/','is_active',true,'sort_order',5,'source_url','https://bahri.edu.sd/')),
('admission', jsonb_build_object('label','منصة القبول','category','student-services','url','https://admission.bahri.edu.sd/','is_active',true,'sort_order',6,'source_url','https://bahri.edu.sd/')),
('library', jsonb_build_object('label','نظام المكتبات','category','student-services','url','https://library.bahri.edu.sd/','is_active',true,'sort_order',7,'source_url','https://bahri.edu.sd/')),
('repository', jsonb_build_object('label','المحتوى الرقمي','category','student-services','url','https://repository.bahri.edu.sd/','is_active',true,'sort_order',8,'source_url','https://bahri.edu.sd/')),
('journals', jsonb_build_object('label','المجلات الإلكترونية','category','research','url','https://journal.bahri.edu.sd/','is_active',true,'sort_order',9,'source_url','https://bahri.edu.sd/')),
('staff-portal', jsonb_build_object('label','بوابة هيئة التدريس','category','university-services','url','https://staff.bahri.edu.sd/','is_active',true,'sort_order',10,'source_url','https://bahri.edu.sd/'))
on conflict (id) do update set data=excluded.data, updated_at=now();
commit;
