import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { supabase } from './supabase'

// خزنة كلمات المرور: التشفير يتم بالكامل في المتصفح (AES-GCM 256، مفتاح مشتق من كلمة سر الخزنة بـ PBKDF2).
// قاعدة البيانات تخزن النص المشفّر فقط. كلمة سر الخزنة لا تُرسَل ولا تُحفَظ في أي مكان.
const ITER = 310_000
const CHECK = 'mezan-vault-ok'
const IDLE_MS = 10 * 60 * 1000 // قفل تلقائي بعد 10 دقائق بدون استخدام

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

async function derive(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function enc(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))
  return `v1:${b64(iv)}:${b64(ct)}`
}
async function dec(key: CryptoKey, cipher: string) {
  const [v, iv, ct] = cipher.split(':')
  if (v !== 'v1') throw new Error('صيغة غير معروفة')
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) as BufferSource }, key, unb64(ct) as BufferSource)
  return new TextDecoder().decode(pt)
}

type State = 'loading' | 'none' | 'locked' | 'open'
interface Ctx {
  state: State
  setup: (pass: string) => Promise<void>
  unlock: (pass: string) => Promise<boolean>
  lock: () => void
  encrypt: (t: string) => Promise<string>
  decrypt: (c: string) => Promise<string>
  touch: () => void
}
const VaultCtx = createContext<Ctx>({} as Ctx)
export const useVault = () => useContext(VaultCtx)

export function VaultProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('loading')
  const key = useRef<CryptoKey | null>(null)
  const timer = useRef<number>(0)

  const lock = useCallback(() => { key.current = null; setState(s => (s === 'open' ? 'locked' : s)) }, [])
  const touch = useCallback(() => { clearTimeout(timer.current); timer.current = window.setTimeout(lock, IDLE_MS) }, [lock])

  useEffect(() => {
    supabase.from('vault_meta').select('id').maybeSingle().then(({ data }) => setState(data ? 'locked' : 'none'))
    return () => clearTimeout(timer.current)
  }, [])

  async function setup(pass: string) {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const k = await derive(pass, salt)
    const { error } = await supabase.from('vault_meta').insert({ id: 1, salt: b64(salt), check_cipher: await enc(k, CHECK) })
    if (error) throw new Error(error.code === '42501' ? 'إنشاء الخزنة متاح لمدير المكتب فقط' : error.message)
    key.current = k; setState('open'); touch()
  }
  async function unlock(pass: string) {
    const { data } = await supabase.from('vault_meta').select('salt, check_cipher').single()
    if (!data) return false
    const k = await derive(pass, unb64(data.salt))
    try { if (await dec(k, data.check_cipher) !== CHECK) return false } catch { return false }
    key.current = k; setState('open'); touch(); return true
  }
  const need = () => { if (!key.current) throw new Error('الخزنة مقفولة'); touch(); return key.current }
  const encrypt = async (t: string) => enc(need(), t)
  const decrypt = async (c: string) => dec(need(), c)

  return <VaultCtx.Provider value={{ state, setup, unlock, lock, encrypt, decrypt, touch }}>{children}</VaultCtx.Provider>
}
