import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { IconX, IconCheck, IconAlertCircle } from '@tabler/icons-react'

/* ---------- شعار ميزان ---------- */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#1f3a5f" />
      <path d="M16 7v18M10 25h12M8 11h16" stroke="#d9c08a" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M8 11l-3 7h6zM24 11l-3 7h6z" fill="none" stroke="#d9c08a" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M5 18a3 3 0 006 0M21 18a3 3 0 006 0" fill="#a8843a" />
    </svg>
  )
}

/* ---------- رأس الصفحة ---------- */
export function PageHeader({ icon, title, count, children }: { icon?: ReactNode; title: ReactNode; count?: number; children?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
      {icon && <span className="text-muted">{icon}</span>}
      <h1 className="text-sm font-semibold">{title}</h1>
      {count !== undefined && <span className="text-muted">{count}</span>}
      <div className="ms-auto flex items-center gap-2">{children}</div>
    </header>
  )
}

/* ---------- صورة رمزية بالحروف ---------- */
const AV = ['#e8edf4:#1f3a5f', '#e7f3ee:#1e6b4e', '#f6efe2:#8a6a24', '#f1eaf4:#6a3d7a', '#fbeaea:#9b3434', '#eaf1f6:#2e5e7e']
export function Avatar({ name, size = 20, square }: { name: string; size?: number; square?: boolean }) {
  const i = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AV.length
  const [bg, fg] = AV[i].split(':')
  return (
    <span className={`inline-flex shrink-0 items-center justify-center font-semibold ${square ? 'rounded-[5px]' : 'rounded-full'}`}
      style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.48 }}>
      {name.trim().charAt(0) || '?'}
    </span>
  )
}

/* ---------- وسوم الخدمات والحالات ---------- */
const TONE: Record<string, string> = {
  legal: 'bg-ink-soft text-ink', accounting: 'bg-[#e7f3ee] text-[#1e6b4e]', shared: 'bg-neutral-100 text-neutral-600',
  open: 'bg-[#e7f3ee] text-[#1e6b4e]', closed: 'bg-neutral-100 text-neutral-600', archived: 'bg-[#f6efe2] text-[#8a6a24]',
  gray: 'bg-neutral-100 text-neutral-600', late: 'bg-red-50 text-red-700',
}
export function Tag({ tone = 'gray', children }: { tone?: string; children: ReactNode }) {
  return <span className={`inline-flex h-5 items-center rounded px-1.5 text-xs font-medium ${TONE[tone] ?? TONE.gray}`}>{children}</span>
}

/* ---------- نافذة ---------- */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEsc(onClose)
  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center bg-black/25 p-4 pt-[10vh]" onMouseDown={onClose}>
      <div role="dialog" aria-label={title} className={`anim-pop w-full ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-xl border border-line bg-white shadow-[0_12px_40px_-8px_rgba(15,30,50,.25)]`} onMouseDown={e => e.stopPropagation()}>
        <div className="flex h-12 items-center justify-between border-b border-line px-4">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="إغلاق"><IconX size={16} /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  )
}

/* ---------- لوحة جانبية (زي Twenty) ---------- */
export function Drawer({ title, onClose, children, actions }: { title: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useEsc(onClose)
  return (
    <div className="fixed inset-0 z-20" onMouseDown={onClose}>
      <aside className="anim-drawer absolute inset-y-2 left-2 flex w-[min(560px,calc(100%-16px))] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_12px_40px_-8px_rgba(15,30,50,.25)]" onMouseDown={e => e.stopPropagation()}>
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
          <div className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</div>
          {actions}
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="إغلاق"><IconX size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </aside>
    </div>
  )
}

function useEsc(fn: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && fn()
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [fn])
}

/* ---------- حالة فاضية ---------- */
export function Empty({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-100 text-muted">{icon}</div>
      <div className="text-sm font-medium">{title}</div>
      {hint && <div className="max-w-xs text-muted">{hint}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Skeleton({ rows = 6 }: { rows?: number }) {
  return <div className="space-y-2 p-4">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-7 animate-pulse rounded bg-neutral-100" style={{ width: `${90 - (i % 3) * 12}%` }} />)}</div>
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>
}

/* ---------- إشعارات ---------- */
type Toast = { id: number; text: string; kind: 'ok' | 'err' }
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err') => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setList(l => [...l, { id, text, kind }])
    setTimeout(() => setList(l => l.filter(t => t.id !== id)), kind === 'err' ? 6000 : 3000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex flex-col gap-2" aria-live="polite">
        {list.map(t => (
          <div key={t.id} className="anim-pop pointer-events-auto flex max-w-sm items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 shadow-lg">
            {t.kind === 'ok' ? <IconCheck size={16} className="text-[#1e6b4e]" /> : <IconAlertCircle size={16} className="text-red-600" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/* ---------- تنسيقات ---------- */
export function fmtSize(n: number | null) {
  if (!n) return '—'
  return n > 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.ceil(n / 1024) + ' ك.ب'
}
export function fmtDate(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })
}
export function fmtMoney(n: number) {
  return n.toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
