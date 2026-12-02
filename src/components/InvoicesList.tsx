import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconPlus, IconSearch, IconFileInvoice, IconPencil, IconTrash, IconCash, IconPrinter, IconBan, IconCheck, IconArrowBackUp } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { dbMsg, n } from '../lib/accounting'
import { dueOf, invNo, invState, paidOf, METHOD, type Invoice, type Payment } from '../lib/invoices'
import { Avatar, Drawer, Empty, Skeleton, Tag, fmtDate, fmtMoney, useToast } from './ui'
import InvoiceForm from './InvoiceForm'
import PaymentForm from './PaymentForm'

const SEL = '*, clients(name, client_type), invoice_items(*), payments(amount)'

export default function InvoicesList({ clientId }: { clientId?: string }) {
  const toast = useToast()
  const [rows, setRows] = useState<Invoice[] | null>(null)
  const [filter, setFilter] = useState('open')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Invoice | 'new' | null>(null)
  const [pay, setPay] = useState<Invoice | 'free' | null>(null)
  const [view, setView] = useState<string | null>(null)

  const load = useCallback(async () => {
    let query = supabase.from('invoices').select(SEL).order('created_at', { ascending: false }).limit(500)
    if (clientId) query = query.eq('client_id', clientId)
    const { data, error } = await query
    if (error) toast(dbMsg(error.message), 'err'); else setRows((data ?? []) as Invoice[])
  }, [clientId])
  useEffect(() => { load() }, [load])

  const shown = useMemo(() => (rows ?? []).filter(i => {
    const s = invState(i).label
    const ok = filter === 'all' || (filter === 'open' && ['مستحقة', 'متأخرة', 'مدفوعة جزئيا'].includes(s))
      || (filter === 'draft' && s === 'مسودة') || (filter === 'paid' && s === 'مدفوعة') || (filter === 'late' && s === 'متأخرة')
    const t = q.trim()
    return ok && (!t || String(i.invoice_no) === t || (i.clients?.name ?? '').includes(t))
  }), [rows, filter, q])
  const totals = useMemo(() => (rows ?? []).filter(i => i.status === 'issued').reduce((s, i) => ({ due: s.due + dueOf(i), late: s.late + (invState(i).label === 'متأخرة' ? dueOf(i) : 0) }), { due: 0, late: 0 }), [rows])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="flex rounded-md bg-neutral-100 p-0.5">
          {[['open', 'غير مسددة'], ['late', 'متأخرة'], ['paid', 'مدفوعة'], ['draft', 'مسودات'], ['all', 'الكل']].map(([v, l]) => (
            <button key={v} onClick={() => setFilter(v)} className={`h-7 rounded px-3 ${filter === v ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-neutral-800'}`}>{l}</button>))}
        </div>
        {!clientId && <div className="relative w-full max-w-56">
          <IconSearch size={15} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
          <input className="input ps-8" placeholder="رقم الفاتورة أو اسم العميل" value={q} onChange={e => setQ(e.target.value)} />
        </div>}
        {rows && <span className="text-muted">المستحق: <b className="text-neutral-800 tabular-nums">{fmtMoney(totals.due)}</b>
          {totals.late > 0 && <> — منها متأخر <b className="text-red-700 tabular-nums">{fmtMoney(totals.late)}</b></>}</span>}
        <div className="ms-auto flex gap-2">
          <button className="btn" onClick={() => setPay('free')}><IconCash size={15} />تسجيل تحصيل</button>
          <button className="btn btn-primary" onClick={() => setForm('new')}><IconPlus size={15} />فاتورة جديدة</button>
        </div>
      </div>

      {!rows ? <Skeleton /> : shown.length === 0 ? (
        <Empty icon={<IconFileInvoice size={18} />} title={rows.length ? 'لا توجد فواتير في هذا الفلتر' : 'لا توجد فواتير بعد'}
          hint={rows.length ? undefined : 'أصدر أول فاتورة؛ سيُسجَّل قيدها في الدفاتر تلقائيا.'}
          action={!rows.length && <button className="btn btn-primary" onClick={() => setForm('new')}><IconPlus size={15} />فاتورة جديدة</button>} />
      ) : (
        <table className="w-full">
          <thead><tr>
            <th className="th w-16">رقم</th>{!clientId && <th className="th">العميل</th>}
            <th className="th w-28">التاريخ</th><th className="th hidden w-28 md:table-cell">الاستحقاق</th>
            <th className="th w-28">الإجمالي</th><th className="th hidden w-28 md:table-cell">المتبقي</th><th className="th w-28">الحالة</th>
          </tr></thead>
          <tbody>
            {shown.map(i => {
              const st = invState(i)
              return (
                <tr key={i.id} className="row" onClick={() => setView(i.id)}>
                  <td className="td tabular-nums text-muted">{invNo(i)}</td>
                  {!clientId && <td className="td"><span className="flex items-center gap-1.5"><Avatar name={i.clients?.name ?? '?'} size={18} square={i.clients?.client_type === 'company'} />{i.clients?.name}</span></td>}
                  <td className="td text-neutral-600">{fmtDate(i.issue_date)}</td>
                  <td className="td hidden text-neutral-600 md:table-cell">{fmtDate(i.due_date)}</td>
                  <td className="td tabular-nums">{fmtMoney(n(i.total))}</td>
                  <td className="td hidden tabular-nums md:table-cell">{i.status === 'issued' ? fmtMoney(dueOf(i)) : '—'}</td>
                  <td className="td"><Tag tone={st.tone}>{st.label}</Tag></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {form && <InvoiceForm invoice={form === 'new' ? undefined : form} clientId={clientId} onClose={() => setForm(null)}
        onDone={(id, issued) => { setForm(null); toast(issued ? 'تم إصدار الفاتورة' : 'تم حفظ المسودة'); load(); setView(id) }} />}
      {pay && <PaymentForm clientId={clientId} invoice={pay === 'free' ? undefined : pay} onClose={() => setPay(null)}
        onDone={() => { setPay(null); toast('تم تسجيل التحصيل'); load() }} />}
      {view && !form && !pay && <InvoiceView id={view} onClose={() => setView(null)} onEdit={i => setForm(i)} onPay={i => setPay(i)} onChanged={load} />}
    </div>
  )
}

function InvoiceView({ id, onClose, onEdit, onPay, onChanged }: {
  id: string; onClose: () => void; onEdit: (i: Invoice) => void; onPay: (i: Invoice) => void; onChanged: () => void
}) {
  const toast = useToast()
  const nav = useNavigate()
  const [inv, setInv] = useState<Invoice | null>(null)
  const [pays, setPays] = useState<Payment[]>([])

  async function load() {
    const [{ data }, { data: p }] = await Promise.all([
      supabase.from('invoices').select(SEL).eq('id', id).single(),
      supabase.from('payments').select('*, accounts(name)').eq('invoice_id', id).order('payment_date'),
    ])
    setInv(data as Invoice); setPays((p ?? []) as Payment[])
  }
  useEffect(() => { load() }, [id])
  if (!inv) return <Drawer title="الفاتورة" onClose={onClose}><Skeleton /></Drawer>

  const st = invState(inv)
  const draft = inv.status === 'draft', issued = inv.status === 'issued'
  async function act(fn: string, args: object, ok: string, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return
    const { error } = await supabase.rpc(fn, args)
    if (error) return toast(dbMsg(error.message), 'err')
    toast(ok); onChanged()
    if (fn === 'cancel_invoice' && draft) onClose(); else load()
  }

  return (
    <Drawer title={inv.invoice_no ? `فاتورة رقم ${invNo(inv)}` : 'مسودة فاتورة'} onClose={onClose}
      actions={<>
        {draft && <button className="btn" onClick={() => onEdit(inv)}><IconPencil size={15} />تعديل</button>}
        {draft && <button className="btn btn-primary" onClick={() => act('issue_invoice', { p_id: inv.id }, 'تم إصدار الفاتورة')}><IconCheck size={15} />إصدار</button>}
        {issued && dueOf(inv) > 0 && <button className="btn btn-primary" onClick={() => onPay(inv)}><IconCash size={15} />تحصيل</button>}
        {!draft && <a className="btn btn-icon" href={`/print/invoice/${inv.id}`} target="_blank" rel="noreferrer" title="طباعة" aria-label="طباعة"><IconPrinter size={15} /></a>}
      </>}>
      <div className="space-y-1 p-4">
        <div className="flex items-center gap-2"><Tag tone={st.tone}>{st.label}</Tag><span className="text-muted">{fmtDate(inv.issue_date)}{inv.due_date && ` — تستحق ${fmtDate(inv.due_date)}`}</span></div>
        <button className="flex items-center gap-1.5 pt-1 text-sm font-medium hover:underline" onClick={() => nav(`/clients/${inv.client_id}`)}>
          <Avatar name={inv.clients?.name ?? '?'} size={20} square={inv.clients?.client_type === 'company'} />{inv.clients?.name}</button>
      </div>
      <table className="w-full">
        <thead><tr><th className="th">البند</th><th className="th w-16">الكمية</th><th className="th w-24">السعر</th><th className="th w-28">الإجمالي</th></tr></thead>
        <tbody>{[...(inv.invoice_items ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(it => (
          <tr key={it.id}><td className="td">{it.description}</td><td className="td tabular-nums">{n(it.quantity).toLocaleString('ar-EG')}</td>
            <td className="td tabular-nums">{fmtMoney(n(it.unit_price))}</td><td className="td tabular-nums">{fmtMoney(n(it.quantity) * n(it.unit_price))}</td></tr>))}</tbody>
      </table>
      <dl className="ms-auto grid w-72 grid-cols-[1fr_auto] gap-y-1 p-4 tabular-nums">
        <dt className="text-muted">المجموع</dt><dd>{fmtMoney(n(inv.subtotal))}</dd>
        {n(inv.tax_amount) > 0 && <><dt className="text-muted">الضريبة {n(inv.tax_rate).toLocaleString('ar-EG')}٪</dt><dd>{fmtMoney(n(inv.tax_amount))}</dd></>}
        <dt className="font-semibold">الإجمالي</dt><dd className="font-semibold">{fmtMoney(n(inv.total))}</dd>
        {issued && <><dt className="text-muted">المدفوع</dt><dd>{fmtMoney(paidOf(inv))}</dd>
          <dt className="font-semibold">المتبقي</dt><dd className={`font-semibold ${dueOf(inv) > 0 ? 'text-red-700' : 'text-[#1e6b4e]'}`}>{fmtMoney(dueOf(inv))}</dd></>}
      </dl>
      {inv.notes && <p className="whitespace-pre-line px-4 pb-2 text-muted">{inv.notes}</p>}

      {pays.length > 0 && <div className="p-4">
        <h3 className="mb-2 font-medium">التحصيلات</h3>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {pays.map(p => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-24 text-muted">{fmtDate(p.payment_date)}</span>
              <span className="flex-1">{METHOD[p.method]} — {p.accounts?.name}{p.reference && <span className="text-muted"> ({p.reference})</span>}</span>
              <span className="tabular-nums font-medium">{fmtMoney(n(p.amount))}</span>
              <button className="btn btn-ghost btn-icon" title="إلغاء التحصيل" aria-label="إلغاء التحصيل"
                onClick={() => act('cancel_payment', { p_id: p.id }, 'تم إلغاء التحصيل', `إلغاء تحصيل ${fmtMoney(n(p.amount))}؟ سيُسجَّل قيد عكسي.`)}><IconArrowBackUp size={15} /></button>
            </li>))}
        </ul>
      </div>}

      <div className="flex gap-2 p-4">
        {draft && <button className="btn border-red-200 text-red-700 hover:bg-red-50" onClick={() => act('cancel_invoice', { p_id: inv.id }, 'تم حذف المسودة', 'حذف مسودة الفاتورة؟')}><IconTrash size={15} />حذف المسودة</button>}
        {issued && <button className="btn border-red-200 text-red-700 hover:bg-red-50" onClick={() => act('cancel_invoice', { p_id: inv.id }, 'تم إلغاء الفاتورة', 'إلغاء الفاتورة؟ سيُسجَّل قيد عكسي لقيدها. لا يمكن التراجع.')}><IconBan size={15} />إلغاء الفاتورة</button>}
      </div>
    </Drawer>
  )
}
