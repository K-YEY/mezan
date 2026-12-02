import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { IconBook2 } from '@tabler/icons-react'
import { supabase } from '../../lib/supabase'
import { loadAccounts, n, debitNature, dbMsg, type Account } from '../../lib/accounting'
import { Empty, Skeleton, fmtDate, fmtMoney, useToast } from '../../components/ui'
import AccountSelect from '../../components/AccountSelect'

interface Row { id: string; debit: number; credit: number; memo: string | null
  journal_entries: { entry_no: number; entry_date: string; description: string; status: string; clients: { name: string } | null } }

export default function Ledger() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const acc = params.get('acc') ?? ''
  const [accounts, setAccounts] = useState<Account[]>([])
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`)
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))
  const [rows, setRows] = useState<Row[] | null>(null)

  useEffect(() => { loadAccounts(true).then(setAccounts) }, [])
  useEffect(() => {
    if (!acc) { setRows([]); return }
    setRows(null)
    supabase.from('journal_lines')
      .select('id, debit, credit, memo, journal_entries!inner(entry_no, entry_date, description, status, clients(name))')
      .eq('account_id', acc).eq('journal_entries.status', 'posted').lte('journal_entries.entry_date', to)
      .then(({ data, error }) => {
        if (error) return toast(dbMsg(error.message), 'err')
        const list = (data ?? []) as unknown as Row[]
        list.sort((a, b) => a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date) || a.journal_entries.entry_no - b.journal_entries.entry_no)
        setRows(list)
      })
  }, [acc, to])

  const account = accounts.find(a => a.id === acc)
  const sign = account && !debitNature(account.type) ? -1 : 1 // نعرض الرصيد بطبيعة الحساب
  const { opening, lines, totD, totC } = useMemo(() => {
    let opening = 0, totD = 0, totC = 0
    const lines: (Row & { bal: number })[] = []
    for (const r of rows ?? []) {
      const delta = (n(r.debit) - n(r.credit)) * sign
      if (r.journal_entries.entry_date < from) { opening += delta; continue }
      totD += n(r.debit); totC += n(r.credit)
      lines.push({ ...r, bal: (lines.at(-1)?.bal ?? opening) + delta })
    }
    return { opening, lines, totD, totC }
  }, [rows, from, sign])
  const closing = lines.at(-1)?.bal ?? opening

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-2">
        <label className="w-full max-w-xs"><span className="label">الحساب</span>
          <AccountSelect accounts={accounts} value={acc} onChange={id => setParams(id ? { t: 'ledger', acc: id } : { t: 'ledger' })} /></label>
        <label><span className="label">من</span><input type="date" className="input" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label><span className="label">إلى</span><input type="date" className="input" value={to} onChange={e => setTo(e.target.value)} /></label>
      </div>
      {!acc ? <Empty icon={<IconBook2 size={18} />} title="اختر حسابا لعرض دفتر الأستاذ" hint="يعرض كل الحركات المرحّلة على الحساب مع الرصيد بعد كل حركة." />
        : !rows ? <Skeleton /> : (
        <table className="w-full">
          <thead><tr>
            <th className="th w-28">التاريخ</th><th className="th w-16">قيد</th><th className="th">البيان</th>
            <th className="th w-28">مدين</th><th className="th w-28">دائن</th><th className="th w-32">الرصيد</th>
          </tr></thead>
          <tbody>
            <tr className="bg-side/60"><td className="td" colSpan={5}>رصيد أول المدة ({fmtDate(from)})</td><td className="td font-medium tabular-nums">{fmtMoney(opening)}</td></tr>
            {lines.map(r => (
              <tr key={r.id}>
                <td className="td text-neutral-600">{fmtDate(r.journal_entries.entry_date)}</td>
                <td className="td tabular-nums text-muted">{r.journal_entries.entry_no.toLocaleString('ar-EG')}</td>
                <td className="td"><div>{r.journal_entries.description}</div>
                  {(r.memo || r.journal_entries.clients) && <div className="text-xs text-muted">{[r.journal_entries.clients?.name, r.memo].filter(Boolean).join(' — ')}</div>}</td>
                <td className="td tabular-nums">{n(r.debit) ? fmtMoney(n(r.debit)) : ''}</td>
                <td className="td tabular-nums">{n(r.credit) ? fmtMoney(n(r.credit)) : ''}</td>
                <td className={`td tabular-nums ${r.bal < 0 ? 'text-red-700' : ''}`}>{fmtMoney(r.bal)}</td>
              </tr>
            ))}
            {lines.length === 0 && <tr><td className="td text-muted" colSpan={6}>لا توجد حركات مرحّلة في هذه الفترة.</td></tr>}
          </tbody>
          <tfoot><tr className="bg-side font-semibold tabular-nums">
            <td className="px-3 py-2" colSpan={3}>الإجمالي ورصيد آخر المدة</td>
            <td className="px-3 py-2">{fmtMoney(totD)}</td><td className="px-3 py-2">{fmtMoney(totC)}</td>
            <td className={`px-3 py-2 ${closing < 0 ? 'text-red-700' : ''}`}>{fmtMoney(closing)}</td>
          </tr></tfoot>
        </table>
      )}
    </div>
  )
}
