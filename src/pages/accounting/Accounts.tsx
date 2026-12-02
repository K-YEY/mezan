import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconPlus } from '@tabler/icons-react'
import { supabase } from '../../lib/supabase'
import { TYPES, loadAccounts, dbMsg, type AccType, type Account } from '../../lib/accounting'
import { Field, Modal, Skeleton, Tag, useToast } from '../../components/ui'

const PREFIX: Record<AccType, string> = { asset: '1', liability: '2', equity: '3', revenue: '4', expense: '5' }

export default function Accounts() {
  const toast = useToast()
  const nav = useNavigate()
  const [accs, setAccs] = useState<Account[] | null>(null)
  const [form, setForm] = useState<Account | AccType | null>(null)
  const load = () => loadAccounts(true).then(setAccs)
  useEffect(() => { load() }, [])

  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      {!accs ? <Skeleton /> : TYPES.map(([t, label]) => {
        const list = accs.filter(a => a.type === t)
        return (
          <section key={t} className="mb-6">
            <div className="mb-1.5 flex items-center justify-between">
              <h2 className="font-medium">{label}</h2>
              <button className="btn btn-ghost h-7" onClick={() => setForm(t)}><IconPlus size={14} />حساب</button>
            </div>
            <div className="divide-y divide-line rounded-lg border border-line">
              {list.map(a => (
                <div key={a.id} className={`flex items-center gap-4 px-4 py-2 ${a.is_active ? '' : 'opacity-50'}`}>
                  <span dir="ltr" className="w-12 tabular-nums text-muted">{a.code}</span>
                  <button className="flex-1 text-start hover:underline" onClick={() => nav(`/accounting?t=ledger&acc=${a.id}`)}>{a.name}</button>
                  {!a.is_active && <Tag>موقوف</Tag>}
                  <button className="btn btn-ghost h-7" onClick={() => setForm(a)}>تعديل</button>
                </div>
              ))}
              {list.length === 0 && <div className="px-4 py-2 text-muted">لا توجد حسابات.</div>}
            </div>
          </section>
        )
      })}
      {form && <AccountForm acc={typeof form === 'string' ? undefined : form} type={typeof form === 'string' ? form : form.type} existing={accs ?? []}
        onClose={() => setForm(null)} onDone={() => { setForm(null); toast('تم حفظ الحساب'); load() }} />}
    </div>
  )
}

function AccountForm({ acc, type, existing, onClose, onDone }: { acc?: Account; type: AccType; existing: Account[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const suggest = () => {
    const codes = existing.filter(a => a.code.startsWith(PREFIX[type])).map(a => Number(a.code)).filter(Boolean)
    return String(codes.length ? Math.max(...codes) + 10 : Number(PREFIX[type]) * 1000)
  }
  const [code, setCode] = useState(acc?.code ?? suggest())
  const [name, setName] = useState(acc?.name ?? '')
  const [active, setActive] = useState(acc?.is_active ?? true)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const row = { code: code.trim(), name: name.trim(), type, is_active: active }
    const { error } = acc ? await supabase.from('accounts').update(row).eq('id', acc.id) : await supabase.from('accounts').insert(row)
    if (error) return toast(error.code === '23505' ? 'كود الحساب مستخدم بالفعل' : dbMsg(error.message), 'err')
    onDone()
  }
  return (
    <Modal title={acc ? 'تعديل حساب' : `حساب جديد في ${TYPES.find(t => t[0] === type)![1]}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-[7rem_1fr] gap-3">
          <Field label="الكود"><input className="input text-start" dir="ltr" required value={code} onChange={e => setCode(e.target.value)} /></Field>
          <Field label="اسم الحساب"><input className="input" required autoFocus value={name} onChange={e => setName(e.target.value)} /></Field>
        </div>
        {acc && <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#1f3a5f]" checked={active} onChange={e => setActive(e.target.checked)} />
          الحساب نشط <span className="text-xs text-muted">(الحساب الموقوف لا يظهر عند إدخال القيود)</span></label>}
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>إلغاء</button><button className="btn btn-primary">حفظ الحساب</button></div>
      </form>
    </Modal>
  )
}
