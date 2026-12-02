import { supabase } from './supabase'

export type AccType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'
export interface Account { id: string; code: string; name: string; type: AccType; parent_id: string | null; is_active: boolean }
export interface Line { id?: string; account_id: string; debit: number; credit: number; memo: string | null; accounts?: { code: string; name: string } | null }
export interface Entry {
  id: string; entry_no: number; entry_date: string; description: string; status: 'draft' | 'posted'
  client_id: string | null; reverses_id: string | null; created_at: string
  clients?: { name: string; client_type: string } | null
  journal_lines: Line[]
}

export const TYPES: [AccType, string][] = [
  ['asset', 'الأصول'], ['liability', 'الخصوم'], ['equity', 'حقوق الملكية'], ['revenue', 'الإيرادات'], ['expense', 'المصروفات'],
]
export const TYPE_LABEL = Object.fromEntries(TYPES) as Record<AccType, string>
// الحسابات ذات الطبيعة المدينة: رصيدها = مدين − دائن
export const debitNature = (t: AccType) => t === 'asset' || t === 'expense'

export const n = (v: unknown) => Number(v ?? 0) || 0
export const sum = (lines: Line[], k: 'debit' | 'credit') => Math.round(lines.reduce((s, l) => s + n(l[k]), 0) * 100) / 100

export async function loadAccounts(all = false) {
  let q = supabase.from('accounts').select('*').order('code')
  if (!all) q = q.eq('is_active', true)
  const { data } = await q
  return (data ?? []) as Account[]
}

// رسائل قاعدة البيانات بالعربي أصلا؛ نشيل البادئات التقنية
export const dbMsg = (m: string) => m.replace(/^.*?ERROR:\s*/, '')
