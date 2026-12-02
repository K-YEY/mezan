-- ميزان: مخطط قاعدة البيانات (Supabase / Postgres)
-- الصقه كله مرة واحدة في Supabase > SQL Editor ثم Run.

create extension if not exists pgcrypto;

-- ============ المستخدمون والصلاحيات ============
-- roles: admin | lawyer | accountant | staff
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'staff' check (role in ('admin','lawyer','accountant','staff')),
  created_at timestamptz not null default now()
);

-- أول مستخدم يسجل يبقى admin تلقائيا، والباقي staff (المدير يغيّر الأدوار)
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email),
          case when (select count(*) from profiles) = 0 then 'admin' else 'staff' end);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create or replace function my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

-- هل المستخدم يقدر يوصل لخدمة معينة؟ (legal | accounting | shared)
create or replace function can_access(svc text) returns boolean
language sql stable security definer set search_path = public as $$
  select case my_role()
    when 'admin' then true
    when 'lawyer' then svc in ('legal','shared')
    when 'accountant' then svc in ('accounting','shared')
    when 'staff' then svc = 'shared'
    else false end
$$;

-- ============ العملاء (مشتركين بين المحاماة والمحاسبة) ============
create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  client_type text not null default 'individual' check (client_type in ('individual','company')),
  name text not null,
  national_id text,          -- رقم قومي / سجل تجاري / بطاقة ضريبية
  phone text,
  email text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- الخدمات المقدمة للعميل: عميل مشترك = صفين (legal + accounting)
create table if not exists client_services (
  client_id uuid not null references clients(id) on delete cascade,
  service text not null check (service in ('legal','accounting')),
  status text not null default 'active' check (status in ('active','inactive')),
  since date not null default current_date,
  primary key (client_id, service)
);

-- ============ القضايا (محاماة) ============
create table if not exists cases (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  title text not null,
  case_number text,
  court text,
  circuit text,
  opponent text,
  lawyer_id uuid references profiles(id),
  status text not null default 'open' check (status in ('open','closed','archived')),
  next_session date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ الأرشيف ============
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  case_id uuid references cases(id),
  service text not null default 'shared' check (service in ('legal','accounting','shared')),
  category text not null default 'other',   -- عقد، توكيل، حكم، فاتورة، إقرار ضريبي ...
  title text not null,
  doc_date date,
  tags text[] not null default '{}',
  storage_path text not null unique,        -- المسار داخل bucket اسمه archive
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  version int not null default 1,
  replaces_id uuid references documents(id), -- إصدار جديد لمستند قديم
  uploaded_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists documents_client_idx on documents(client_id);
create index if not exists documents_case_idx on documents(case_id);

-- ============ المحاسبة: قيود مزدوجة ============
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  type text not null check (type in ('asset','liability','equity','revenue','expense')),
  parent_id uuid references accounts(id),
  is_active boolean not null default true
);

create table if not exists journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_no bigint generated always as identity,
  entry_date date not null default current_date,
  description text not null,
  client_id uuid references clients(id),   -- اختياري: ربط القيد بعميل
  case_id uuid references cases(id),
  status text not null default 'draft' check (status in ('draft','posted')),
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references journal_entries(id) on delete cascade,
  account_id uuid not null references accounts(id),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  memo text,
  check ((debit = 0) <> (credit = 0))      -- سطر إما مدين أو دائن
);
create index if not exists journal_lines_entry_idx on journal_lines(entry_id);
create index if not exists journal_lines_account_idx on journal_lines(account_id);

-- القيد المرحّل لازم يتوازن، ولا يتعدل بعد الترحيل
create or replace function check_entry_balanced() returns trigger
language plpgsql as $$
declare d numeric; c numeric; n int; eid uuid; st text;
begin
  eid := coalesce(new.id, old.id);
  select status into st from journal_entries where id = eid;
  if st = 'posted' then
    select coalesce(sum(debit),0), coalesce(sum(credit),0), count(*)
      into d, c, n from journal_lines where entry_id = eid;
    if n < 2 or d <> c then
      raise exception 'القيد غير متوازن: مدين % دائن %', d, c;
    end if;
  end if;
  return null;
end $$;

drop trigger if exists entries_balanced on journal_entries;
create constraint trigger entries_balanced after insert or update on journal_entries
  deferrable initially deferred for each row execute function check_entry_balanced();

create or replace function lock_posted_lines() returns trigger
language plpgsql as $$
declare st text; eid uuid;
begin
  eid := coalesce(new.entry_id, old.entry_id);
  select status into st from journal_entries where id = eid;
  if st = 'posted' then raise exception 'لا يمكن تعديل قيد مرحّل'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists lines_lock on journal_lines;
create trigger lines_lock before update or delete on journal_lines
  for each row execute function lock_posted_lines();

-- ============ updated_at ============
create or replace function touch_updated_at() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists clients_touch on clients;
create trigger clients_touch before update on clients for each row execute function touch_updated_at();
drop trigger if exists cases_touch on cases;
create trigger cases_touch before update on cases for each row execute function touch_updated_at();

-- ============ RLS ============
alter table profiles enable row level security;
alter table clients enable row level security;
alter table client_services enable row level security;
alter table cases enable row level security;
alter table documents enable row level security;
alter table accounts enable row level security;
alter table journal_entries enable row level security;
alter table journal_lines enable row level security;

-- profiles: الكل يقرأ، المدير فقط يعدّل
drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated using (true);
drop policy if exists profiles_admin on profiles;
create policy profiles_admin on profiles for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- العملاء: كل الموظفين يقرأوا ويضيفوا (عميل مشترك)، المدير يحذف
drop policy if exists clients_rw on clients;
create policy clients_rw on clients for select to authenticated using (my_role() is not null);
drop policy if exists clients_ins on clients;
create policy clients_ins on clients for insert to authenticated with check (my_role() is not null);
drop policy if exists clients_upd on clients;
create policy clients_upd on clients for update to authenticated using (my_role() is not null);
drop policy if exists clients_del on clients;
create policy clients_del on clients for delete to authenticated using (my_role() = 'admin');

drop policy if exists cs_read on client_services;
create policy cs_read on client_services for select to authenticated using (my_role() is not null);
drop policy if exists cs_write on client_services;
create policy cs_write on client_services for all to authenticated
  using (my_role() is not null) with check (my_role() is not null);

-- القضايا: محامي ومدير فقط
drop policy if exists cases_all on cases;
create policy cases_all on cases for all to authenticated
  using (can_access('legal')) with check (can_access('legal'));

-- المستندات: حسب الخدمة
drop policy if exists docs_read on documents;
create policy docs_read on documents for select to authenticated using (can_access(service));
drop policy if exists docs_ins on documents;
create policy docs_ins on documents for insert to authenticated with check (can_access(service));
drop policy if exists docs_upd on documents;
create policy docs_upd on documents for update to authenticated using (can_access(service));
drop policy if exists docs_del on documents;
create policy docs_del on documents for delete to authenticated using (my_role() = 'admin');

-- المحاسبة: محاسب ومدير
drop policy if exists acc_all on accounts;
create policy acc_all on accounts for all to authenticated
  using (can_access('accounting')) with check (can_access('accounting'));
drop policy if exists je_all on journal_entries;
create policy je_all on journal_entries for all to authenticated
  using (can_access('accounting')) with check (can_access('accounting'));
drop policy if exists jl_all on journal_lines;
create policy jl_all on journal_lines for all to authenticated
  using (can_access('accounting')) with check (can_access('accounting'));

-- ============ Storage: bucket خاص للأرشيف ============
insert into storage.buckets (id, name, public) values ('archive', 'archive', false)
  on conflict (id) do nothing;

-- الملف يتقرا لو في مستند مرتبط به والمستخدم له صلاحية خدمته (RLS على documents)
drop policy if exists archive_read on storage.objects;
create policy archive_read on storage.objects for select to authenticated
  using (bucket_id = 'archive' and exists (
    select 1 from documents d where d.storage_path = storage.objects.name));
drop policy if exists archive_insert on storage.objects;
create policy archive_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'archive' and my_role() is not null);
drop policy if exists archive_delete on storage.objects;
create policy archive_delete on storage.objects for delete to authenticated
  using (bucket_id = 'archive' and my_role() = 'admin');

-- ============ دليل حسابات مبدئي ============
insert into accounts (code, name, type) values
  ('1000','الصندوق','asset'),
  ('1100','البنك','asset'),
  ('1200','عملاء (مدينون)','asset'),
  ('2000','موردون (دائنون)','liability'),
  ('2100','أمانات العملاء','liability'),
  ('3000','رأس المال','equity'),
  ('4000','إيرادات أتعاب محاماة','revenue'),
  ('4100','إيرادات خدمات محاسبة','revenue'),
  ('5000','مصروفات إيجار','expense'),
  ('5100','مصروفات رواتب','expense'),
  ('5200','مصروفات قضائية ورسوم','expense')
on conflict (code) do nothing;

-- ============ صلاحيات الجداول لأدوار الـAPI (ضروري في مشاريع Supabase الجديدة) ============
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- ============ إنشاء profile لأي مستخدم موجود قبل الـtrigger (أولهم مدير) ============
insert into profiles (id, full_name, role)
select u.id, coalesce(u.raw_user_meta_data->>'full_name', u.email),
       case when row_number() over (order by u.created_at) = 1 then 'admin' else 'staff' end
from auth.users u
where not exists (select 1 from profiles p where p.id = u.id);
