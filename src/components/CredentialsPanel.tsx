import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  IconLock, IconLockOpen, IconPlus, IconSearch, IconCopy, IconEye, IconEyeOff, IconExternalLink, IconKey, IconPencil, IconTrash, IconLoader2, IconShieldLock,
} from '@tabler/icons-react'
import { supabase, SERVICE_LABEL } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useVault } from '../lib/vault'
import { Avatar, Empty, Field, Modal, Skeleton, Tag, fmtDate, useToast } from './ui'

interface Cred {
  id: string; client_id: string | null; service: 'legal' | 'accounting' | 'shared'; platform: string; url: string | null
  username: string | null; secret: string | null; note: string | null; updated_at: string
  clients?: { name: string; client_type: string } | null
}
const PLATFORMS = ['بوابة الضرائب المصرية', 'منظومة الفاتورة الإلكترونية', 'التأمينات الاجتماعية', 'الشهر العقاري', 'السجل التجاري',
  'بوابة مصر الرقمية', 'البريد الإلكتروني', 'البنك', 'التوقيع الإلكتروني', 'أخرى']

export default function CredentialsPanel({ clientId }: { clientId?: string }) {
  const vault = useVault()
  if (vault.state === 'loading') return <Skeleton />
  if (vault.state !== 'open') return <VaultGate />
  return <List clientId={clientId} />
}

/* ---------- فتح / إنشاء الخزنة ---------- */
function VaultGate() {
  const vault = useVault()
  const { role } = useAuth()
  const toast = useToast()
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const creating = vault.state === 'none'

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('')
    if (creating) {
      if (pass.length < 10) return setErr('كلمة سر الخزنة 10 أحرف على الأقل.')
      if (pass !== pass2) return setErr('كلمتا السر غير متطابقتين.')
      setBusy(true)
      try { await vault.setup(pass); toast('تم إنشاء الخزنة') } catch (x) { setErr((x as Error).message) }
    } else {
      setBusy(true)
      if (!(await vault.unlock(pass))) setErr('كلمة سر الخزنة غير صحيحة.')
    }
    setBusy(false); setPass(''); setPass2('')
  }

  if (creating && role !== 'admin') return (
    <Empty icon={<IconShieldLock size={18} />} title="الخزنة لم تُنشأ بعد" hint="يجب أن ينشئ مدير المكتب الخزنة ويحدد كلمة سرها أولا." />
  )
  return (
    <div className="flex flex-1 items-start justify-center px-4 py-16">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-[#d9c08a]"><IconLock size={22} /></div>
        <h2 className="text-base font-semibold">{creating ? 'إنشاء خزنة حسابات العملاء' : 'الخزنة مقفولة'}</h2>
        <p className="text-muted">{creating
          ? 'اختر كلمة سر للخزنة وشاركها مع من يحتاجها في المكتب فقط. كلمات المرور تُشفَّر بها قبل حفظها، ولا يمكن استرجاعها إذا ضاعت كلمة السر.'
          : 'أدخل كلمة سر الخزنة لعرض كلمات المرور. تُقفل تلقائيا بعد ١٠ دقائق بدون استخدام.'}</p>
        <input type="password" dir="ltr" autoFocus autoComplete={creating ? 'new-password' : 'off'} className="input h-10 text-center" placeholder="كلمة سر الخزنة" value={pass} onChange={e => setPass(e.target.value)} required />
        {creating && <input type="password" dir="ltr" autoComplete="new-password" className="input h-10 text-center" placeholder="تأكيد كلمة السر" value={pass2} onChange={e => setPass2(e.target.value)} required />}
        {err && <p role="alert" className="text-red-700">{err}</p>}
        <button className="btn btn-primary h-10 w-full justify-center" disabled={busy}>{busy ? <IconLoader2 size={16} className="animate-spin" /> : <IconLockOpen size={16} />}{creating ? 'إنشاء الخزنة' : 'فتح الخزنة'}</button>
      </form>
    </div>
  )
}

/* ---------- القائمة ---------- */
function List({ clientId }: { clientId?: string }) {
  const vault = useVault()
  const toast = useToast()
  const nav = useNavigate()
  const [rows, setRows] = useState<Cred[] | null>(null)
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Cred | 'new' | null>(null)
  const [shown, setShown] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    let query = supabase.from('credentials').select('*, clients(name, client_type)').order('platform')
    if (clientId) query = query.eq('client_id', clientId)
    const { data, error } = await query
    if (error) toast(error.message, 'err'); else setRows((data ?? []) as Cred[])
  }, [clientId])
  useEffect(() => { load() }, [load])

  const list = useMemo(() => (rows ?? []).filter(r => {
    const t = q.trim()
    return !t || [r.platform, r.username, r.note, r.clients?.name, r.url].some(v => (v ?? '').includes(t))
  }), [rows, q])

  async function reveal(r: Cred) {
    if (shown[r.id] !== undefined) { const s = { ...shown }; delete s[r.id]; return setShown(s) }
    try { setShown({ ...shown, [r.id]: r.secret ? await vault.decrypt(r.secret) : '' }) } catch { toast('تعذّر فك التشفير. ربما شُفّرت بكلمة سر مختلفة.', 'err') }
  }
  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text); vault.touch(); toast(`تم نسخ ${what}`)
  }
  async function copySecret(r: Cred) {
    if (!r.secret) return
    try { await copy(await vault.decrypt(r.secret), 'كلمة المرور') } catch { toast('تعذّر فك التشفير', 'err') }
  }
  async function remove(r: Cred) {
    if (!confirm(`حذف حساب "${r.platform}" نهائيا؟`)) return
    const { error } = await supabase.from('credentials').delete().eq('id', r.id)
    if (error) return toast(error.message, 'err')
    toast('تم حذف الحساب'); load()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="relative w-full max-w-64">
          <IconSearch size={15} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
          <input className="input ps-8" placeholder="ابحث بالمنصة أو اسم المستخدم أو العميل" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <button className="btn btn-ghost ms-auto" onClick={vault.lock}><IconLock size={15} />قفل الخزنة</button>
        <button className="btn btn-primary" onClick={() => setForm('new')}><IconPlus size={15} />حساب جديد</button>
      </div>
      {!rows ? <Skeleton /> : list.length === 0 ? (
        <Empty icon={<IconKey size={18} />} title={rows.length ? 'لا توجد نتائج' : 'لا توجد حسابات محفوظة'}
          hint={rows.length ? undefined : 'احفظ بيانات دخول العملاء على المنصات: الضرائب، التأمينات، الفاتورة الإلكترونية وغيرها.'} />
      ) : (
        <table className="w-full">
          <thead><tr>
            <th className="th">المنصة</th>{!clientId && <th className="th">العميل</th>}
            <th className="th">اسم المستخدم</th><th className="th">كلمة المرور</th><th className="th hidden lg:table-cell">ملاحظة</th><th className="th w-20" />
          </tr></thead>
          <tbody>
            {list.map(r => (
              <tr key={r.id} className="hover:bg-[#fafaf9]">
                <td className="td"><div className="flex items-center gap-1.5 font-medium">{r.platform}
                  {r.url && <a href={/^https?:/.test(r.url) ? r.url : `https://${r.url}`} target="_blank" rel="noreferrer noopener" className="text-muted hover:text-ink" aria-label="فتح الموقع"><IconExternalLink size={14} /></a>}</div>
                  <div className="flex items-center gap-1 text-xs text-muted"><Tag tone={r.service}>{SERVICE_LABEL[r.service]}</Tag> تحديث {fmtDate(r.updated_at)}</div></td>
                {!clientId && <td className="td">{r.clients
                  ? <button className="flex items-center gap-1.5 hover:underline" onClick={() => nav(`/clients/${r.client_id}`)}><Avatar name={r.clients.name} size={18} square={r.clients.client_type === 'company'} />{r.clients.name}</button>
                  : <span className="text-muted">حساب المكتب</span>}</td>}
                <td className="td"><span className="flex items-center gap-1" dir="ltr"><span className="truncate">{r.username || '—'}</span>
                  {r.username && <button className="btn btn-ghost btn-icon h-6 w-6" aria-label="نسخ اسم المستخدم" onClick={() => copy(r.username!, 'اسم المستخدم')}><IconCopy size={13} /></button>}</span></td>
                <td className="td">{r.secret ? <span className="flex items-center gap-1" dir="ltr">
                  <span className="min-w-20 font-mono text-xs">{shown[r.id] ?? '••••••••'}</span>
                  <button className="btn btn-ghost btn-icon h-6 w-6" aria-label={shown[r.id] !== undefined ? 'إخفاء' : 'إظهار'} onClick={() => reveal(r)}>{shown[r.id] !== undefined ? <IconEyeOff size={13} /> : <IconEye size={13} />}</button>
                  <button className="btn btn-ghost btn-icon h-6 w-6" aria-label="نسخ كلمة المرور" onClick={() => copySecret(r)}><IconCopy size={13} /></button>
                </span> : <span className="text-muted">—</span>}</td>
                <td className="td hidden max-w-64 truncate text-neutral-600 lg:table-cell" title={r.note ?? ''}>{r.note}</td>
                <td className="td whitespace-nowrap text-end">
                  <button className="btn btn-ghost btn-icon" aria-label="تعديل" onClick={() => setForm(r)}><IconPencil size={15} /></button>
                  <button className="btn btn-ghost btn-icon" aria-label="حذف" onClick={() => remove(r)}><IconTrash size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {form && <CredForm cred={form === 'new' ? undefined : form} clientId={clientId} onClose={() => setForm(null)}
        onDone={() => { setForm(null); setShown({}); toast('تم حفظ الحساب'); load() }} />}
    </div>
  )
}

function CredForm({ cred, clientId, onClose, onDone }: { cred?: Cred; clientId?: string; onClose: () => void; onDone: () => void }) {
  const vault = useVault()
  const { can } = useAuth()
  const toast = useToast()
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [client, setClient] = useState(cred?.client_id ?? clientId ?? '')
  const [platform, setPlatform] = useState(cred?.platform ?? '')
  const [url, setUrl] = useState(cred?.url ?? '')
  const [username, setUsername] = useState(cred?.username ?? '')
  const [secret, setSecret] = useState('')
  const [show, setShow] = useState(false)
  const [note, setNote] = useState(cred?.note ?? '')
  const [service, setService] = useState(cred?.service ?? (can('accounting') ? 'accounting' : can('legal') ? 'legal' : 'shared'))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!clientId) supabase.from('clients').select('id, name').order('name').then(({ data }) => setClients(data ?? []))
    if (cred?.secret) vault.decrypt(cred.secret).then(setSecret).catch(() => {})
  }, [])

  function generate() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*?'
    const r = crypto.getRandomValues(new Uint32Array(16))
    setSecret(Array.from(r, x => chars[x % chars.length]).join('')); setShow(true)
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true)
    try {
      const row = {
        client_id: client || null, service, platform: platform.trim(), url: url.trim() || null, username: username.trim() || null,
        secret: secret ? await vault.encrypt(secret) : null, note: note.trim() || null,
      }
      const { error } = cred ? await supabase.from('credentials').update(row).eq('id', cred.id) : await supabase.from('credentials').insert(row)
      if (error) throw error
      onDone()
    } catch (x) { toast((x as Error).message, 'err') }
    setBusy(false)
  }

  return (
    <Modal title={cred ? 'تعديل حساب' : 'حساب جديد'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" autoComplete="off">
        {!clientId && <Field label="العميل"><select className="input" value={client} onChange={e => setClient(e.target.value)}>
          <option value="">حساب خاص بالمكتب</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="المنصة"><input className="input" list="platforms" required autoFocus value={platform} onChange={e => setPlatform(e.target.value)} />
            <datalist id="platforms">{PLATFORMS.map(p => <option key={p} value={p} />)}</datalist></Field>
          <Field label="يظهر لقسم"><select className="input" value={service} onChange={e => setService(e.target.value as Cred['service'])}>
            {can('accounting') && <option value="accounting">المحاسبة</option>}{can('legal') && <option value="legal">المحاماة</option>}<option value="shared">الكل</option></select></Field>
        </div>
        <Field label="رابط الموقع"><input className="input text-start" dir="ltr" placeholder="eta.gov.eg" value={url} onChange={e => setUrl(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="اسم المستخدم / البريد"><input className="input text-start" dir="ltr" autoComplete="off" value={username} onChange={e => setUsername(e.target.value)} /></Field>
          <div>
            <span className="label">كلمة المرور</span>
            <div className="relative">
              <input type={show ? 'text' : 'password'} className="input pe-16 text-start font-mono" dir="ltr" autoComplete="new-password" value={secret} onChange={e => setSecret(e.target.value)} />
              <div className="absolute inset-y-0 left-1 flex items-center">
                <button type="button" className="btn btn-ghost btn-icon h-6 w-6" aria-label={show ? 'إخفاء' : 'إظهار'} onClick={() => setShow(!show)}>{show ? <IconEyeOff size={13} /> : <IconEye size={13} />}</button>
                <button type="button" className="btn btn-ghost btn-icon h-6 w-6" title="توليد كلمة مرور قوية" aria-label="توليد كلمة مرور" onClick={generate}><IconKey size={13} /></button>
              </div>
            </div>
          </div>
        </div>
        <Field label="ملاحظة"><textarea className="input" rows={3} placeholder="مثال: رقم التسجيل، سؤال الأمان، الموظف المسؤول" value={note} onChange={e => setNote(e.target.value)} /></Field>
        <p className="text-xs text-muted">كلمة المرور تُشفَّر قبل الحفظ. الملاحظة تُحفظ كنص عادي، فلا تكتب فيها كلمات مرور.</p>
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>إلغاء</button>
          <button className="btn btn-primary" disabled={busy}>{busy && <IconLoader2 size={15} className="animate-spin" />}حفظ الحساب</button></div>
      </form>
    </Modal>
  )
}
