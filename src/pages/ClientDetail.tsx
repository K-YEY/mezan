import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { IconUsers, IconChevronLeft, IconPencil, IconArchive, IconGavel, IconId, IconPhone, IconMail, IconMapPin, IconNotes, IconPlus, IconNotebook, IconFileInvoice, IconReceipt, IconKey } from '@tabler/icons-react'
import { supabase, SERVICE_LABEL, CASE_STATUS, type Client, type CaseRow } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Avatar, Empty, Skeleton, Tag, fmtDate, useToast } from '../components/ui'
import DocumentsPanel from '../components/DocumentsPanel'
import { ClientForm } from './Clients'
import { CaseForm } from './Cases'
import EntriesList from '../components/EntriesList'
import InvoicesList from '../components/InvoicesList'
import ClientStatement from '../components/ClientStatement'
import CredentialsPanel from '../components/CredentialsPanel'

type Tab = 'docs' | 'cases' | 'entries' | 'invoices' | 'statement' | 'accounts'

export default function ClientDetail() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const [c, setC] = useState<Client | null>(null)
  const [cases, setCases] = useState<CaseRow[]>([])
  const [tab, setTab] = useState<Tab>('docs')
  const [edit, setEdit] = useState(false)
  const [newCase, setNewCase] = useState(false)

  async function load() {
    const { data, error } = await supabase.from('clients').select('*, client_services(service, status)').eq('id', id!).single()
    if (error) return toast(error.message, 'err')
    setC(data as Client)
    if (can('legal')) {
      const r = await supabase.from('cases').select('*').eq('client_id', id!).order('created_at', { ascending: false })
      setCases((r.data ?? []) as CaseRow[])
    }
  }
  useEffect(() => { load() }, [id])

  if (!c) return <Skeleton />

  const TabBtn = ({ t, icon, children }: { t: Tab; icon: ReactNode; children: ReactNode }) => (
    <button onClick={() => setTab(t)} className={`-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 ${tab === t ? 'border-neutral-900 font-medium text-neutral-900' : 'border-transparent text-muted hover:text-neutral-800'}`}>{icon}{children}</button>
  )
  const Info = ({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) => (
    <div className="flex items-start gap-2 py-1.5">
      <span className="mt-0.5 text-muted" title={label}>{icon}</span>
      <div className="min-w-0"><div className="text-xs text-muted">{label}</div><div className="break-words">{children || '—'}</div></div>
    </div>
  )

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-line px-4 text-sm">
        <Link to="/clients" className="flex items-center gap-1.5 text-muted hover:text-neutral-800"><IconUsers size={16} />العملاء</Link>
        <IconChevronLeft size={14} className="text-muted" />
        <span className="font-semibold">{c.name}</span>
        <button className="btn ms-auto" onClick={() => setEdit(true)}><IconPencil size={15} />تعديل</button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-line p-5 lg:w-72 lg:border-b-0 lg:border-e">
          <Avatar name={c.name} size={44} square={c.client_type === 'company'} />
          <h1 className="mt-3 text-base font-semibold">{c.name}</h1>
          <div className="mt-1 text-muted">{c.client_type === 'company' ? 'شركة' : 'فرد'}</div>
          <div className="mt-3 flex gap-1">{c.client_services.map(s => <Tag key={s.service} tone={s.service}>{SERVICE_LABEL[s.service]}</Tag>)}</div>
          <div className="mt-4 border-t border-line pt-3">
            <Info icon={<IconId size={15} />} label={c.client_type === 'company' ? 'السجل التجاري' : 'الرقم القومي'}>{c.national_id}</Info>
            <Info icon={<IconPhone size={15} />} label="الهاتف">{c.phone && <a dir="ltr" href={`tel:${c.phone}`} className="hover:underline">{c.phone}</a>}</Info>
            <Info icon={<IconMail size={15} />} label="البريد">{c.email && <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a>}</Info>
            <Info icon={<IconMapPin size={15} />} label="العنوان">{c.address}</Info>
            <Info icon={<IconNotes size={15} />} label="ملاحظات">{c.notes && <span className="whitespace-pre-line">{c.notes}</span>}</Info>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 overflow-x-auto overflow-y-hidden border-b border-line px-3">
            <TabBtn t="docs" icon={<IconArchive size={15} />}>الأرشيف</TabBtn>
            {can('legal') && <TabBtn t="cases" icon={<IconGavel size={15} />}>القضايا <span className="text-muted">{cases.length}</span></TabBtn>}
            {can('accounting') && <TabBtn t="invoices" icon={<IconFileInvoice size={15} />}>الفواتير</TabBtn>}
            {can('accounting') && <TabBtn t="statement" icon={<IconReceipt size={15} />}>كشف الحساب</TabBtn>}
            {can('accounting') && <TabBtn t="entries" icon={<IconNotebook size={15} />}>القيود</TabBtn>}
            <TabBtn t="accounts" icon={<IconKey size={15} />}>الحسابات والباسوردات</TabBtn>
          </div>
          {tab === 'entries' && <EntriesList clientId={c.id} />}
          {tab === 'invoices' && <InvoicesList clientId={c.id} />}
          {tab === 'statement' && <ClientStatement clientId={c.id} />}
          {tab === 'accounts' && <CredentialsPanel clientId={c.id} />}
          {tab === 'docs' && <DocumentsPanel scope={{ kind: 'client', id: c.id }} />}
          {tab === 'cases' && (
            <>
              <div className="flex justify-end px-4 py-2"><button className="btn" onClick={() => setNewCase(true)}><IconPlus size={15} />قضية</button></div>
              {cases.length === 0 ? <Empty icon={<IconGavel size={18} />} title="لا توجد قضايا لهذا العميل" /> : (
                <table className="w-full">
                  <thead><tr><th className="th">القضية</th><th className="th">الرقم</th><th className="th">المحكمة</th><th className="th">الحالة</th><th className="th">الجلسة القادمة</th></tr></thead>
                  <tbody>{cases.map(k => (
                    <tr key={k.id}><td className="td font-medium">{k.title}</td><td className="td">{k.case_number ?? '—'}</td><td className="td">{k.court ?? '—'}</td>
                      <td className="td"><Tag tone={k.status}>{CASE_STATUS[k.status]}</Tag></td><td className="td">{fmtDate(k.next_session)}</td></tr>))}</tbody>
                </table>
              )}
            </>
          )}
        </section>
      </div>
      {edit && <ClientForm client={c} onClose={() => setEdit(false)} onDone={() => { setEdit(false); toast('تم حفظ التعديلات'); load() }} />}
      {newCase && <CaseForm clientId={c.id} onClose={() => setNewCase(false)} onDone={() => { setNewCase(false); toast('تمت إضافة القضية'); load() }} />}
    </>
  )
}
