import { useEffect, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { IconPrinter } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { n } from '../lib/accounting'
import { dueOf, invNo, loadOffice, paidOf, tafqeet, type Invoice, type Office } from '../lib/invoices'
import { loadStatement, todayISO, type Statement } from '../lib/statement'
import { StatementTable } from '../components/ClientStatement'
import { Logo, Skeleton, fmtDate, fmtMoney } from '../components/ui'

// ورقة A4 قابلة للطباعة، خارج إطار التطبيق
function Sheet({ office, title, meta, children }: { office: Office | null; title: string; meta: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-full bg-neutral-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-3 flex max-w-[210mm] justify-end print:hidden">
        <button className="btn btn-primary" onClick={() => window.print()}><IconPrinter size={15} />طباعة أو حفظ PDF</button>
      </div>
      <article className="mx-auto min-h-[297mm] max-w-[210mm] bg-white p-[14mm] shadow-sm print:min-h-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between border-b-2 border-ink pb-4">
          <div className="flex items-start gap-3">
            <Logo size={44} />
            <div><div className="text-lg font-bold text-ink">{office?.name}</div>
              <div className="text-xs leading-relaxed text-muted">{[office?.address, office?.phone, office?.email].filter(Boolean).join(' — ')}
                {office?.tax_no && <div>رقم التسجيل الضريبي: {office.tax_no}</div>}</div></div>
          </div>
          <div className="text-end"><h1 className="text-xl font-bold">{title}</h1><div className="mt-1 text-xs leading-relaxed text-muted">{meta}</div></div>
        </header>
        {children}
        {office?.invoice_footer && <footer className="mt-10 border-t border-line pt-3 text-center text-xs text-muted">{office.invoice_footer}</footer>}
      </article>
    </div>
  )
}

export function PrintInvoice() {
  const { id } = useParams()
  const [inv, setInv] = useState<Invoice | null>(null)
  const [office, setOffice] = useState<Office | null>(null)
  useEffect(() => {
    loadOffice().then(setOffice)
    supabase.from('invoices').select('*, clients(name, client_type, phone, address, national_id, email), invoice_items(*), payments(amount)').eq('id', id!).single()
      .then(({ data }) => { setInv(data as Invoice); document.title = `فاتورة ${(data as Invoice)?.invoice_no ?? ''}` })
  }, [id])
  if (!inv || !office) return <Skeleton />
  const c = inv.clients
  return (
    <Sheet office={office} title={inv.status === 'cancelled' ? 'فاتورة (ملغاة)' : n(inv.tax_amount) > 0 ? 'فاتورة ضريبية' : 'فاتورة'}
      meta={<>رقم <b className="text-neutral-900">{invNo(inv)}</b><br />التاريخ {fmtDate(inv.issue_date)}{inv.due_date && <><br />الاستحقاق {fmtDate(inv.due_date)}</>}</>}>
      <section className="my-6 rounded-lg bg-side p-4">
        <div className="text-xs text-muted">فاتورة إلى</div>
        <div className="text-base font-semibold">{c?.name}</div>
        <div className="text-xs text-muted">{[c?.national_id && (c.client_type === 'company' ? `سجل تجاري: ${c.national_id}` : `رقم قومي: ${c.national_id}`), c?.phone, c?.address].filter(Boolean).join(' — ')}</div>
      </section>
      <table className="w-full">
        <thead><tr className="border-b-2 border-neutral-300 text-xs text-muted">
          <th className="py-2 text-start font-medium">#</th><th className="py-2 text-start font-medium">البند</th>
          <th className="py-2 text-start font-medium">الكمية</th><th className="py-2 text-start font-medium">السعر</th><th className="py-2 text-end font-medium">الإجمالي</th></tr></thead>
        <tbody>{[...(inv.invoice_items ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((it, k) => (
          <tr key={it.id} className="border-b border-line">
            <td className="py-2.5 text-muted">{(k + 1).toLocaleString('ar-EG')}</td><td className="py-2.5">{it.description}</td>
            <td className="py-2.5 tabular-nums">{n(it.quantity).toLocaleString('ar-EG')}</td><td className="py-2.5 tabular-nums">{fmtMoney(n(it.unit_price))}</td>
            <td className="py-2.5 text-end tabular-nums">{fmtMoney(n(it.quantity) * n(it.unit_price))}</td></tr>))}</tbody>
      </table>
      <div className="mt-4 flex justify-between gap-8">
        <p className="max-w-[55%] pt-1 text-xs text-muted">{tafqeet(n(inv.total))}</p>
        <dl className="grid w-64 grid-cols-[1fr_auto] gap-y-1.5 tabular-nums">
          <dt className="text-muted">المجموع</dt><dd>{fmtMoney(n(inv.subtotal))}</dd>
          {n(inv.tax_amount) > 0 && <><dt className="text-muted">ضريبة القيمة المضافة {n(inv.tax_rate).toLocaleString('ar-EG')}٪</dt><dd>{fmtMoney(n(inv.tax_amount))}</dd></>}
          <dt className="border-t border-neutral-300 pt-1.5 font-bold">الإجمالي (ج.م)</dt><dd className="border-t border-neutral-300 pt-1.5 font-bold">{fmtMoney(n(inv.total))}</dd>
          {paidOf(inv) > 0 && <><dt className="text-muted">المدفوع</dt><dd>{fmtMoney(paidOf(inv))}</dd><dt className="font-semibold">المتبقي</dt><dd className="font-semibold">{fmtMoney(dueOf(inv))}</dd></>}
        </dl>
      </div>
      {inv.notes && <p className="mt-8 whitespace-pre-line text-sm">{inv.notes}</p>}
    </Sheet>
  )
}

export function PrintStatement() {
  const { id } = useParams()
  const [p] = useSearchParams()
  const from = p.get('from') ?? '2000-01-01', to = p.get('to') ?? todayISO()
  const [office, setOffice] = useState<Office | null>(null)
  const [client, setClient] = useState<{ name: string } | null>(null)
  const [st, setSt] = useState<Statement | null>(null)
  useEffect(() => {
    loadOffice().then(setOffice)
    supabase.from('clients').select('name').eq('id', id!).single().then(({ data }) => { setClient(data); document.title = `كشف حساب ${data?.name ?? ''}` })
    loadStatement(id!, from, to).then(setSt)
  }, [id, from, to])
  if (!office || !st || !client) return <Skeleton />
  return (
    <Sheet office={office} title="كشف حساب عميل" meta={<>{client.name}<br />من {fmtDate(from === '2000-01-01' ? null : from)} إلى {fmtDate(to)}</>}>
      <div className="my-6"><StatementTable st={st} from={from} /></div>
      <p className="text-sm">الرصيد المستحق في {fmtDate(to)}: <b>{fmtMoney(Math.abs(st.closing))} ج.م {st.closing > 0 ? 'على العميل' : st.closing < 0 ? 'للعميل' : ''}</b></p>
      <p className="mt-1 text-xs text-muted">م = مدين (مستحق على العميل) — د = دائن (رصيد لصالح العميل)</p>
    </Sheet>
  )
}
