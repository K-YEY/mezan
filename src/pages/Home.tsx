import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { IconLayoutDashboard, IconCalendarEvent, IconFileText } from '@tabler/icons-react'
import { supabase, SERVICE_LABEL, type DocRow, type CaseRow } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Avatar, Empty, PageHeader, Tag, fmtDate } from '../components/ui'

export default function Home() {
  const { name, can } = useAuth()
  const nav = useNavigate()
  const [stats, setStats] = useState({ clients: 0, legal: 0, accounting: 0, shared: 0, docs: 0, open: 0 })
  const [sessions, setSessions] = useState<CaseRow[]>([])
  const [docs, setDocs] = useState<DocRow[]>([])

  useEffect(() => {
    (async () => {
      const [{ data: cs }, { count: docCount }, { data: recent }] = await Promise.all([
        supabase.from('client_services').select('client_id, service'),
        supabase.from('documents').select('id', { count: 'exact', head: true }),
        supabase.from('documents').select('*, clients(name, client_type)').order('created_at', { ascending: false }).limit(8),
      ])
      const { count: clientCount } = await supabase.from('clients').select('id', { count: 'exact', head: true })
      const by = new Map<string, Set<string>>()
      for (const r of cs ?? []) { if (!by.has(r.client_id)) by.set(r.client_id, new Set()); by.get(r.client_id)!.add(r.service) }
      const all = [...by.values()]
      let open = 0
      if (can('legal')) {
        const today = new Date().toISOString().slice(0, 10)
        const [{ data: up }, { count }] = await Promise.all([
          supabase.from('cases').select('*, clients(name)').gte('next_session', today).order('next_session').limit(8),
          supabase.from('cases').select('id', { count: 'exact', head: true }).eq('status', 'open'),
        ])
        setSessions((up ?? []) as CaseRow[]); open = count ?? 0
      }
      setStats({
        clients: clientCount ?? 0, docs: docCount ?? 0, open,
        legal: all.filter(s => s.has('legal')).length, accounting: all.filter(s => s.has('accounting')).length,
        shared: all.filter(s => s.has('legal') && s.has('accounting')).length,
      })
      setDocs((recent ?? []) as DocRow[])
    })()
  }, [])

  const hour = new Date().getHours()
  const Stat = ({ label, value, to }: { label: string; value: number; to: string }) => (
    <Link to={to} className="flex-1 px-4 py-3 transition-colors hover:bg-side">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value.toLocaleString('ar-EG')}</div>
    </Link>
  )

  return (
    <>
      <PageHeader icon={<IconLayoutDashboard size={16} />} title="الرئيسية" />
      <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
        <h2 className="text-lg font-semibold">{hour < 12 ? 'صباح الخير' : 'مساء الخير'}، {name.split(' ')[0]}</h2>

        <div className="flex flex-wrap divide-x divide-x-reverse divide-line overflow-hidden rounded-lg border border-line">
          <Stat label="العملاء" value={stats.clients} to="/clients" />
          <Stat label="عملاء المحاماة" value={stats.legal} to="/clients?s=legal" />
          <Stat label="عملاء المحاسبة" value={stats.accounting} to="/clients?s=accounting" />
          <Stat label="عملاء مشتركون" value={stats.shared} to="/clients?s=both" />
          {can('legal') && <Stat label="قضايا مفتوحة" value={stats.open} to="/cases" />}
          <Stat label="مستندات" value={stats.docs} to="/archive" />
        </div>

        <div className={`grid gap-6 ${can('legal') ? 'lg:grid-cols-2' : ''}`}>
          {can('legal') && (
            <section className="rounded-lg border border-line">
              <h3 className="flex h-10 items-center gap-2 border-b border-line px-4 font-medium"><IconCalendarEvent size={16} className="text-muted" />الجلسات القادمة</h3>
              {sessions.length === 0 ? <Empty icon={<IconCalendarEvent size={18} />} title="لا توجد جلسات قادمة" hint="حدّد تاريخ الجلسة القادمة عند إضافة قضية أو تعديلها." /> :
                <ul>{sessions.map(s => (
                  <li key={s.id} onClick={() => nav(`/clients/${s.client_id}`)} className="row flex items-center gap-3 border-b border-line/70 px-4 py-2.5 last:border-0">
                    <div className="w-20 shrink-0 text-xs font-medium text-ink">{fmtDate(s.next_session)}</div>
                    <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.title}</div>
                      <div className="truncate text-xs text-muted">{s.clients?.name}{s.court && ` — ${s.court}`}</div></div>
                  </li>))}</ul>}
            </section>
          )}
          <section className="rounded-lg border border-line">
            <h3 className="flex h-10 items-center gap-2 border-b border-line px-4 font-medium"><IconFileText size={16} className="text-muted" />آخر المستندات</h3>
            {docs.length === 0 ? <Empty icon={<IconFileText size={18} />} title="الأرشيف فارغ" hint="ارفع أول مستند من صفحة الأرشيف أو من ملف العميل." /> :
              <ul>{docs.map(d => (
                <li key={d.id} onClick={() => nav(d.client_id ? `/clients/${d.client_id}` : '/archive?v=general')} className="row flex items-center gap-3 border-b border-line/70 px-4 py-2.5 last:border-0">
                  <Avatar name={d.clients?.name ?? 'م'} size={22} square={d.clients?.client_type !== 'individual'} />
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{d.title}</div>
                    <div className="truncate text-xs text-muted">{d.clients?.name ?? 'الأرشيف العام'} — {d.category}</div></div>
                  <Tag tone={d.service}>{SERVICE_LABEL[d.service]}</Tag>
                </li>))}</ul>}
          </section>
        </div>
      </div>
    </>
  )
}
