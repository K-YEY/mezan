import { supabase } from './supabase'
import { n } from './accounting'

export interface StRow { id: string; date: string; entry_no: number; description: string; debit: number; credit: number; balance: number }
export interface Statement { opening: number; rows: StRow[]; debit: number; credit: number; closing: number }

// كشف حساب العميل = حركة حساب العملاء (1200) المرحّلة والمربوطة بالعميل.
// مدين = فواتير عليه، دائن = تحصيلات منه. الرصيد الموجب = مستحق على العميل.
export async function loadStatement(clientId: string, from: string, to: string): Promise<Statement> {
  const { data: acc } = await supabase.from('accounts').select('id').eq('code', '1200').single()
  if (!acc) throw new Error('حساب العملاء (1200) غير موجود في دليل الحسابات')
  const { data, error } = await supabase.from('journal_lines')
    .select('id, debit, credit, journal_entries!inner(entry_no, entry_date, description, status, client_id)')
    .eq('account_id', acc.id).eq('journal_entries.client_id', clientId).eq('journal_entries.status', 'posted')
    .lte('journal_entries.entry_date', to)
  if (error) throw error
  type R = { id: string; debit: number; credit: number; journal_entries: { entry_no: number; entry_date: string; description: string } }
  const list = (data ?? []) as unknown as R[]
  list.sort((a, b) => a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date) || a.journal_entries.entry_no - b.journal_entries.entry_no)

  let opening = 0, debit = 0, credit = 0
  const rows: StRow[] = []
  for (const r of list) {
    const d = n(r.debit), c = n(r.credit)
    if (r.journal_entries.entry_date < from) { opening += d - c; continue }
    debit += d; credit += c
    const prev = rows.length ? rows[rows.length - 1].balance : opening
    rows.push({ id: r.id, date: r.journal_entries.entry_date, entry_no: r.journal_entries.entry_no, description: r.journal_entries.description, debit: d, credit: c, balance: prev + d - c })
  }
  const r2 = (x: number) => Math.round(x * 100) / 100
  return { opening: r2(opening), rows, debit: r2(debit), credit: r2(credit), closing: r2(rows.length ? rows[rows.length - 1].balance : opening) }
}

export const yearStart = () => `${new Date().getFullYear()}-01-01`
export const todayISO = () => new Date().toISOString().slice(0, 10)
