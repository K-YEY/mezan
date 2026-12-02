import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { IconArchive, IconFiles, IconBuildingBank, IconBuilding, IconUser, IconSearch, IconChevronDown, IconExternalLink } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { Avatar, PageHeader } from '../components/ui'
import DocumentsPanel, { type Scope } from '../components/DocumentsPanel'

type C = { id: string; name: string; client_type: 'company' | 'individual' }

export default function Archive() {
  const [params, setParams] = useSearchParams()
  const v = params.get('v') ?? 'all'
  const [clients, setClients] = useState<C[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({ company: true, individual: true })

  useEffect(() => {
    supabase.from('clients').select('id, name, client_type').order('name').then(({ data }) => setClients((data ?? []) as C[]))
    supabase.from('documents').select('client_id').then(({ data }) => {
      const m: Record<string, number> = {}
      for (const d of data ?? []) { const k = d.client_id ?? 'general'; m[k] = (m[k] ?? 0) + 1 }
      setCounts(m)
    })
  }, [])

  const scope: Scope = v === 'all' ? { kind: 'all' } : v === 'general' ? { kind: 'general' }
    : v === 'company' || v === 'individual' ? { kind: 'type', type: v } : { kind: 'client', id: v }
  const current = clients.find(c => c.id === v)
  const title = v === 'all' ? 'كل المستندات' : v === 'general' ? 'الأرشيف العام' : v === 'company' ? 'كل مستندات الشركات'
    : v === 'individual' ? 'كل مستندات الأفراد' : current?.name ?? ''

  const total = (t: string) => clients.filter(c => c.client_type === t).reduce((s, c) => s + (counts[c.id] ?? 0), 0)
  const filtered = useMemo(() => clients.filter(c => !q.trim() || c.name.includes(q.trim())), [clients, q])
  const go = (val: string) => setParams(val === 'all' ? {} : { v: val })

  const Node = ({ val, icon, label, count, indent }: { val: string; icon: ReactNode; label: string; count?: number; indent?: boolean }) => (
    <button onClick={() => go(val)} className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-start ${indent ? 'ps-7' : ''} ${v === val ? 'bg-black/[.05] font-medium' : 'text-neutral-700 hover:bg-black/[.035]'}`}>
      <span className="shrink-0 text-muted">{icon}</span><span className="min-w-0 flex-1 truncate">{label}</span>
      {!!count && <span className="text-xs text-muted tabular-nums">{count.toLocaleString('ar-EG')}</span>}
    </button>
  )

  return (
    <>
      <PageHeader icon={<IconArchive size={16} />} title="الأرشيف" />
      <div className="flex min-h-0 flex-1">
        <nav className="hidden w-64 shrink-0 flex-col overflow-auto border-e border-line p-2 md:flex" aria-label="أقسام الأرشيف">
          <Node val="all" icon={<IconFiles size={16} />} label="كل المستندات" />
          <Node val="general" icon={<IconBuildingBank size={16} />} label="الأرشيف العام" count={counts.general} />
          <div className="relative my-2">
            <IconSearch size={14} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
            <input className="input h-7 ps-7" placeholder="ابحث عن عميل" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          {(['company', 'individual'] as const).map(t => {
            const list = filtered.filter(c => c.client_type === t)
            return (
              <div key={t} className="mb-1">
                <div className="flex items-center">
                  <button className="btn btn-ghost btn-icon h-8 w-6" aria-label={open[t] ? 'طي' : 'فتح'} onClick={() => setOpen({ ...open, [t]: !open[t] })}>
                    <IconChevronDown size={14} className={`transition-transform ${open[t] ? '' : 'rotate-90'}`} /></button>
                  <div className="flex-1"><Node val={t} icon={t === 'company' ? <IconBuilding size={16} /> : <IconUser size={16} />}
                    label={t === 'company' ? 'الشركات' : 'الأفراد'} count={total(t)} /></div>
                </div>
                {open[t] && (list.length === 0
                  ? <div className="ps-9 py-1 text-xs text-muted">{q ? 'لا نتائج' : 'لا يوجد'}</div>
                  : list.map(c => <Node key={c.id} val={c.id} indent icon={<Avatar name={c.name} size={16} square={t === 'company'} />} label={c.name} count={counts[c.id]} />))}
              </div>
            )
          })}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 items-center gap-2 border-b border-line px-4">
            <select className="input w-auto md:hidden" value={v} onChange={e => go(e.target.value)} aria-label="القسم">
              <option value="all">كل المستندات</option><option value="general">الأرشيف العام</option>
              <option value="company">الشركات</option><option value="individual">الأفراد</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <h2 className="hidden font-semibold md:block">{title}</h2>
            {v === 'general' && <span className="text-muted">مستندات المكتب غير المرتبطة بعميل: تراخيص، عقود المكتب، نماذج.</span>}
            {current && <Link to={`/clients/${current.id}`} className="btn btn-ghost ms-auto"><IconExternalLink size={15} />ملف العميل</Link>}
          </div>
          <DocumentsPanel key={v} scope={scope} clients={clients} />
        </div>
      </div>
    </>
  )
}
