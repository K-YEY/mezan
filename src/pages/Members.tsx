import { useEffect, useState, type FormEvent } from 'react'
import { IconSettings, IconInfoCircle } from '@tabler/icons-react'
import { supabase, ROLE_LABEL, type Role } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { loadOffice, type Office } from '../lib/invoices'
import { Avatar, Field, PageHeader, Skeleton, fmtDate, useToast } from '../components/ui'

interface P { id: string; full_name: string; role: Role; created_at: string }
const ROLE_HINT: Record<Role, string> = {
  admin: 'كل الأقسام وإدارة المستخدمين',
  lawyer: 'العملاء والقضايا ومستندات المحاماة',
  accountant: 'العملاء والمحاسبة والفواتير ومستندات المحاسبة',
  staff: 'العملاء والمستندات المشتركة فقط',
}

export default function Members() {
  const { session } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState<P[] | null>(null)

  async function load() {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at')
    if (error) toast(error.message, 'err'); else setRows(data as P[])
  }
  useEffect(() => { load() }, [])

  async function setRole(p: P, role: Role) {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', p.id)
    if (error) return toast(error.message, 'err')
    toast(`صلاحية ${p.full_name} أصبحت: ${ROLE_LABEL[role]}`); load()
  }

  return (
    <>
      <PageHeader icon={<IconSettings size={16} />} title="الإعدادات" />
      <div className="mx-auto w-full max-w-3xl space-y-8 p-6">
        <OfficeForm />
        <section>
          <h2 className="mb-2 text-sm font-semibold">المستخدمون والصلاحيات</h2>
          <div className="mb-3 flex gap-2 rounded-lg border border-line bg-side p-3 text-muted">
            <IconInfoCircle size={16} className="mt-0.5 shrink-0" />
            <p>إضافة مستخدم جديد تتم من جهاز المكتب بالأمر <code dir="ltr" className="rounded bg-white px-1 text-neutral-700">node --env-file=.env scripts/create-user.mjs</code> ثم تحدد صلاحيته هنا.</p>
          </div>
          {!rows ? <Skeleton rows={3} /> : (
            <div className="divide-y divide-line rounded-lg border border-line">
              {rows.map(p => (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={p.full_name} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{p.full_name}{p.id === session?.user.id && <span className="ms-2 text-xs text-muted">(أنت)</span>}</div>
                    <div className="text-xs text-muted">{ROLE_HINT[p.role]} — منذ {fmtDate(p.created_at)}</div>
                  </div>
                  <select className="input w-32" value={p.role} disabled={p.id === session?.user.id}
                    onChange={e => setRole(p, e.target.value as Role)} aria-label={`صلاحية ${p.full_name}`}>
                    {(Object.keys(ROLE_LABEL) as Role[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

function OfficeForm() {
  const toast = useToast()
  const [o, setO] = useState<Office | null>(null)
  useEffect(() => { loadOffice().then(setO) }, [])
  if (!o) return <Skeleton rows={3} />
  const set = (k: keyof Office) => (e: { target: { value: string } }) => setO({ ...o, [k]: e.target.value })

  async function save(e: FormEvent) {
    e.preventDefault()
    const t = (v: string | null) => (v ?? '').trim() || null
    const { error } = await supabase.from('office_settings').update({
      name: o!.name.trim() || 'المكتب', address: t(o!.address), phone: t(o!.phone), email: t(o!.email), tax_no: t(o!.tax_no), invoice_footer: t(o!.invoice_footer),
    }).eq('id', 1)
    if (error) return toast(error.message, 'err')
    toast('تم حفظ بيانات المكتب')
  }

  return (
    <section>
      <h2 className="mb-1 text-sm font-semibold">بيانات المكتب</h2>
      <p className="mb-3 text-muted">تظهر في رأس الفواتير وكشوف الحساب المطبوعة.</p>
      <form onSubmit={save} className="grid grid-cols-2 gap-3 rounded-lg border border-line p-4">
        <div className="col-span-2"><Field label="اسم المكتب"><input className="input" required value={o.name} onChange={set('name')} /></Field></div>
        <Field label="العنوان"><input className="input" value={o.address ?? ''} onChange={set('address')} /></Field>
        <Field label="الهاتف"><input className="input text-start" dir="ltr" value={o.phone ?? ''} onChange={set('phone')} /></Field>
        <Field label="البريد الإلكتروني"><input className="input text-start" dir="ltr" value={o.email ?? ''} onChange={set('email')} /></Field>
        <Field label="رقم التسجيل الضريبي"><input className="input" value={o.tax_no ?? ''} onChange={set('tax_no')} /></Field>
        <div className="col-span-2"><Field label="تذييل الفاتورة"><input className="input" placeholder="مثال: الحساب البنكي للتحويل" value={o.invoice_footer ?? ''} onChange={set('invoice_footer')} /></Field></div>
        <div className="col-span-2 flex justify-end"><button className="btn btn-primary">حفظ بيانات المكتب</button></div>
      </form>
    </section>
  )
}
