-- ميزان: تحديث 002 — الأرشيف العام + دوال القيود المزدوجة
-- الصقه في Supabase > SQL Editor ثم Run. آمن للتشغيل أكثر من مرة.

-- ============ الأرشيف العام: مستند بدون عميل ============
alter table documents alter column client_id drop not null;

-- ============ حماية القيود المرحّلة ============
-- لا إضافة/تعديل/حذف لسطور قيد مرحّل
create or replace function lock_posted_lines() returns trigger
language plpgsql as $$
declare st text;
begin
  select status into st from journal_entries where id = coalesce(new.entry_id, old.entry_id);
  if st = 'posted' then raise exception 'لا يمكن تعديل قيد مرحّل. استخدم عكس القيد.'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists lines_lock on journal_lines;
create trigger lines_lock before insert or update or delete on journal_lines
  for each row execute function lock_posted_lines();

-- لا تعديل ولا حذف لقيد بعد ترحيله
create or replace function lock_posted_entry() returns trigger
language plpgsql as $$
begin
  if old.status = 'posted' then raise exception 'لا يمكن تعديل أو حذف قيد مرحّل. استخدم عكس القيد.'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists entry_lock on journal_entries;
create trigger entry_lock before update or delete on journal_entries
  for each row execute function lock_posted_entry();

-- رابط القيد العكسي
alter table journal_entries add column if not exists reverses_id uuid references journal_entries(id);

-- ============ حفظ قيد (جديد أو تعديل مسودة) في عملية واحدة ============
-- p_lines: [{"account_id": "...", "debit": 100, "credit": 0, "memo": "..."}]
create or replace function save_journal_entry(
  p_id uuid, p_date date, p_description text, p_client uuid, p_lines jsonb, p_post boolean default false
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare eid uuid := p_id; d numeric; c numeric;
begin
  select coalesce(sum((l->>'debit')::numeric), 0), coalesce(sum((l->>'credit')::numeric), 0)
    into d, c from jsonb_array_elements(p_lines) l;
  if p_post and (d <> c or d = 0) then
    raise exception 'القيد غير متوازن: مدين % ودائن %', d, c;
  end if;

  if eid is null then
    insert into journal_entries (entry_date, description, client_id)
    values (p_date, p_description, p_client) returning id into eid;
  else
    update journal_entries set entry_date = p_date, description = p_description, client_id = p_client
    where id = eid;
    if not found then raise exception 'القيد غير موجود'; end if;
    delete from journal_lines where entry_id = eid;
  end if;

  insert into journal_lines (entry_id, account_id, debit, credit, memo)
  select eid, (l->>'account_id')::uuid, coalesce((l->>'debit')::numeric, 0), coalesce((l->>'credit')::numeric, 0), nullif(l->>'memo', '')
  from jsonb_array_elements(p_lines) l
  where coalesce((l->>'debit')::numeric, 0) > 0 or coalesce((l->>'credit')::numeric, 0) > 0;

  if p_post then update journal_entries set status = 'posted' where id = eid; end if;
  return eid;
end $$;

-- ============ عكس قيد مرحّل (بدل التعديل) ============
create or replace function reverse_journal_entry(p_id uuid, p_date date default current_date) returns uuid
language plpgsql security invoker set search_path = public as $$
declare src journal_entries; eid uuid;
begin
  select * into src from journal_entries where id = p_id;
  if src.id is null then raise exception 'القيد غير موجود'; end if;
  if src.status <> 'posted' then raise exception 'يمكن عكس القيود المرحّلة فقط'; end if;
  if exists (select 1 from journal_entries where reverses_id = p_id) then raise exception 'هذا القيد معكوس بالفعل'; end if;

  insert into journal_entries (entry_date, description, client_id, case_id, reverses_id)
  values (p_date, 'عكس القيد رقم ' || src.entry_no || ': ' || src.description, src.client_id, src.case_id, src.id)
  returning id into eid;
  insert into journal_lines (entry_id, account_id, debit, credit, memo)
  select eid, account_id, credit, debit, memo from journal_lines where entry_id = p_id;
  update journal_entries set status = 'posted' where id = eid;
  return eid;
end $$;

-- ============ ميزان المراجعة لفترة ============
create or replace function trial_balance(p_from date default null, p_to date default null)
returns table (account_id uuid, code text, name text, type text,
               opening numeric, debit numeric, credit numeric, closing numeric)
language sql stable security invoker set search_path = public as $$
  with pl as (
    select l.account_id, l.debit, l.credit, e.entry_date
    from journal_lines l join journal_entries e on e.id = l.entry_id
    where e.status = 'posted' and (p_to is null or e.entry_date <= p_to)
  )
  select a.id, a.code, a.name, a.type,
    coalesce(sum(pl.debit - pl.credit) filter (where p_from is not null and pl.entry_date < p_from), 0),
    coalesce(sum(pl.debit) filter (where p_from is null or pl.entry_date >= p_from), 0),
    coalesce(sum(pl.credit) filter (where p_from is null or pl.entry_date >= p_from), 0),
    coalesce(sum(pl.debit - pl.credit), 0)
  from accounts a left join pl on pl.account_id = a.id
  group by a.id order by a.code
$$;

grant execute on function save_journal_entry(uuid, date, text, uuid, jsonb, boolean) to authenticated;
grant execute on function reverse_journal_entry(uuid, date) to authenticated;
grant execute on function trial_balance(date, date) to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;

-- حسابات إضافية شائعة لمكتب محاماة ومحاسبة
insert into accounts (code, name, type) values
  ('1300','سلف وعهد الموظفين','asset'),
  ('1500','أثاث وأجهزة','asset'),
  ('2200','ضرائب مستحقة','liability'),
  ('3100','جاري الشركاء','equity'),
  ('4200','إيرادات أخرى','revenue'),
  ('5300','مصروفات كهرباء ومياه وإنترنت','expense'),
  ('5400','مصروفات أدوات مكتبية','expense'),
  ('5500','مصروفات انتقالات','expense'),
  ('5900','مصروفات أخرى','expense')
on conflict (code) do nothing;
