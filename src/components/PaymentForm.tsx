import { useEffect, useState, type FormEvent } from 'react'
import { IconLoader2 } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { loadAccounts, n, dbMsg, type Account } from '../lib/accounting'
import { dueOf, invNo, METHOD, type Invoice } from '../lib/invoices'
import { Field, Modal, fmtMoney, useToast } from './ui'

export default function PaymentForm({ clientId, invoice, onClose, onDone }: {
  clientId?: string; invoice?: Invoice; onClose: () => void; onDone: () => void
}) {
  const toast = useToast()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [open, setOpen] = useState<Invoice[]>([])
  const [client, setClient] = useState(invoice?.client_id ?? clientId ?? '')
  const [inv, setInv] = useState(invoice?.id ?? '')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [amount, setAmount] = useState(invoice ? String(dueOf(invoice)) : '')
  const [method, setMethod] = useState('cash')
  const [account, setAccount] = useState('')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)

  const cashAccs = accounts.filter(a => a.type === 'asset' && /^1[01]/.test(a.code)) // الصندوق والبنوك
  useEffect(() => {
    loadAccounts().then(a => { setAccounts(a); setAccount(a.find(x => x.code === '1000')?.id ?? '') })
    if (!clientId && !invoice) supabase.from('clients').select('id, name').order('name').then(({ data }) => setClients(data ?? []))
  }, [])
  useEffect(() => {
    if (!client) { setOpen([]); return }
    supabase.from('invoices').select('*, payments(amount)').eq('client_id', client).eq('status', 'issued').order('issue_date')
      .then(({ data }) => setOpen(((data ?? []) as Invoice[]).filter(i => dueOf(i) > 0)))
  }, [client])
  useEffect(() => {
    const bank = accounts.find(x => x.code === '1100')?.id, cash = accounts.find(x => x.code === '1000')?.id
    if (method === 'cash' && cash) setAccount(cash); else if (method !== 'cash' && bank) setAccount(bank)
  }, [method, accounts])

  const selected = open.find(i => i.id === inv) ?? invoice
  const max = selected ? dueOf(selected) : undefined

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!client || !account || n(amount) <= 0) return
    setBusy(true)
    const { error } = await supabase.rpc('record_payment', {
      p_client: client, p_invoice: inv || null, p_date: date, p_amount: n(amount), p_account: account,
      p_method: method, p_reference: ref.trim() || null, p_notes: null,
    })
    setBusy(false)
    if (error) return toast(dbMsg(error.message), 'err')
    onDone()
  }

  return (
    <Modal title="تسجيل تحصيل" onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} className="space-y-3">
        {!clientId && !invoice && (
          <Field label="العميل"><select className="input" required value={client} onChange={e => { setClient(e.target.value); setInv('') }}>
            <option value="">اختر العميل</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        )}
        <Field label="على فاتورة">
          <select className="input" value={inv} disabled={!!invoice} onChange={e => { setInv(e.target.value); const i = open.find(x => x.id === e.target.value); if (i) setAmount(String(dueOf(i))) }}>
            <option value="">دفعة تحت الحساب (بدون فاتورة)</option>
            {(invoice ? [invoice] : open).map(i => <option key={i.id} value={i.id}>فاتورة {invNo(i)} — المتبقي {fmtMoney(dueOf(i))}</option>)}
          </select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="المبلغ"><input type="number" min="0.01" step="0.01" max={max} dir="ltr" className="input text-start" required autoFocus value={amount} onChange={e => setAmount(e.target.value)} /></Field>
          <Field label="التاريخ"><input type="date" className="input" required value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="طريقة الدفع"><select className="input" value={method} onChange={e => setMethod(e.target.value)}>
            {Object.entries(METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="يُورد إلى"><select className="input" required value={account} onChange={e => setAccount(e.target.value)}>
            {cashAccs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        </div>
        <Field label="مرجع (رقم إيصال أو شيك أو تحويل)"><input className="input" value={ref} onChange={e => setRef(e.target.value)} /></Field>
        <div className="flex items-center justify-end gap-2 pt-1">
          <p className="me-auto text-xs text-muted">يُسجَّل قيد تلقائي: من حـ/ {cashAccs.find(a => a.id === account)?.name ?? 'الصندوق'} إلى حـ/ العملاء.</p>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>إلغاء</button>
          <button className="btn btn-primary" disabled={busy}>{busy && <IconLoader2 size={15} className="animate-spin" />}تسجيل التحصيل</button>
        </div>
      </form>
    </Modal>
  )
}
