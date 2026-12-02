import { useState, type FormEvent } from 'react'
import { IconEye, IconEyeOff, IconLoader2 } from '@tabler/icons-react'
import { supabase } from '../lib/supabase'
import { Logo } from '../components/ui'

const ERR: Record<string, string> = {
  'Invalid login credentials': 'الإيميل أو كلمة المرور غير صحيحة.',
  'Email not confirmed': 'الحساب لم يُفعّل بعد. تواصل مع مدير المكتب.',
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setMsg(ERR[error.message] ?? 'تعذّر تسجيل الدخول. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.')
    setBusy(false)
  }

  return (
    <div className="grid h-full md:grid-cols-[1fr_minmax(0,46%)]">
      <div className="flex flex-col px-6 py-6 md:px-14">
        <div className="flex items-center gap-2"><Logo size={26} /><span className="text-sm font-semibold">ميزان</span></div>
        <form onSubmit={submit} className="m-auto w-full max-w-[340px] space-y-4">
          <div className="mb-6">
            <h1 className="text-xl font-semibold">تسجيل الدخول</h1>
            <p className="mt-1 text-muted">ادخل بحساب المكتب الذي أنشأه لك المدير.</p>
          </div>
          <label className="block"><span className="label">البريد الإلكتروني</span>
            <input type="email" dir="ltr" autoComplete="username" autoFocus className="input h-10 text-start" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label className="block"><span className="label">كلمة المرور</span>
            <div className="relative">
              <input type={show ? 'text' : 'password'} dir="ltr" autoComplete="current-password" className="input h-10 pe-10 text-start" value={password} onChange={e => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="absolute inset-y-0 left-0 flex w-10 items-center justify-center text-muted hover:text-neutral-700">
                {show ? <IconEyeOff size={16} /> : <IconEye size={16} />}</button>
            </div></label>
          {msg && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{msg}</p>}
          <button className="btn btn-primary h-10 w-full justify-center text-sm" disabled={busy}>
            {busy && <IconLoader2 size={16} className="animate-spin" />}تسجيل الدخول</button>
          <p className="text-center text-xs text-muted">نسيت كلمة المرور؟ تواصل مع مدير المكتب لإعادة تعيينها.</p>
        </form>
      </div>
      <div className="relative hidden overflow-hidden bg-ink md:block">
        <svg className="absolute inset-0 h-full w-full opacity-[.07]" aria-hidden><defs><pattern id="g" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0v28" fill="none" stroke="#fff" /></pattern></defs><rect width="100%" height="100%" fill="url(#g)" /></svg>
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <svg viewBox="0 0 200 140" className="mb-10 w-56 text-[#d9c08a]" aria-hidden>
            <path d="M100 10v110M60 125h80M30 35h140" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />
            <path d="M30 35 12 80h36zM170 35l-18 45h36z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" fill="none" />
            <path d="M12 80a18 10 0 0036 0M152 80a18 10 0 0036 0" fill="#a8843a" />
            <circle cx="100" cy="10" r="5" fill="currentColor" />
          </svg>
          <p className="max-w-sm text-2xl font-semibold leading-snug">ملفات العملاء والقضايا والحسابات في مكان واحد.</p>
          <p className="mt-3 max-w-sm text-white/60">أرشيف موحّد للمكتب، بصلاحيات منفصلة لقسمي المحاماة والمحاسبة.</p>
        </div>
      </div>
    </div>
  )
}
