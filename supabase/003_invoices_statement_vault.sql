-- ميزان: تحديث 003 — الفواتير والتحصيلات + بيانات المكتب + خزنة حسابات العملاء
-- الصقه في Supabase > SQL Editor ثم Run. آمن للتشغيل أكثر من مرة.
-- يعتمد على أكواد الحسابات: 1200 عملاء (مدينون)، 2200 ضرائب مستحقة، 4000 أتعاب محاماة، 4100 خدمات محاسبة.

-- ============ بيانات المكتب (تظهر في الفاتورة وكشف الحساب) ============
create table if not exists office_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'مكتب المحاماة والمحاسبة',
  address text, phone text, email text, tax_no text, invoice_footer text
);
insert into office_settings (id) values (1) on conflict do nothing;

-- ============ الفواتير ============
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no bigint unique,   -- يُعطى عند الإصدار فقط، حتى لا تحدث فجوات في التسلسل بسبب المسودات
  client_id uuid not null references clients(id),
  case_id uuid references cases(id),
  service text not null default 'legal' check (service in ('legal','accounting')),
  issue_date date not null default current_date,
  due_date date,
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  subtotal numeric(14,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  status text not null default 'draft' check (status in ('draft','issued','cancelled')),
  notes text,
  entry_id uuid references journal_entries(id),
  cancel_entry_id uuid references journal_entries(id),
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists invoices_client_idx on invoices(client_id);
-- لو الجدول اتعمل بنسخة سابقة من الملف (رقم تلقائي من المسودة): نحوله للنظام الجديد
alter table invoices alter column invoice_no drop identity if exists;
alter table invoices alter column invoice_no drop not null;
create sequence if not exists invoice_no_seq;

create table if not exists invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  position int not null default 0,
  description text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_price numeric(14,2) not null default 0 check (unit_price >= 0),
  account_id uuid not null references accounts(id)   -- حساب الإيراد
);
create index if not exists invoice_items_inv_idx on invoice_items(invoice_id);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  payment_no bigint generated always as identity unique,
  client_id uuid not null references clients(id),
  invoice_id uuid references invoices(id),
  payment_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  account_id uuid not null references accounts(id),   -- الصندوق أو البنك
  method text not null default 'cash' check (method in ('cash','bank','cheque','wallet')),
  reference text,
  notes text,
  entry_id uuid references journal_entries(id),
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists payments_client_idx on payments(client_id);
create index if not exists payments_invoice_idx on payments(invoice_id);

create or replace function acc_by_code(p_code text) returns uuid
language sql stable security invoker set search_path = public as
$$ select id from accounts where code = p_code $$;

-- حفظ فاتورة (جديدة أو تعديل مسودة)
-- p_items: [{"description": "...", "quantity": 1, "unit_price": 500, "account_id": "..."}]
create or replace function save_invoice(
  p_id uuid, p_client uuid, p_service text, p_issue date, p_due date, p_tax_rate numeric,
  p_notes text, p_items jsonb, p_case uuid default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare iid uuid := p_id; st text; sub numeric; tax numeric;
begin
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'أضف بندا واحدا على الأقل'; end if;
  select coalesce(sum(round((i->>'quantity')::numeric * (i->>'unit_price')::numeric, 2)), 0)
    into sub from jsonb_array_elements(p_items) i;
  tax := round(sub * coalesce(p_tax_rate, 0) / 100, 2);

  if iid is null then
    insert into invoices (client_id, case_id, service, issue_date, due_date, tax_rate, subtotal, tax_amount, total, notes)
    values (p_client, p_case, p_service, p_issue, p_due, coalesce(p_tax_rate, 0), sub, tax, sub + tax, p_notes)
    returning id into iid;
  else
    select status into st from invoices where id = iid;
    if st is null then raise exception 'الفاتورة غير موجودة'; end if;
    if st <> 'draft' then raise exception 'لا يمكن تعديل فاتورة صادرة. ألغها وأصدر غيرها.'; end if;
    update invoices set client_id = p_client, case_id = p_case, service = p_service, issue_date = p_issue, due_date = p_due,
      tax_rate = coalesce(p_tax_rate, 0), subtotal = sub, tax_amount = tax, total = sub + tax, notes = p_notes
    where id = iid;
    delete from invoice_items where invoice_id = iid;
  end if;

  insert into invoice_items (invoice_id, position, description, quantity, unit_price, account_id)
  select iid, ord, i->>'description', (i->>'quantity')::numeric, (i->>'unit_price')::numeric, (i->>'account_id')::uuid
  from jsonb_array_elements(p_items) with ordinality as t(i, ord);
  return iid;
end $$;

-- إصدار الفاتورة: قيد مرحّل من حـ/ العملاء إلى حـ/ الإيرادات (+ الضريبة)
create or replace function issue_invoice(p_id uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare inv invoices; eid uuid; ar uuid := acc_by_code('1200'); taxacc uuid := acc_by_code('2200');
begin
  select * into inv from invoices where id = p_id for update;
  if inv.id is null then raise exception 'الفاتورة غير موجودة'; end if;
  if inv.status <> 'draft' then raise exception 'الفاتورة صادرة بالفعل'; end if;
  if inv.total <= 0 then raise exception 'إجمالي الفاتورة صفر'; end if;
  if ar is null then raise exception 'حساب العملاء (1200) غير موجود في دليل الحسابات'; end if;
  if inv.tax_amount > 0 and taxacc is null then raise exception 'حساب الضرائب المستحقة (2200) غير موجود'; end if;
  -- الرقم يُحجز الآن فقط (بعد كل التحققات)
  inv.invoice_no := nextval('invoice_no_seq');
  update invoices set invoice_no = inv.invoice_no where id = p_id;

  insert into journal_entries (entry_date, description, client_id, case_id)
  values (inv.issue_date, 'فاتورة رقم ' || inv.invoice_no, inv.client_id, inv.case_id) returning id into eid;
  insert into journal_lines (entry_id, account_id, debit, credit, memo) values (eid, ar, inv.total, 0, 'فاتورة رقم ' || inv.invoice_no);
  insert into journal_lines (entry_id, account_id, debit, credit, memo)
    select eid, account_id, 0, sum(round(quantity * unit_price, 2)), null from invoice_items where invoice_id = p_id group by account_id;
  if inv.tax_amount > 0 then
    insert into journal_lines (entry_id, account_id, debit, credit, memo) values (eid, taxacc, 0, inv.tax_amount, 'ضريبة القيمة المضافة');
  end if;
  update journal_entries set status = 'posted' where id = eid;
  update invoices set status = 'issued', entry_id = eid where id = p_id;
  return eid;
end $$;

-- إلغاء فاتورة صادرة (بعكس قيدها) أو حذف مسودة
create or replace function cancel_invoice(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare inv invoices; rev uuid;
begin
  select * into inv from invoices where id = p_id for update;
  if inv.id is null then raise exception 'الفاتورة غير موجودة'; end if;
  if inv.status = 'draft' then delete from invoices where id = p_id; return; end if;
  if inv.status = 'cancelled' then raise exception 'الفاتورة ملغاة بالفعل'; end if;
  if exists (select 1 from payments where invoice_id = p_id) then
    raise exception 'على الفاتورة تحصيلات. ألغِ التحصيلات أولا.';
  end if;
  rev := reverse_journal_entry(inv.entry_id, current_date);
  update invoices set status = 'cancelled', cancel_entry_id = rev where id = p_id;
end $$;

-- تسجيل تحصيل: قيد مرحّل من حـ/ الصندوق أو البنك إلى حـ/ العملاء
create or replace function record_payment(
  p_client uuid, p_invoice uuid, p_date date, p_amount numeric, p_account uuid,
  p_method text default 'cash', p_reference text default null, p_notes text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare pid uuid; eid uuid; ar uuid := acc_by_code('1200'); inv invoices; paid numeric; pno bigint;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ يجب أن يكون أكبر من صفر'; end if;
  if p_invoice is not null then
    select * into inv from invoices where id = p_invoice for update;
    if inv.status <> 'issued' then raise exception 'يمكن التحصيل على الفواتير الصادرة فقط'; end if;
    if inv.client_id <> p_client then raise exception 'الفاتورة لا تخص هذا العميل'; end if;
    select coalesce(sum(amount), 0) into paid from payments where invoice_id = p_invoice;
    if p_amount > inv.total - paid then
      raise exception 'المبلغ أكبر من المتبقي على الفاتورة (%)', inv.total - paid;
    end if;
  end if;

  insert into payments (client_id, invoice_id, payment_date, amount, account_id, method, reference, notes)
  values (p_client, p_invoice, p_date, p_amount, p_account, coalesce(p_method, 'cash'), p_reference, p_notes)
  returning id, payment_no into pid, pno;

  insert into journal_entries (entry_date, description, client_id)
  values (p_date, 'تحصيل رقم ' || pno || coalesce(' على فاتورة رقم ' || inv.invoice_no, '') || coalesce(' — ' || p_reference, ''), p_client)
  returning id into eid;
  insert into journal_lines (entry_id, account_id, debit, credit) values (eid, p_account, p_amount, 0), (eid, ar, 0, p_amount);
  update journal_entries set status = 'posted' where id = eid;
  update payments set entry_id = eid where id = pid;
  return pid;
end $$;

-- إلغاء تحصيل: عكس قيده وحذفه
create or replace function cancel_payment(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare p payments;
begin
  select * into p from payments where id = p_id;
  if p.id is null then raise exception 'التحصيل غير موجود'; end if;
  perform reverse_journal_entry(p.entry_id, current_date);
  delete from payments where id = p_id;
end $$;

-- ============ خزنة حسابات العملاء (مشفّرة من المتصفح) ============
-- كلمة المرور تُشفَّر في المتصفح بكلمة سر الخزنة (AES-GCM). قاعدة البيانات لا ترى النص الأصلي أبدا.
create table if not exists vault_meta (
  id int primary key default 1 check (id = 1),
  salt text not null,          -- ملح اشتقاق المفتاح
  check_cipher text not null,  -- نص معروف مشفّر للتأكد من كلمة سر الخزنة
  updated_at timestamptz not null default now()
);

create table if not exists credentials (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,   -- null = حساب خاص بالمكتب
  service text not null default 'shared' check (service in ('legal','accounting','shared')),
  platform text not null,      -- مثال: بوابة الضرائب، التأمينات، البريد
  url text,
  username text,
  secret text,                 -- كلمة المرور مشفّرة
  note text,
  updated_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists credentials_client_idx on credentials(client_id);
drop trigger if exists credentials_touch on credentials;
create trigger credentials_touch before update on credentials for each row execute function touch_updated_at();

-- ============ RLS ============
alter table office_settings enable row level security;
alter table invoices enable row level security;
alter table invoice_items enable row level security;
alter table payments enable row level security;
alter table vault_meta enable row level security;
alter table credentials enable row level security;

drop policy if exists office_read on office_settings;
create policy office_read on office_settings for select to authenticated using (my_role() is not null);
drop policy if exists office_admin on office_settings;
create policy office_admin on office_settings for update to authenticated using (my_role() = 'admin') with check (my_role() = 'admin');

drop policy if exists inv_all on invoices;
create policy inv_all on invoices for all to authenticated using (can_access('accounting')) with check (can_access('accounting'));
drop policy if exists inv_items_all on invoice_items;
create policy inv_items_all on invoice_items for all to authenticated using (can_access('accounting')) with check (can_access('accounting'));
drop policy if exists pay_all on payments;
create policy pay_all on payments for all to authenticated using (can_access('accounting')) with check (can_access('accounting'));

drop policy if exists vault_read on vault_meta;
create policy vault_read on vault_meta for select to authenticated using (my_role() is not null);
drop policy if exists vault_admin on vault_meta;
create policy vault_admin on vault_meta for all to authenticated using (my_role() = 'admin') with check (my_role() = 'admin');

drop policy if exists cred_all on credentials;
create policy cred_all on credentials for all to authenticated using (can_access(service)) with check (can_access(service));

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- تحديث ذاكرة الـAPI حتى تظهر الجداول الجديدة فورا
notify pgrst, 'reload schema';
