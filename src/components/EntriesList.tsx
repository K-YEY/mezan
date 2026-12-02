import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconPlus, IconSearch, IconNotebook, IconPencil, IconTrash, IconArrowBackUp, IconCheck } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { sum, n, dbMsg, type Entry } from '../lib/accounting'
import { Avatar, Drawer, Empty, Skeleton, Tag, fmtDate, fmtMoney, useToast } from './ui'
import EntryForm from './EntryForm'

const SEL = '*, clients(name, client_type), journal_lines(id, account_id, debit, credit, memo, accounts(code, name))'

export default function EntriesList({ clientId }: { clientId?: string }) {
  const toast = useToast()
  const [rows, setRows] = useState<Entry[] | null>(null)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Entry | 'new' | null>(null)
  const [view, setView] = useState<Entry | null>(null)

  const load = useCallback(async () => {
    let query = supabase.from('journal_entries').select(SEL).order('entry_date', { ascending: false }).order('entry_no', { ascending: false }).limit(500)
    if (clientId) query = query.eq('client_id', clientId)
    const { data, error } = await query
    if (error) toast(dbMsg(error.message), 'err'); else setRows((data ?? []) as Entry[])
  }, [clientId])
  useEffect(() => { load() }, [load])

  const shown = useMemo(() => (rows ?? []).filter(e => (!status || e.status === status) &&
    (!q.trim() || e.description.includes(q.trim()) || String(e.entry_no) === q.trim() || (e.clients?.name ?? '').includes(q.trim()))), [rows, status, q])

  async function refreshView(id: string) {
    await load()
    const { data } = await supabase.from('journal_entries').select(SEL).eq('id', id).single()
    setView(data as Entry)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="flex rounded-md bg-neutral-100 p-0.5">
          {[['', 'الكل'], ['posted', 'مرحّلة'], ['draft', 'مسودات']].map(([v, l]) => (
            <button key={v} onClick={() => setStatus(v)} className={`h-7 rounded px-3 ${status === v ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-neutral-800'}`}>{l}</button>))}
        </div>
        <div className="relative w-full max-w-64">
          <IconSearch size={15} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
          <input className="input ps-8" placeholder="ابحث بالبيان أو رقم القيد" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <button className="btn btn-primary ms-auto" onClick={() => setForm('new')}><IconPlus size={15} />قيد جديد</button>
      </div>

      {!rows ? <Skeleton /> : shown.length === 0 ? (
        <Empty icon={<IconNotebook size={18} />} title={rows.length ? 'لا توجد قيود مطابقة' : 'لا توجد قيود بعد'}
          hint={rows.length ? undefined : 'سجّل أول قيد: مثلا تحصيل أتعاب، من حـ/ الصندوق إلى حـ/ إيرادات أتعاب.'}
          action={!rows.length && <button className="btn btn-primary" onClick={() => setForm('new')}><IconPlus size={15} />قيد جديد</button>} />
      ) : (
        <table className="w-full">
          <thead><tr>
            <th className="th w-16">رقم</th><th className="th w-28">التاريخ</th><th className="th">البيان</th>
            {!clientId && <th className="th hidden md:table-cell">العميل</th>}
            <th className="th w-32">المبلغ</th><th className="th w-24">الحالة</th>
          </tr></thead>
          <tbody>
            {shown.map(e => (
              <tr key={e.id} className="row" onClick={() => setView(e)}>
                <td className="td tabular-nums text-muted">{e.entry_no.toLocaleString('ar-EG')}</td>
                <td className="td text-neutral-600">{fmtDate(e.entry_date)}</td>
                <td className="td"><div className="font-medium">{e.description}</div>
                  <div className="truncate text-xs text-muted">{e.journal_lines.map(l => l.accounts?.name).filter(Boolean).join('، ')}</div></td>
                {!clientId && <td className="td hidden md:table-cell">{e.clients
                  ? <span className="flex items-center gap-1.5"><Avatar name={e.clients.name} size={18} square={e.clients.client_type === 'company'} />{e.clients.name}</span> : <span className="text-muted">—</span>}</td>}
                <td className="td tabular-nums">{fmtMoney(sum(e.journal_lines, 'debit'))}</td>
                <td className="td">{e.status === 'posted' ? <Tag tone="open">مرحّل</Tag> : <Tag tone="archived">مسودة</Tag>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {form && <EntryForm entry={form === 'new' ? undefined : form} clientId={clientId} onClose={() => setForm(null)}
        onDone={(id, posted) => { setForm(null); toast(posted ? 'تم ترحيل القيد' : 'تم حفظ المسودة'); refreshView(id) }} />}
      {view && !form && <EntryView entry={view} onClose={() => setView(null)} onEdit={() => setForm(view)} onChanged={refreshView}
        onDeleted={() => { setView(null); toast('تم حذف المسودة'); load() }} />}
    </div>
  )
}

function EntryView({ entry: e, onClose, onEdit, onChanged, onDeleted }: {
  entry: Entry; onClose: () => void; onEdit: () => void; onChanged: (id: string) => void; onDeleted: () => void
}) {
  const toast = useToast()
  const nav = useNavigate()
  const D = sum(e.journal_lines, 'debit'), C = sum(e.journal_lines, 'credit')
  const draft = e.status === 'draft'

  async function post() {
    if (D !== C || D === 0) return toast('القيد غير متوازن. عدّله أولا.', 'err')
    const { error } = await supabase.from('journal_entries').update({ status: 'posted' }).eq('id', e.id)
    if (error) return toast(dbMsg(error.message), 'err')
    toast('تم ترحيل القيد'); onChanged(e.id)
  }
  async function remove() {
    if (!confirm('حذف المسودة نهائيا؟')) return
    const { error } = await supabase.from('journal_entries').delete().eq('id', e.id)
    if (error) return toast(dbMsg(error.message), 'err')
    onDeleted()
  }
  async function reverse() {
    if (!confirm(`سيُنشأ قيد جديد مرحّل يعكس القيد رقم ${e.entry_no} بتاريخ اليوم. متابعة؟`)) return
    const { data, error } = await supabase.rpc('reverse_journal_entry', { p_id: e.id })
    if (error) return toast(dbMsg(error.message), 'err')
    toast('تم إنشاء القيد العكسي'); onChanged(data as string)
  }

  return (
    <Drawer title={`قيد رقم ${e.entry_no.toLocaleString('ar-EG')}`} onClose={onClose}
      actions={draft ? <>
        <button className="btn" onClick={onEdit}><IconPencil size={15} />تعديل</button>
        <button className="btn btn-primary" onClick={post}><IconCheck size={15} />ترحيل</button>
      </> : <button className="btn" onClick={reverse}><IconArrowBackUp size={15} />عكس القيد</button>}>
      <div className="space-y-1 p-4">
        <div className="flex items-center gap-2">
          {draft ? <Tag tone="archived">مسودة</Tag> : <Tag tone="open">مرحّل</Tag>}
          <span className="text-muted">{fmtDate(e.entry_date)}</span>
        </div>
        <p className="pt-1 text-sm font-medium">{e.description}</p>
        {e.clients && <button className="flex items-center gap-1.5 text-muted hover:underline" onClick={() => nav(`/clients/${e.client_id}`)}>
          <Avatar name={e.clients.name} size={18} square={e.clients.client_type === 'company'} />{e.clients.name}</button>}
      </div>
      <table className="w-full">
        <thead><tr><th className="th">الحساب</th><th className="th w-28">مدين</th><th className="th w-28">دائن</th></tr></thead>
        <tbody>
          {e.journal_lines.slice().sort((a, b) => n(b.debit) - n(a.debit)).map(l => (
            <tr key={l.id}>
              <td className={`td ${n(l.credit) ? 'ps-8' : ''}`}><div>{n(l.credit) ? 'إلى ' : 'من '}حـ/ {l.accounts?.name} <span className="text-xs text-muted" dir="ltr">{l.accounts?.code}</span></div>
                {l.memo && <div className="text-xs text-muted">{l.memo}</div>}</td>
              <td className="td tabular-nums">{n(l.debit) ? fmtMoney(n(l.debit)) : ''}</td>
              <td className="td tabular-nums">{n(l.credit) ? fmtMoney(n(l.credit)) : ''}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="bg-side font-semibold tabular-nums"><td className="px-3 py-2">الإجمالي</td><td className="px-3 py-2">{fmtMoney(D)}</td><td className="px-3 py-2">{fmtMoney(C)}</td></tr></tfoot>
      </table>
      {e.reverses_id && <p className="p-4 text-xs text-muted">هذا قيد عكسي لقيد سابق.</p>}
      {draft && <div className="p-4"><button className="btn border-red-200 text-red-700 hover:bg-red-50" onClick={remove}><IconTrash size={15} />حذف المسودة</button></div>}
    </Drawer>
  )
}
