import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, type Role } from './supabase'

interface Ctx {
  session: Session | null
  role: Role | null
  name: string
  loading: boolean
  can: (svc: 'legal' | 'accounting') => boolean
}
const AuthCtx = createContext<Ctx>({} as Ctx)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<Role | null>(null)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setRole(null); return }
    supabase.from('profiles').select('role, full_name').eq('id', session.user.id).single()
      .then(({ data }) => { setRole((data?.role as Role) ?? null); setName(data?.full_name ?? ''); setLoading(false) })
  }, [session])

  const can = (svc: 'legal' | 'accounting') =>
    role === 'admin' || (svc === 'legal' && role === 'lawyer') || (svc === 'accounting' && role === 'accountant')

  return <AuthCtx.Provider value={{ session, role, name, loading, can }}>{children}</AuthCtx.Provider>
}
