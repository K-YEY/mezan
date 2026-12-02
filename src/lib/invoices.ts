import { supabase } from './supabase'
import { n } from './accounting'

export interface InvoiceItem { id?: string; description: string; quantity: number; unit_price: number; account_id: string; position?: number }
export interface Payment {
  id: string; payment_no: number; client_id: string; invoice_id: string | null; payment_date: string; amount: number
  account_id: string; method: string; reference: string | null; notes: string | null; created_at: string
  accounts?: { name: string } | null; invoices?: { invoice_no: number } | null; clients?: { name: string } | null
}
export interface Invoice {
  id: string; invoice_no: number | null; client_id: string; case_id: string | null; service: 'legal' | 'accounting'
  issue_date: string; due_date: string | null; tax_rate: number; subtotal: number; tax_amount: number; total: number
  status: 'draft' | 'issued' | 'cancelled'; notes: string | null; created_at: string
  clients?: { name: string; client_type: string; phone?: string | null; address?: string | null; national_id?: string | null; email?: string | null } | null
  invoice_items?: InvoiceItem[]
  payments?: { amount: number }[]
}
export interface Office { name: string; address: string | null; phone: string | null; email: string | null; tax_no: string | null; invoice_footer: string | null }

// رقم الفاتورة يُعطى عند الإصدار؛ المسودة بدون رقم
export const invNo = (i: { invoice_no: number | null }) => (i.invoice_no ? i.invoice_no.toLocaleString('ar-EG') : 'مسودة')

export const METHOD: Record<string, string> = { cash: 'نقدي', bank: 'تحويل بنكي', cheque: 'شيك', wallet: 'محفظة إلكترونية' }

export const paidOf = (i: Invoice) => Math.round((i.payments ?? []).reduce((s, p) => s + n(p.amount), 0) * 100) / 100
export const dueOf = (i: Invoice) => Math.round((n(i.total) - paidOf(i)) * 100) / 100

// الحالة كما يراها المستخدم
export function invState(i: Invoice): { label: string; tone: string } {
  if (i.status === 'draft') return { label: 'مسودة', tone: 'gray' }
  if (i.status === 'cancelled') return { label: 'ملغاة', tone: 'closed' }
  const due = dueOf(i)
  if (due <= 0) return { label: 'مدفوعة', tone: 'open' }
  if (i.due_date && i.due_date < new Date().toISOString().slice(0, 10)) return { label: 'متأخرة', tone: 'late' }
  if (paidOf(i) > 0) return { label: 'مدفوعة جزئيا', tone: 'archived' }
  return { label: 'مستحقة', tone: 'legal' }
}

export async function loadOffice(): Promise<Office> {
  const { data } = await supabase.from('office_settings').select('*').eq('id', 1).maybeSingle()
  return (data ?? { name: 'المكتب', address: null, phone: null, email: null, tax_no: null, invoice_footer: null }) as Office
}

// تفقيط المبلغ بالعربي (جنيه مصري)
const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر',
  'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر']
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUND = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة']
function below1000(x: number): string {
  const h = Math.floor(x / 100), r = x % 100, parts: string[] = []
  if (h) parts.push(HUND[h])
  if (r) parts.push(r < 20 ? ONES[r] : (r % 10 ? ONES[r % 10] + ' و' : '') + TENS[Math.floor(r / 10)])
  return parts.join(' و')
}
function group(x: number, one: string, two: string, few: string, many: string) {
  if (x === 1) return one
  if (x === 2) return two
  if (x <= 10) return below1000(x) + ' ' + few
  return below1000(x) + ' ' + many
}
export function tafqeet(amount: number) {
  const pounds = Math.floor(amount), piasters = Math.round((amount - pounds) * 100)
  if (!pounds && !piasters) return 'صفر جنيه'
  const parts: string[] = []
  const m = Math.floor(pounds / 1e6), t = Math.floor((pounds % 1e6) / 1000), r = pounds % 1000
  if (m) parts.push(group(m, 'مليون', 'مليونان', 'ملايين', 'مليون'))
  if (t) parts.push(group(t, 'ألف', 'ألفان', 'آلاف', 'ألف'))
  if (r) parts.push(below1000(r))
  let s = parts.length ? parts.join(' و') + ' جنيه' : ''
  if (piasters) s += (s ? ' و' : '') + below1000(piasters) + ' قرش'
  return s + ' فقط لا غير'
}
