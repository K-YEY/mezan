import { createClient } from '@supabase/supabase-js'

// المفتاح العام فقط. المفتاح السري ممنوع يوصل للمتصفح.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export type Service = 'legal' | 'accounting'
export type Role = 'admin' | 'lawyer' | 'accountant' | 'staff'

export interface Client {
  id: string
  client_type: 'individual' | 'company'
  name: string
  national_id: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  client_services: { service: Service; status: string }[]
}

export interface CaseRow {
  id: string
  client_id: string
  title: string
  case_number: string | null
  court: string | null
  opponent: string | null
  status: 'open' | 'closed' | 'archived'
  next_session: string | null
  clients?: { name: string } | null
}

export interface DocRow {
  id: string
  client_id: string | null
  case_id: string | null
  service: 'legal' | 'accounting' | 'shared'
  category: string
  title: string
  doc_date: string | null
  tags: string[]
  storage_path: string
  file_name: string
  size_bytes: number | null
  version: number
  replaces_id: string | null
  created_at: string
  clients?: { name: string; client_type?: string } | null
}

export const SERVICE_LABEL: Record<string, string> = {
  legal: 'محاماة', accounting: 'محاسبة', shared: 'مشترك',
}
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'مدير', lawyer: 'محامي', accountant: 'محاسب', staff: 'موظف',
}
export const CATEGORIES = [
  'عقد', 'توكيل', 'صحيفة دعوى', 'مذكرة', 'حكم', 'محضر جلسة', 'مستند هوية',
  'فاتورة', 'إيصال', 'إقرار ضريبي', 'كشف حساب', 'سجل تجاري', 'مراسلات',
  'ترخيص المكتب', 'نموذج', 'لائحة أو قانون', 'أخرى',
]
export const CASE_STATUS: Record<string, string> = {
  open: 'مفتوحة', closed: 'مغلقة', archived: 'مؤرشفة',
}
