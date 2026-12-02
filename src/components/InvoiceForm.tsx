import { useEffect, useState, type FormEvent } from 'react'
import { IconPlus, IconTrash, IconLoader2 } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { loadAccounts, n, dbMsg, type Account } from '../lib/accounting'
import type { Invoice, InvoiceItem } from '../lib/invoices'
import { Field, Modal, fmtMoney, useToast } from './ui'

const REV_CODE = { legal: '4000', accounting: '4100' } as const

export default function InvoiceForm({ invoice, clientId, onClose, onDone }: {
  invoice?: Invoice; clientId?: string; onClose: () => void; onDone: (id: string, issued: boolean) => void
}) {
  const toast = useToast()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [clients, setClients] = useState<{ id: string; name: string; client_type: string; client_services: { service: string }[] }[]>([])
  const [cases, setCases] = useState<{ id: string; title: string }[]>([])
  const today = new Date().toISOString().slice(0, 10)
  const plus = (d: string, days: number) => new Date(new Date(d).getTime() + days * 864e5).toISOString().slice(0, 10)

  const [client, setClient] = useState(invoice?.client_id ?? clientId ?? '')
  const [service, setService] = useState<'legal' | 'accounting'>(invoice?.service ?? 'legal')
  const [issue, setIssue] = useState(invoice?.issue_date ?? today)
  const [due, setDue] = useState(invoice?.due_date ?? plus(today, 14))
  const [caseId, setCaseId] = useState(invoice?.case_id ?? '')
  const [tax, setTax] = useState(String(invoice ? n(invoice.tax_rate) : 0))
  const [notes, setNotes] = useState(invoice?.notes ?? '')
  const [items, setItems] = useState<InvoiceItem[]>(invoice?.invoice_items?.length
    ? [...invoice.invoice_items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(i => ({ description: i.description, quantity: n(i.quantity), unit_price: n(i.unit_price), account_id: i.account_id }))
    : [{ description: '', quantity: 1, unit_price: 0, account_id: '' }])
  const [busy, setBusy] = useState<'' | 'draft' | 'issue'>('')

  const revenue = accounts.filter(a => a.type === 'revenue')
  const defaultRev = (s: 'legal' | 'accounting') => accounts.find(a => a.code === REV_CODE[s])?.id ?? revenue[0]?.id ?? ''

  useEffect(() => {
    loadAccounts().then(setAccounts)
    supabase.from('clients').select('id, name, client_type, client_services(service)').order('name').then(({ data }) => setClients((data ?? []) as typeof clients))
  }, [])
  // أول ما الحسابات توصل: املأ حساب الإيراد الافتراضي للبنود الفاضية
  useEffect(() => { if (accounts.length) setItems(its => its.map(i => i.account_id ? i : { ...i, account_id: defaultRev(service) })) }, [accounts])
  // لما العميل يتغير: اختار الخدمة تلقائيا لو عنده خدمة واحدة، وحمّل قضاياه
  useEffect(() => {
    if (!client) { setCases([]); return }
    const c = clients.find(x => x.id === client)
    if (!invoice && c?.client_services.length === 1) changeService(c.client_services[0].service as 'legal' | 'accounting')
    supabase.from('cases').select('id, title').eq('client_id', client).then(({ data }) => setCases(data ?? []))
  }, [client, clients])

  function changeService(s: 'legal' | 'accounting') {
    const old = defaultRev(service), nu = defaultRev(s)
    setService(s); setItems(its => its.map(i => (i.account_id === old || !i.account_id ? { ...i, account_id: nu } : i)))
  }
  const setItem = (k: number, p: Partial<InvoiceItem>) => setItems(its => its.map((i, j) => j === k ? { ...i, ...p } : i))

  const lineTotal = (i: InvoiceItem) => Math.round(n(i.quantity) * n(i.unit_price) * 100) / 100
  const sub = Math.round(items.reduce((s, i) => s + lineTotal(i), 0) * 100) / 100
  const taxAmt = Math.round(sub * n(tax)) / 100
  const total = sub + taxAmt

  async function save(issueIt: boolean) {
    if (!client) return toast('اختر العميل', 'err')
    const valid = items.filter(i => i.description.trim() && n(i.quantity) > 0)
    if (!valid.length) return toast('أضف بندا واحدا على الأقل بوصف', 'err')
    if (issueIt && total <= 0) return toast('إجمالي الفاتورة صفر', 'err')
    setBusy(issueIt ? 'issue' : 'draft')
    const { data: id, error } = await supabase.rpc('save_invoice', {
      p_id: invoice?.id ?? null, p_client: client, p_service: service, p_issue: issue, p_due: due || null,
      p_tax_rate: n(tax), p_notes: notes.trim() || null, p_case: caseId || null,
      p_items: valid.map(i => ({ description: i.description.trim(), quantity: n(i.quantity), unit_price: n(i.unit_price), account_id: i.account_id || defaultRev(service) })),
    })
    if (error) { setBusy(''); return toast(dbMsg(error.message), 'err') }
    if (issueIt) {
      const r = await supabase.rpc('issue_invoice', { p_id: id })
      if (r.error) { setBusy(''); toast('حُفظت كمسودة، لكن تعذّر الإصدار: ' + dbMsg(r.error.message), 'err'); return onDone(id as string, false) }
    }
    setBusy(''); onDone(id as string, issueIt)
  }

  return (
    <Modal title={invoice ? 'تعديل مسودة الفاتورة' : 'فاتورة جديدة'} onClose={busy ? () => {} : onClose} wide>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(true) }} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2">
            <Field label="العميل"><select className="input" required value={client} onChange={e => setClient(e.target.value)} disabled={!!clientId}>
              <option value="">اختر العميل</option>
              {(['company', 'individual'] as const).map(t => {
                const list = clients.filter(c => c.client_type === t)
                return list.length > 0 && <optgroup key={t} label={t === 'company' ? 'الشركات' : 'الأفراد'}>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              })}
            </select></Field>
          </div>
          <Field label="الخدمة"><select className="input" value={service} onChange={e => changeService(e.target.value as 'legal' | 'accounting')}>
            <option value="legal">أتعاب محاماة</option><option value="accounting">خدمات محاسبة</option></select></Field>
          <Field label="القضية (اختياري)"><select className="input" value={caseId} onChange={e => setCaseId(e.target.value)} disabled={!cases.length}>
            <option value="">—</option>{cases.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field>
          <Field label="تاريخ الإصدار"><input type="date" className="input" required value={issue} onChange={e => setIssue(e.target.value)} /></Field>
          <Field label="تاريخ الاستحقاق"><input type="date" className="input" value={due} min={issue} onChange={e => setDue(e.target.value)} /></Field>
          <Field label="ضريبة القيمة المضافة"><select className="input" value={tax} onChange={e => setTax(e.target.value)}>
            <option value="0">بدون ضريبة</option><option value="14">14٪</option>
            {!['0', '14'].includes(tax) && <option value={tax}>{tax}٪</option>}</select></Field>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[620px]">
            <thead><tr><th className="th">البند</th><th className="th w-20">الكمية</th><th className="th w-28">السعر</th><th className="th w-40">حساب الإيراد</th><th className="th w-28">الإجمالي</th><th className="th w-8" /></tr></thead>
            <tbody>
              {items.map((it, k) => (
                <tr key={k}>
                  <td className="border-b border-line/70 p-1"><input className="input border-transparent hover:border-line" placeholder="مثال: أتعاب رفع دعوى" value={it.description} onChange={e => setItem(k, { description: e.target.value })} aria-label="وصف البند" /></td>
                  <td className="border-b border-line/70 p-1"><input type="number" min="0.01" step="0.01" dir="ltr" className="input border-transparent text-start hover:border-line" value={it.quantity || ''} onChange={e => setItem(k, { quantity: n(e.target.value) })} aria-label="الكمية" /></td>
                  <td className="border-b border-line/70 p-1"><input type="number" min="0" step="0.01" dir="ltr" className="input border-transparent text-start hover:border-line" value={it.unit_price || ''} onChange={e => setItem(k, { unit_price: n(e.target.value) })} aria-label="السعر" /></td>
                  <td className="border-b border-line/70 p-1"><select className="input border-transparent hover:border-line" value={it.account_id} onChange={e => setItem(k, { account_id: e.target.value })} aria-label="حساب الإيراد">
                    {revenue.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                  <td className="border-b border-line/70 px-3 tabular-nums">{fmtMoney(lineTotal(it))}</td>
                  <td className="border-b border-line/70 p-1">{items.length > 1 && <button type="button" className="btn btn-ghost btn-icon" aria-label="حذف البند" onClick={() => setItems(items.filter((_, j) => j !== k))}><IconTrash size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-start justify-between gap-4 bg-side px-3 py-2">
            <button type="button" className="btn btn-ghost h-7" onClick={() => setItems([...items, { description: '', quantity: 1, unit_price: 0, account_id: defaultRev(service) }])}><IconPlus size={14} />بند</button>
            <dl className="grid grid-cols-[auto_8rem] gap-x-6 gap-y-1 tabular-nums">
              <dt className="text-muted">المجموع</dt><dd>{fmtMoney(sub)}</dd>
              {taxAmt > 0 && <><dt className="text-muted">الضريبة {n(tax).toLocaleString('ar-EG')}٪</dt><dd>{fmtMoney(taxAmt)}</dd></>}
              <dt className="font-semibold">الإجمالي</dt><dd className="font-semibold">{fmtMoney(total)}</dd>
            </dl>
          </div>
        </div>

        <Field label="ملاحظات تظهر في الفاتورة"><textarea className="input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></Field>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="me-auto text-xs text-muted">الإصدار يسجّل قيدا تلقائيا: من حـ/ العملاء إلى حـ/ الإيرادات{taxAmt > 0 ? ' والضرائب المستحقة' : ''}.</p>
          <button type="button" className="btn" onClick={onClose} disabled={!!busy}>إلغاء</button>
          <button type="button" className="btn" onClick={() => save(false)} disabled={!!busy}>{busy === 'draft' && <IconLoader2 size={15} className="animate-spin" />}حفظ كمسودة</button>
          <button className="btn btn-primary" disabled={!!busy}>{busy === 'issue' && <IconLoader2 size={15} className="animate-spin" />}إصدار الفاتورة</button>
        </div>
      </form>
    </Modal>
  )
}
