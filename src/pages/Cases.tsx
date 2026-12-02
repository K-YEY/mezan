import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconGavel, IconPlus, IconSearch } from '@tabler/icons-react'
import { supabase, CASE_STATUS, type CaseRow } from '../lib/supabase'
import { Avatar, Empty, Field, Modal, PageHeader, Skeleton, Tag, fmtDate, useToast } from '../components/ui'

export default function Cases() {
  const nav = useNavigate()
  const toast = useToast()
  const [rows, setRows] = useState<CaseRow[] | null>(null)
  const [status, setStatus] = useState('open')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<CaseRow | 'new' | null>(null)

  async function load() {
    const { data, error } = await supabase.from('cases').select('*, clients(name)').order('next_session', { nullsFirst: false })
    if (error) toast(error.message, 'err'); else setRows((data ?? []) as CaseRow[])
  }
  useEffect(() => { load() }, [])

  const shown = useMemo(() => (rows ?? []).filter(k => (!status || k.status === status) &&
    (!q.trim() || [k.title, k.case_number, k.court, k.opponent, k.clients?.name].some(v => (v ?? '').includes(q.trim())))), [rows, status, q])
  const today = new Date().toISOString().slice(0, 10)

  return (
    <>
      <PageHeader icon={<IconGavel size={16} />} title="القضايا" count={rows?.length}>
        <button className="btn btn-primary" onClick={() => setForm('new')}><IconPlus size={15} />قضية جديدة</button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="flex rounded-md bg-neutral-100 p-0.5">
          {[['open', 'مفتوحة'], ['closed', 'مغلقة'], ['archived', 'مؤرشفة'], ['', 'الكل']].map(([v, l]) => (
            <button key={v} onClick={() => setStatus(v)} className={`h-7 rounded px-3 ${status === v ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-neutral-800'}`}>{l}</button>))}
        </div>
        <div className="relative ms-auto w-full max-w-64">
          <IconSearch size={15} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
          <input className="input ps-8" placeholder="ابحث برقم القضية أو المحكمة أو الخصم" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </div>
      {!rows ? <Skeleton /> : shown.length === 0 ? (
        <Empty icon={<IconGavel size={18} />} title={rows.length ? 'لا توجد قضايا مطابقة' : 'لا توجد قضايا بعد'}
          hint={rows.length ? undefined : 'أضف قضية واربطها بعميل من عملاء المحاماة.'} />
      ) : (
        <table className="w-full">
          <thead><tr><th className="th">القضية</th><th className="th">العميل</th><th className="th hidden md:table-cell">الرقم</th><th className="th hidden md:table-cell">المحكمة</th><th className="th hidden lg:table-cell">الخصم</th><th className="th">الحالة</th><th className="th">الجلسة القادمة</th></tr></thead>
          <tbody>
            {shown.map(k => (
              <tr key={k.id} className="row" onClick={() => setForm(k)}>
                <td className="td font-medium">{k.title}</td>
                <td className="td"><button className="flex items-center gap-1.5 hover:underline" onClick={e => { e.stopPropagation(); nav(`/clients/${k.client_id}`) }}>
                  <Avatar name={k.clients?.name ?? '?'} size={18} />{k.clients?.name}</button></td>
                <td className="td hidden text-neutral-600 md:table-cell">{k.case_number ?? '—'}</td>
                <td className="td hidden text-neutral-600 md:table-cell">{k.court ?? '—'}</td>
                <td className="td hidden text-neutral-600 lg:table-cell">{k.opponent ?? '—'}</td>
                <td className="td"><Tag tone={k.status}>{CASE_STATUS[k.status]}</Tag></td>
                <td className={`td ${k.next_session && k.next_session >= today ? 'font-medium text-ink' : 'text-muted'}`}>{fmtDate(k.next_session)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {form && <CaseForm row={form === 'new' ? undefined : form} onClose={() => setForm(null)}
        onDone={() => { toast(form === 'new' ? 'تمت إضافة القضية' : 'تم حفظ القضية'); setForm(null); load() }} />}
    </>
  )
}

export function CaseForm({ row, clientId, onClose, onDone }: { row?: CaseRow; clientId?: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [f, setF] = useState({
    client_id: row?.client_id ?? clientId ?? '', title: row?.title ?? '', case_number: row?.case_number ?? '', court: row?.court ?? '',
    opponent: row?.opponent ?? '', next_session: row?.next_session ?? '', status: row?.status ?? 'open',
  })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  useEffect(() => {
    if (clientId || row) return
    supabase.from('clients').select('id, name, client_services!inner(service)').eq('client_services.service', 'legal').order('name')
      .then(({ data }) => setClients((data ?? []) as { id: string; name: string }[]))
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true)
    const v = { ...f, title: f.title.trim(), case_number: f.case_number || null, court: f.court || null, opponent: f.opponent || null, next_session: f.next_session || null }
    const { error } = row ? await supabase.from('cases').update(v).eq('id', row.id) : await supabase.from('cases').insert(v)
    setBusy(false)
    if (error) return toast(error.message, 'err')
    onDone()
  }

  return (
    <Modal title={row ? 'تعديل القضية' : 'قضية جديدة'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {!clientId && !row && (
          <Field label="العميل"><select className="input" required value={f.client_id} onChange={set('client_id')}>
            <option value="">اختر من عملاء المحاماة</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        )}
        <Field label="موضوع القضية"><input className="input" required autoFocus value={f.title} onChange={set('title')} placeholder="مثال: دعوى صحة توقيع" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="رقم القضية"><input className="input" value={f.case_number} onChange={set('case_number')} placeholder="1234 لسنة 2026" /></Field>
          <Field label="المحكمة"><input className="input" value={f.court} onChange={set('court')} /></Field>
          <Field label="الخصم"><input className="input" value={f.opponent} onChange={set('opponent')} /></Field>
          <Field label="الجلسة القادمة"><input type="date" className="input" value={f.next_session} onChange={set('next_session')} /></Field>
          {row && <Field label="الحالة"><select className="input" value={f.status} onChange={set('status')}>
            {Object.entries(CASE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary" disabled={busy}>{row ? 'حفظ القضية' : 'إضافة القضية'}</button>
        </div>
      </form>
    </Modal>
  )
}
