import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconScale, IconAlertTriangle, IconPrinter } from '@tabler/icons-react'
import { supabase } from '../../lib/supabase'
import { TYPES, n, dbMsg, type AccType } from '../../lib/accounting'
import { Skeleton, fmtMoney, useToast } from '../../components/ui'

interface TB { account_id: string; code: string; name: string; type: AccType; opening: number; debit: number; credit: number; closing: number }

export default function TrialBalance() {
  const toast = useToast()
  const nav = useNavigate()
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`)
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))
  const [hideZero, setHideZero] = useState(true)
  const [rows, setRows] = useState<TB[] | null>(null)

  useEffect(() => {
    setRows(null)
    supabase.rpc('trial_balance', { p_from: from || null, p_to: to || null }).then(({ data, error }) => {
      if (error) return toast(dbMsg(error.message), 'err')
      setRows(((data ?? []) as TB[]).map(r => ({ ...r, opening: n(r.opening), debit: n(r.debit), credit: n(r.credit), closing: n(r.closing) })))
    })
  }, [from, to])

  const list = (rows ?? []).filter(r => !hideZero || r.opening || r.debit || r.credit)
  const cell = (v: number) => (v ? fmtMoney(v) : '')
  const t = list.reduce((s, r) => ({
    od: s.od + Math.max(r.opening, 0), oc: s.oc + Math.max(-r.opening, 0), d: s.d + r.debit, c: s.c + r.credit,
    cd: s.cd + Math.max(r.closing, 0), cc: s.cc + Math.max(-r.closing, 0),
  }), { od: 0, oc: 0, d: 0, c: 0, cd: 0, cc: 0 })
  const ok = Math.abs(t.cd - t.cc) < 0.005 && Math.abs(t.d - t.c) < 0.005

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-2 print:hidden">
        <label><span className="label">من</span><input type="date" className="input" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label><span className="label">إلى</span><input type="date" className="input" value={to} onChange={e => setTo(e.target.value)} /></label>
        <label className="flex h-8 items-center gap-1.5"><input type="checkbox" className="accent-[#1f3a5f]" checked={hideZero} onChange={e => setHideZero(e.target.checked)} />إخفاء الحسابات بدون حركة</label>
        {rows && <span className={`ms-auto inline-flex h-8 items-center gap-1.5 ${ok ? 'text-[#1e6b4e]' : 'text-red-700'}`}>
          {ok ? <><IconScale size={16} />الميزان متوازن</> : <><IconAlertTriangle size={16} />الميزان غير متوازن</>}</span>}
        <button className="btn" onClick={() => window.print()}><IconPrinter size={15} />طباعة</button>
      </div>
      {!rows ? <Skeleton /> : (
        <table className="w-full">
          <thead>
            <tr><th className="th" rowSpan={2}>الحساب</th><th className="th text-center" colSpan={2}>أول المدة</th><th className="th text-center" colSpan={2}>حركة الفترة</th><th className="th text-center" colSpan={2}>آخر المدة</th></tr>
            <tr>{['مدين', 'دائن', 'مدين', 'دائن', 'مدين', 'دائن'].map((h, i) => <th key={i} className="th top-9 w-28">{h}</th>)}</tr>
          </thead>
          {TYPES.map(([type, label]) => {
            const g = list.filter(r => r.type === type)
            if (!g.length) return null
            return (
              <tbody key={type}>
                <tr><td colSpan={7} className="bg-side px-3 py-1.5 text-xs font-medium text-muted">{label}</td></tr>
                {g.map(r => (
                  <tr key={r.account_id} className="row" onClick={() => nav(`/accounting?t=ledger&acc=${r.account_id}`)}>
                    <td className="td"><span className="me-2 text-muted tabular-nums" dir="ltr">{r.code}</span>{r.name}</td>
                    <td className="td tabular-nums">{cell(Math.max(r.opening, 0))}</td><td className="td tabular-nums">{cell(Math.max(-r.opening, 0))}</td>
                    <td className="td tabular-nums">{cell(r.debit)}</td><td className="td tabular-nums">{cell(r.credit)}</td>
                    <td className="td tabular-nums font-medium">{cell(Math.max(r.closing, 0))}</td><td className="td tabular-nums font-medium">{cell(Math.max(-r.closing, 0))}</td>
                  </tr>
                ))}
              </tbody>
            )
          })}
          <tfoot><tr className="bg-side font-semibold tabular-nums">
            <td className="px-3 py-2">الإجمالي</td>
            {[t.od, t.oc, t.d, t.c, t.cd, t.cc].map((v, i) => <td key={i} className="px-3 py-2">{fmtMoney(v)}</td>)}
          </tr></tfoot>
        </table>
      )}
    </div>
  )
}
