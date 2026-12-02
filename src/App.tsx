import { useState, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  IconLayoutDashboard, IconUsers, IconArchive, IconGavel, IconCalculator, IconSettings, IconLogout, IconMenu2, IconFileInvoice, IconLock,
} from '@tabler/icons-react'
import { VaultProvider } from './lib/vault'
import { PageHeader } from './components/ui'
import InvoicesList from './components/InvoicesList'
import CredentialsPanel from './components/CredentialsPanel'
import { PrintInvoice, PrintStatement } from './pages/Print'
import { useAuth } from './lib/auth'
import { supabase, ROLE_LABEL } from './lib/supabase'
import { Avatar, Logo, Skeleton } from './components/ui'
import Login from './pages/Login'
import Home from './pages/Home'
import Clients from './pages/Clients'
import ClientDetail from './pages/ClientDetail'
import Archive from './pages/Archive'
import Cases from './pages/Cases'
import Accounting from './pages/Accounting'
import Members from './pages/Members'
import ImportClients from './pages/ImportClients'

function Item({ to, icon, children, onClick }: { to: string; icon: ReactNode; children: ReactNode; onClick?: () => void }) {
  return (
    <NavLink to={to} onClick={onClick} className={({ isActive }) =>
      `flex h-8 items-center gap-2 rounded-md px-2 text-[13px] transition-colors ${isActive ? 'bg-black/[.05] font-medium text-neutral-900' : 'text-neutral-600 hover:bg-black/[.035]'}`}>
      <span className="text-neutral-500">{icon}</span>{children}
    </NavLink>
  )
}
const Section = ({ children }: { children: ReactNode }) => <div className="mt-4 mb-1 px-2 text-xs text-muted">{children}</div>

export default function App() {
  const { session, role, name, loading, can } = useAuth()
  const [menu, setMenu] = useState(false)
  const loc = useLocation()

  if (loading) return <div className="mx-auto max-w-md pt-24"><Skeleton rows={4} /></div>
  if (!session) return <Login />
  if (!role) return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Logo size={40} />
      <div className="text-sm font-medium">حسابك غير مفعّل بعد</div>
      <div className="max-w-xs text-muted">اطلب من مدير المكتب تفعيل حسابك وتحديد صلاحيتك.</div>
      <button className="btn" onClick={() => supabase.auth.signOut()}>تسجيل الخروج</button>
    </div>
  )

  // صفحات الطباعة بدون إطار التطبيق
  if (loc.pathname.startsWith('/print/')) return (
    <Routes>
      {can('accounting') && <Route path="/print/invoice/:id" element={<PrintInvoice />} />}
      {can('accounting') && <Route path="/print/statement/:id" element={<PrintStatement />} />}
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  )

  const close = () => setMenu(false)
  const I = 16
  return (
    <VaultProvider>
    <div className="flex h-full">
      {menu && <div className="fixed inset-0 z-30 bg-black/20 md:hidden" onClick={close} />}
      <aside className={`fixed inset-y-0 right-0 z-40 flex w-60 shrink-0 flex-col bg-side px-2 pb-2 transition-transform md:static md:translate-x-0 ${menu ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex h-12 items-center gap-2 px-2">
          <Logo size={22} />
          <span className="text-sm font-semibold">ميزان</span>
          <span className="text-xs text-muted">محاماة ومحاسبة</span>
        </div>
        <nav className="flex flex-col gap-px">
          <Item to="/home" icon={<IconLayoutDashboard size={I} />} onClick={close}>الرئيسية</Item>
          <Item to="/clients" icon={<IconUsers size={I} />} onClick={close}>العملاء</Item>
          <Item to="/archive" icon={<IconArchive size={I} />} onClick={close}>الأرشيف</Item>
          {(can('legal') || can('accounting')) && <Section>الأقسام</Section>}
          {can('legal') && <Item to="/cases" icon={<IconGavel size={I} />} onClick={close}>القضايا</Item>}
          {can('accounting') && <Item to="/invoices" icon={<IconFileInvoice size={I} />} onClick={close}>الفواتير والتحصيل</Item>}
          {can('accounting') && <Item to="/accounting" icon={<IconCalculator size={I} />} onClick={close}>المحاسبة</Item>}
          <Item to="/vault" icon={<IconLock size={I} />} onClick={close}>خزنة الحسابات</Item>
          {role === 'admin' && <><Section>الإدارة</Section>
            <Item to="/settings" icon={<IconSettings size={I} />} onClick={close}>الإعدادات</Item></>}
        </nav>
        <div className="mt-auto flex items-center gap-2 rounded-md px-2 py-1.5">
          <Avatar name={name || '?'} size={26} square />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-medium">{name}</div>
            <div className="text-xs text-muted">{ROLE_LABEL[role]}</div>
          </div>
          <button className="btn btn-ghost btn-icon" title="تسجيل الخروج" aria-label="تسجيل الخروج" onClick={() => supabase.auth.signOut()}><IconLogout size={16} /></button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col md:my-2 md:ms-0 md:me-2 md:rounded-xl md:border md:border-line bg-white md:overflow-hidden">
        <button className="btn btn-ghost btn-icon m-2 md:hidden" onClick={() => setMenu(true)} aria-label="القائمة"><IconMenu2 size={18} /></button>
        <div className="flex min-h-0 flex-1 flex-col overflow-auto">
          <Routes>
            <Route path="/" element={<Navigate to="/home" replace />} />
            <Route path="/home" element={<Home />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/clients/import" element={<ImportClients />} />
            <Route path="/clients/:id" element={<ClientDetail />} />
            <Route path="/archive" element={<Archive />} />
            {can('legal') && <Route path="/cases" element={<Cases />} />}
            {can('accounting') && <Route path="/accounting" element={<Accounting />} />}
            {can('accounting') && <Route path="/invoices" element={<><PageHeader icon={<IconFileInvoice size={16} />} title="الفواتير والتحصيل" /><InvoicesList /></>} />}
            <Route path="/vault" element={<><PageHeader icon={<IconLock size={16} />} title="خزنة حسابات العملاء" /><CredentialsPanel /></>} />
            {role === 'admin' && <Route path="/settings" element={<Members />} />}
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Routes>
        </div>
      </main>
    </div>
    </VaultProvider>
  )
}
