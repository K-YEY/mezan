import { useEffect, useState } from 'react'
import { IconPrinter, IconReceipt } from '@tabler/icons-react'
import { loadStatement, todayISO, type Statement } from '../lib/statement'
import { Empty, Skeleton, fmtDate, fmtMoney, useToast } from './ui'

export default function ClientStatement({ clientId }: { clientId: string }) {
  const toast = useToast()
  const [from, setFrom] = useState('2000-01-01')
  const [to, setTo] = useState(todayISO())
  const [st, setSt] = useState<Statement | null>(null)

  useEffect(() => {
    setSt(null)
    loadStatement(clientId, from, to).then(setSt).catch(e => toast(e.message, 'err'))
  }, [clientId, from, to])

  const bal = (v: number) => <span className={v > 0 ? 'text-red-700' : v < 0 ? 'text-[#1e6b4e]' : ''}>{fmtMoney(Math.abs(v))} {v > 0 ? 'عليه' : v < 0 ? 'له' : ''}</span>

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-2">
        <label><span className="label">من</span><input type="date" className="input" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label><span className="label">إلى</span><input type="date" className="input" value={to} onChange={e => setTo(e.target.value)} /></label>
        <div className="flex gap-1 pb-0.5">
          <button className="btn btn-ghost h-7" onClick={() => setFrom('2000-01-01')}>من البداية</button>
          <button className="btn btn-ghost h-7" onClick={() => setFrom(`${new Date().getFullYear()}-01-01`)}>هذا العام</button>
        </div>
        {st && <div className="ms-auto text-sm">الرصيد: <b className="tabular-nums">{bal(st.closing)}</b></div>}
        <a className="btn" href={`/print/statement/${clientId}?from=${from}&to=${to}`} target="_blank" rel="noreferrer"><IconPrinter size={15} />طباعة</a>
      </div>
      {!st ? <Skeleton /> : st.rows.length === 0 && st.opening === 0 ? (
        <Empty icon={<IconReceipt size={18} />} title="لا توجد حركة على حساب العميل" hint="الفواتير الصادرة والتحصيلات تظهر هنا تلقائيا." />
      ) : <StatementTable st={st} from={from} />}
    </div>
  )
}

export function StatementTable({ st, from }: { st: Statement; from: string }) {
  const bal = (v: number) => `${fmtMoney(Math.abs(v))}${v > 0 ? ' م' : v < 0 ? ' د' : ''}`
  return (
    <table className="w-full">
      <thead><tr>
        <th className="th w-28">التاريخ</th><th className="th w-16">قيد</th><th className="th">البيان</th>
        <th className="th w-28">مدين (عليه)</th><th className="th w-28">دائن (له)</th><th className="th w-32">الرصيد</th>
      </tr></thead>
      <tbody>
        <tr className="bg-side/60"><td className="td" colSpan={5}>رصيد سابق حتى {fmtDate(from)}</td><td className="td tabular-nums font-medium">{bal(st.opening)}</td></tr>
        {st.rows.map(r => (
          <tr key={r.id}>
            <td className="td text-neutral-600">{fmtDate(r.date)}</td>
            <td className="td tabular-nums text-muted">{r.entry_no.toLocaleString('ar-EG')}</td>
            <td className="td">{r.description}</td>
            <td className="td tabular-nums">{r.debit ? fmtMoney(r.debit) : ''}</td>
            <td className="td tabular-nums">{r.credit ? fmtMoney(r.credit) : ''}</td>
            <td className="td tabular-nums">{bal(r.balance)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot><tr className="bg-side font-semibold tabular-nums">
        <td className="px-3 py-2" colSpan={3}>الإجمالي والرصيد الختامي</td>
        <td className="px-3 py-2">{fmtMoney(st.debit)}</td><td className="px-3 py-2">{fmtMoney(st.credit)}</td><td className="px-3 py-2">{bal(st.closing)}</td>
      </tr></tfoot>
    </table>
  )
}
