// منطق استيراد العملاء من Excel / CSV: قراءة الملف، التعرف على الأعمدة، تنظيف القيم، واكتشاف التكرار.
import type { Service } from './supabase'

export type Cell = string | number | boolean | Date | null
export type FieldKey = 'name' | 'client_type' | 'national_id' | 'phone' | 'email' | 'address' | 'notes' | 'services'

export const FIELDS: { key: FieldKey; label: string; required?: boolean; synonyms: string[] }[] = [
  { key: 'name', label: 'الاسم', required: true, synonyms: ['الاسم', 'اسم العميل', 'العميل', 'الاسم بالكامل', 'اسم الشركة', 'الموكل', 'name', 'client', 'client name', 'full name', 'company'] },
  { key: 'client_type', label: 'النوع (فرد / شركة)', synonyms: ['النوع', 'نوع العميل', 'الصفة', 'فرد/شركة', 'type', 'client type'] },
  { key: 'national_id', label: 'الرقم القومي / السجل التجاري', synonyms: ['الرقم القومي', 'رقم قومي', 'الرقم القومى', 'السجل التجاري', 'سجل تجاري', 'رقم السجل', 'البطاقة الضريبية', 'رقم البطاقة', 'الرقم الضريبي', 'national id', 'id', 'cr', 'tax id'] },
  { key: 'phone', label: 'الهاتف', synonyms: ['الهاتف', 'التليفون', 'تليفون', 'الموبايل', 'موبايل', 'رقم الهاتف', 'رقم التليفون', 'المحمول', 'جوال', 'phone', 'mobile', 'tel'] },
  { key: 'email', label: 'البريد الإلكتروني', synonyms: ['البريد', 'البريد الإلكتروني', 'الايميل', 'الإيميل', 'ايميل', 'email', 'e-mail', 'mail'] },
  { key: 'address', label: 'العنوان', synonyms: ['العنوان', 'عنوان', 'المحافظة', 'address', 'city'] },
  { key: 'notes', label: 'ملاحظات', synonyms: ['ملاحظات', 'ملاحظة', 'notes', 'note', 'remarks'] },
  { key: 'services', label: 'الخدمة (محاماة / محاسبة)', synonyms: ['الخدمة', 'الخدمات', 'القسم', 'نوع الخدمة', 'service', 'services', 'department'] },
]

const AR_DIGITS = /[٠-٩۰-۹]/g
const toLatinDigits = (s: string) => s.replace(AR_DIGITS, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d) >= 0 ? '٠١٢٣٤٥٦٧٨٩'.indexOf(d) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
const norm = (s: string) => toLatinDigits(s).toLowerCase().replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\s_\-:.()/\\]+/g, ' ').trim()

export function cellText(v: Cell): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(Math.round(v)).toString() : String(v)
  return String(v).replace(/\s+/g, ' ').trim()
}

// يختار أول صف فيه نص كعناوين أعمدة
export function headerRow(rows: Cell[][]) {
  const i = rows.findIndex(r => r.filter(c => cellText(c)).length >= 1)
  return i < 0 ? 0 : i
}

export function autoMap(headers: string[]): Partial<Record<FieldKey, number>> {
  const map: Partial<Record<FieldKey, number>> = {}
  const used = new Set<number>()
  const H = headers.map(norm)
  for (const f of FIELDS) {
    const syn = f.synonyms.map(norm)
    let idx = H.findIndex((h, i) => !used.has(i) && syn.includes(h))                         // تطابق تام
    if (idx < 0) idx = H.findIndex((h, i) => !used.has(i) && h && syn.some(s => s.length > 2 && h.includes(s))) // يحتوي
    if (idx >= 0) { map[f.key] = idx; used.add(idx) }
  }
  return map
}

export function normPhone(v: string) {
  let d = toLatinDigits(v).replace(/[^\d+]/g, '')
  if (!d) return ''
  if (d.startsWith('+20')) d = '0' + d.slice(3)
  else if (d.startsWith('0020')) d = '0' + d.slice(4)
  else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2)
  if (/^1[0125]\d{8}$/.test(d)) d = '0' + d // Excel يحذف الصفر الأول من أرقام الموبايل
  return d
}
export const normId = (v: string) => toLatinDigits(v).replace(/\s+/g, '').trim()
export const normName = (v: string) => norm(v).replace(/\s+/g, ' ')

const COMPANY_AR = ['شركه', 'مؤسسه', 'ش م م', 'ش ذ م م', 'ذ م م', 'مصنع', 'مجموعه', 'جمعيه', 'شركاه']
const COMPANY_EN = /\b(llc|ltd|co|corp|company|inc|group|sae|s a e)\b/
export function parseType(v: string, name: string, fallback: 'individual' | 'company'): 'individual' | 'company' {
  const t = norm(v)
  if (/شرك|company|corp|مؤسس|اعتباري|جهه/.test(t)) return 'company'
  if (/فرد|شخص|individual|person|طبيعي/.test(t)) return 'individual'
  const n = norm(name)
  if (COMPANY_AR.some(w => n.includes(w)) || COMPANY_EN.test(n)) return 'company'
  return fallback
}
export function parseServices(v: string, fallback: Service[]): Service[] {
  const t = norm(v)
  if (!t) return fallback
  const out = new Set<Service>()
  if (/محام|قانون|قضاي|قضيه|legal|law/.test(t)) out.add('legal')
  if (/محاسب|ضرائب|ضريب|حسابات|account|tax/.test(t)) out.add('accounting')
  if (/الاثنين|الاتنين|مشترك|كلاهما|both|all/.test(t)) { out.add('legal'); out.add('accounting') }
  return out.size ? [...out] : fallback
}

// ---------- CSV ----------
export async function readCsv(file: File): Promise<Cell[][]> {
  const buf = await file.arrayBuffer()
  let text = new TextDecoder('utf-8').decode(buf)
  // ملفات CSV المحفوظة من Excel العربي غالبا بترميز windows-1256
  if (text.includes('�')) text = new TextDecoder('windows-1256').decode(buf)
  text = text.replace(/^﻿/, '')
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++ }
      else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === delim) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur); rows.push(row); row = []; cur = ''
    } else cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows.filter(r => r.some(c => c.trim()))
}

export function templateCsv() {
  const head = ['الاسم', 'النوع', 'الرقم القومي / السجل التجاري', 'الهاتف', 'البريد الإلكتروني', 'العنوان', 'الخدمة', 'ملاحظات']
  const ex = [
    ['أحمد محمد علي', 'فرد', '29001011234567', '01012345678', 'ahmed@example.com', 'القاهرة', 'محاماة', ''],
    ['شركة النور للتجارة', 'شركة', '123456', '0223456789', '', 'الجيزة', 'محاماة ومحاسبة', 'عميل مشترك'],
  ]
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  return '﻿' + [head, ...ex].map(r => r.map(esc).join(',')).join('\r\n')
}
