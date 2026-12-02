import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { IconUsers, IconPlus, IconSearch, IconBuilding, IconUser, IconFileSpreadsheet } from '@tabler/icons-react'
import { supabase, SERVICE_LABEL, type Client, type Service } from '../lib/supabase'
import { Avatar, Empty, Field, Modal, PageHeader, Skeleton, Tag, useToast } from '../components/ui'

const FILTERS = [['', 'الكل'], ['legal', 'محاماة'], ['accounting', 'محاسبة'], ['both', 'مشترك']] as const

export default function Clients() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const svc = params.get('s') ?? ''
  const [rows, setRows] = useState<Client[] | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const toast = useToast()

  async function load() {
    const { data, error } = await supabase.from('clients').select('*, client_services(service, status)').order('name')
    if (error) toast(error.message, 'err'); else setRows((data ?? []) as Client[])
  }
  useEffect(() => { load() }, [])

  const shown = useMemo(() => (rows ?? []).filter(c => {
    const s = c.client_services.map(x => x.service)
    const okSvc = !svc || (svc === 'both' ? s.length === 2 : s.includes(svc as Service))
    const t = q.trim()
    return okSvc && (!t || c.name.includes(t) || (c.phone ?? '').includes(t) || (c.national_id ?? '').includes(t))
  }), [rows, q, svc])

  return (
    <>
      <PageHeader icon={<IconUsers size={16} />} title="العملاء" count={rows?.length}>
        <button className="btn" onClick={() => nav('/clients/import')}><IconFileSpreadsheet size={15} />استيراد من Excel</button>
        <button className="btn btn-primary" onClick={() => setOpen(true)}><IconPlus size={15} />عميل جديد</button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="flex rounded-md bg-neutral-100 p-0.5">
          {FILTERS.map(([v, l]) => (
            <button key={v} onClick={() => setParams(v ? { s: v } : {})}
              className={`h-7 rounded px-3 text-[13px] ${svc === v ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-neutral-800'}`}>{l}</button>))}
        </div>
        <div className="relative ms-auto w-full max-w-64">
          <IconSearch size={15} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
          <input className="input ps-8" placeholder="ابحث بالاسم أو الهاتف أو الرقم القومي" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </div>
      {!rows ? <Skeleton /> : shown.length === 0 ? (
        <Empty icon={<IconUsers size={18} />} title={rows.length ? 'لا توجد نتائج' : 'لا يوجد عملاء بعد'}
          hint={rows.length ? 'جرّب كلمة بحث أخرى أو غيّر الفلتر.' : 'أضف أول عميل، وحدد إن كان عميل محاماة أو محاسبة أو الاثنين.'}
          action={!rows.length && <button className="btn btn-primary" onClick={() => setOpen(true)}><IconPlus size={15} />عميل جديد</button>} />
      ) : (
        <table className="w-full">
          <thead><tr><th className="th">الاسم</th><th className="th">الخدمات</th><th className="th">الهاتف</th><th className="th hidden md:table-cell">الرقم القومي / السجل</th><th className="th hidden lg:table-cell">البريد</th></tr></thead>
          <tbody>
            {shown.map(c => (
              <tr key={c.id} className="row" onClick={() => nav(`/clients/${c.id}`)}>
                <td className="td"><div className="flex items-center gap-2">
                  <Avatar name={c.name} size={22} square={c.client_type === 'company'} />
                  <span className="font-medium">{c.name}</span></div></td>
                <td className="td"><div className="flex gap-1">{c.client_services.map(s => <Tag key={s.service} tone={s.service}>{SERVICE_LABEL[s.service]}</Tag>)}</div></td>
                <td className="td text-neutral-600" dir="ltr" style={{ textAlign: 'right' }}>{c.phone ?? '—'}</td>
                <td className="td hidden text-neutral-600 md:table-cell">{c.national_id ?? '—'}</td>
                <td className="td hidden text-neutral-600 lg:table-cell">{c.email ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && <ClientForm onClose={() => setOpen(false)} onDone={id => { setOpen(false); toast('تمت إضافة العميل'); nav(`/clients/${id}`) }} />}
    </>
  )
}

export function ClientForm({ client, onClose, onDone }: { client?: Client; onClose: () => void; onDone: (id: string) => void }) {
  const [f, setF] = useState({
    name: client?.name ?? '', client_type: client?.client_type ?? 'individual', national_id: client?.national_id ?? '',
    phone: client?.phone ?? '', email: client?.email ?? '', address: client?.address ?? '', notes: client?.notes ?? '',
  })
  const [services, setServices] = useState<Service[]>(client ? client.client_services.map(s => s.service) : ['legal'])
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const toggle = (s: Service) => setServices(services.includes(s) ? services.filter(x => x !== s) : [...services, s])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!services.length) return toast('اختر خدمة واحدة على الأقل', 'err')
    setBusy(true)
    const row = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, (v as string).trim() || null]))
    const res = client
      ? await supabase.from('clients').update(row).eq('id', client.id).select('id').single()
      : await supabase.from('clients').insert(row).select('id').single()
    if (res.error) { setBusy(false); return toast(res.error.message, 'err') }
    const id = res.data.id as string
    const had = client?.client_services.map(s => s.service) ?? []
    const add = services.filter(s => !had.includes(s)), del = had.filter(s => !services.includes(s))
    if (add.length) { const r = await supabase.from('client_services').insert(add.map(service => ({ client_id: id, service }))); if (r.error) toast(r.error.message, 'err') }
    for (const s of del) await supabase.from('client_services').delete().eq('client_id', id).eq('service', s)
    setBusy(false); onDone(id)
  }

  const TypeBtn = ({ v, icon, l }: { v: 'individual' | 'company'; icon: React.ReactNode; l: string }) => (
    <button type="button" onClick={() => setF({ ...f, client_type: v })}
      className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border ${f.client_type === v ? 'border-ink bg-ink-soft font-medium text-ink' : 'border-line text-muted hover:bg-side'}`}>{icon}{l}</button>
  )

  return (
    <Modal title={client ? 'تعديل بيانات العميل' : 'عميل جديد'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex gap-2"><TypeBtn v="individual" icon={<IconUser size={15} />} l="فرد" /><TypeBtn v="company" icon={<IconBuilding size={15} />} l="شركة" /></div>
        <Field label={f.client_type === 'company' ? 'اسم الشركة' : 'الاسم بالكامل'}><input className="input" required autoFocus value={f.name} onChange={set('name')} /></Field>
        <div>
          <span className="label">الخدمات المقدّمة له</span>
          <div className="flex gap-2">
            {(['legal', 'accounting'] as Service[]).map(s => (
              <label key={s} className={`flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border ${services.includes(s) ? 'border-ink bg-ink-soft font-medium text-ink' : 'border-line text-muted'}`}>
                <input type="checkbox" className="accent-[#1f3a5f]" checked={services.includes(s)} onChange={() => toggle(s)} />{SERVICE_LABEL[s]}</label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">اختر الاثنين إذا كان العميل يتعامل مع قسمي المحاماة والمحاسبة.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={f.client_type === 'company' ? 'السجل التجاري / البطاقة الضريبية' : 'الرقم القومي'}><input className="input" value={f.national_id} onChange={set('national_id')} /></Field>
          <Field label="الهاتف"><input className="input text-start" dir="ltr" value={f.phone} onChange={set('phone')} /></Field>
          <Field label="البريد الإلكتروني"><input type="email" className="input text-start" dir="ltr" value={f.email} onChange={set('email')} /></Field>
          <Field label="العنوان"><input className="input" value={f.address} onChange={set('address')} /></Field>
        </div>
        <Field label="ملاحظات"><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} /></Field>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary" disabled={busy}>{client ? 'حفظ التعديلات' : 'إضافة العميل'}</button>
        </div>
      </form>
    </Modal>
  )
}
