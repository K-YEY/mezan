import { useEffect, useState, type FormEvent } from 'react'
import { IconPlus, IconTrash, IconLoader2, IconScale } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { loadAccounts, sum, n, dbMsg, type Account, type Entry, type Line } from '../lib/accounting'
import { Field, Modal, fmtMoney, useToast } from './ui'
import AccountSelect from './AccountSelect'

const blank = (): Line => ({ account_id: '', debit: 0, credit: 0, memo: '' })

export default function EntryForm({ entry, clientId, onClose, onDone }: {
  entry?: Entry; clientId?: string; onClose: () => void; onDone: (id: string, posted: boolean) => void
}) {
  const toast = useToast()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [clients, setClients] = useState<{ id: string; name: string; client_type: string }[]>([])
  const [date, setDate] = useState(entry?.entry_date ?? new Date().toISOString().slice(0, 10))
  const [desc, setDesc] = useState(entry?.description ?? '')
  const [client, setClient] = useState(entry?.client_id ?? clientId ?? '')
  const [lines, setLines] = useState<Line[]>(entry?.journal_lines.length
    ? entry.journal_lines.map(l => ({ account_id: l.account_id, debit: n(l.debit), credit: n(l.credit), memo: l.memo ?? '' }))
    : [blank(), blank()])
  const [busy, setBusy] = useState<'' | 'draft' | 'post'>('')

  useEffect(() => {
    loadAccounts().then(setAccounts)
    supabase.from('clients').select('id, name, client_type').order('name').then(({ data }) => setClients(data ?? []))
  }, [])

  const D = sum(lines, 'debit'), C = sum(lines, 'credit'), diff = Math.round((D - C) * 100) / 100
  const used = lines.filter(l => l.account_id && (l.debit > 0 || l.credit > 0))
  const balanced = diff === 0 && D > 0 && used.length >= 2

  const setLine = (i: number, patch: Partial<Line>) => setLines(ls => ls.map((l, j) => j === i ? { ...l, ...patch } : l))
  function amount(i: number, side: 'debit' | 'credit', raw: string) {
    const v = Math.max(0, Math.round(n(raw) * 100) / 100)
    setLine(i, side === 'debit' ? { debit: v, credit: v ? 0 : lines[i].credit } : { credit: v, debit: v ? 0 : lines[i].debit })
  }
  // يملأ الفرق في السطر الفاضي التالي لتسهيل التوازن
  function fillDiff(i: number) {
    if (!diff || lines[i].debit || lines[i].credit) return
    setLine(i, diff > 0 ? { credit: diff } : { debit: -diff })
  }

  async function save(post: boolean) {
    if (!desc.trim()) return toast('اكتب بيان القيد', 'err')
    if (lines.some(l => (l.debit || l.credit) && !l.account_id)) return toast('اختر الحساب لكل سطر فيه مبلغ', 'err')
    if (post && !balanced) return toast('لا يمكن ترحيل قيد غير متوازن', 'err')
    if (!used.length) return toast('أضف سطرا واحدا على الأقل بمبلغ', 'err')
    setBusy(post ? 'post' : 'draft')
    const { data, error } = await supabase.rpc('save_journal_entry', {
      p_id: entry?.id ?? null, p_date: date, p_description: desc.trim(), p_client: client || null,
      p_lines: used.map(l => ({ account_id: l.account_id, debit: l.debit, credit: l.credit, memo: l.memo })), p_post: post,
    })
    setBusy('')
    if (error) return toast(dbMsg(error.message), 'err')
    onDone(data as string, post)
  }

  return (
    <Modal title={entry ? `تعديل القيد رقم ${entry.entry_no.toLocaleString('ar-EG')}` : 'قيد يومية جديد'} onClose={busy ? () => {} : onClose} wide>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(true) }} className="space-y-4">
        <div className="grid grid-cols-[9rem_1fr] gap-3 sm:grid-cols-[9rem_1fr_14rem]">
          <Field label="التاريخ"><input type="date" className="input" required value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="البيان"><input className="input" required autoFocus value={desc} onChange={e => setDesc(e.target.value)} placeholder="مثال: تحصيل أتعاب قضية رقم 15" /></Field>
          <Field label="العميل (اختياري)">
            <select className="input" value={client} onChange={e => setClient(e.target.value)}>
              <option value="">بدون عميل</option>
              {(['company', 'individual'] as const).map(t => {
                const list = clients.filter(c => c.client_type === t)
                return list.length > 0 && <optgroup key={t} label={t === 'company' ? 'الشركات' : 'الأفراد'}>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              })}
            </select></Field>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[560px]">
            <thead><tr>
              <th className="th w-[40%]">الحساب</th><th className="th w-28">مدين</th><th className="th w-28">دائن</th><th className="th">ملاحظة</th><th className="th w-8" />
            </tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="border-b border-line/70 p-1"><AccountSelect accounts={accounts} value={l.account_id} onChange={id => setLine(i, { account_id: id })} className="input border-transparent hover:border-line" /></td>
                  <td className="border-b border-line/70 p-1"><input type="number" min="0" step="0.01" inputMode="decimal" dir="ltr" className="input border-transparent text-start tabular-nums hover:border-line"
                    value={l.debit || ''} onFocus={() => fillDiff(i)} onChange={e => amount(i, 'debit', e.target.value)} aria-label="مدين" /></td>
                  <td className="border-b border-line/70 p-1"><input type="number" min="0" step="0.01" inputMode="decimal" dir="ltr" className="input border-transparent text-start tabular-nums hover:border-line"
                    value={l.credit || ''} onChange={e => amount(i, 'credit', e.target.value)} aria-label="دائن" /></td>
                  <td className="border-b border-line/70 p-1"><input className="input border-transparent hover:border-line" value={l.memo ?? ''} onChange={e => setLine(i, { memo: e.target.value })} aria-label="ملاحظة" /></td>
                  <td className="border-b border-line/70 p-1">{lines.length > 2 && <button type="button" className="btn btn-ghost btn-icon" aria-label="حذف السطر" onClick={() => setLines(lines.filter((_, j) => j !== i))}><IconTrash size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-side font-semibold tabular-nums">
                <td className="px-3 py-2"><button type="button" className="btn btn-ghost h-7 font-normal" onClick={() => setLines([...lines, blank()])}><IconPlus size={14} />سطر</button></td>
                <td className="px-3 py-2">{fmtMoney(D)}</td><td className="px-3 py-2">{fmtMoney(C)}</td>
                <td className="px-3 py-2" colSpan={2}>
                  {balanced ? <span className="inline-flex items-center gap-1 text-[#1e6b4e]"><IconScale size={15} />متوازن</span>
                    : diff !== 0 ? <span className="text-red-700">الفرق {fmtMoney(Math.abs(diff))} {diff > 0 ? 'في المدين' : 'في الدائن'}</span>
                    : <span className="font-normal text-muted">أدخل المبالغ</span>}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="me-auto text-xs text-muted">المسودة يمكن تعديلها. القيد المرحّل يدخل الدفاتر ولا يُعدّل، ويُصحَّح بعكسه.</p>
          <button type="button" className="btn" onClick={onClose} disabled={!!busy}>إلغاء</button>
          <button type="button" className="btn" onClick={() => save(false)} disabled={!!busy}>{busy === 'draft' && <IconLoader2 size={15} className="animate-spin" />}حفظ كمسودة</button>
          <button className="btn btn-primary" disabled={!!busy || !balanced}>{busy === 'post' && <IconLoader2 size={15} className="animate-spin" />}ترحيل القيد</button>
        </div>
      </form>
    </Modal>
  )
}
