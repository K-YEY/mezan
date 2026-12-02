import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  IconSearch, IconUpload, IconFileText, IconFileTypePdf, IconPhoto, IconFileSpreadsheet, IconFile, IconDownload,
  IconTrash, IconCloudUpload, IconHistory, IconLoader2, IconExternalLink, IconX, IconCheck,
} from '@tabler/icons-react'
import { supabase, CATEGORIES, SERVICE_LABEL, type DocRow, type CaseRow } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Avatar, Drawer, Empty, Field, Modal, Skeleton, Tag, fmtDate, fmtSize, useToast } from './ui'
import { compressFile, isCompressible, type Level } from '../lib/compress'

const MAX_BYTES = 50 * 1024 * 1024 // حد الملف الواحد في خطة Supabase المجانية

export type Scope =
  | { kind: 'all' }                                        // كل المستندات
  | { kind: 'general' }                                    // الأرشيف العام (بدون عميل)
  | { kind: 'type'; type: 'company' | 'individual' }       // كل مستندات الشركات / الأفراد
  | { kind: 'client'; id: string }                         // ملف عميل واحد

type ClientOpt = { id: string; name: string; client_type?: string }
interface Props { scope: Scope; clients?: ClientOpt[] }
const GENERAL = '__general'

function FileIcon({ name, size = 16 }: { name: string; size?: number }) {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return <IconFileTypePdf size={size} className="text-red-700" />
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'].includes(ext)) return <IconPhoto size={size} className="text-[#2e5e7e]" />
  if (['xls', 'xlsx', 'csv'].includes(ext)) return <IconFileSpreadsheet size={size} className="text-[#1e6b4e]" />
  if (['doc', 'docx', 'txt'].includes(ext)) return <IconFileText size={size} className="text-ink" />
  return <IconFile size={size} className="text-muted" />
}

export default function DocumentsPanel({ scope, clients }: Props) {
  const clientId = scope.kind === 'client' ? scope.id : undefined
  const showClientCol = scope.kind !== 'client' && scope.kind !== 'general'
  // العميل عند الرفع: ثابت (ملف عميل)، أو الأرشيف العام، أو يُختار من القائمة
  const uploadClient: string | null | undefined = scope.kind === 'client' ? scope.id : scope.kind === 'general' ? null : undefined
  const uploadClients = scope.kind === 'type' ? clients?.filter(c => c.client_type === scope.type) : clients
  const scopeKey = JSON.stringify(scope)
  const { can } = useAuth()
  const toast = useToast()
  const [all, setAll] = useState<DocRow[] | null>(null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [svc, setSvc] = useState('')
  const [files, setFiles] = useState<File[] | null>(null)
  const [newVersionOf, setNewVersionOf] = useState<DocRow | null>(null)
  const [preview, setPreview] = useState<DocRow | null>(null)
  const [drag, setDrag] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setAll(null)
    const sel = scope.kind === 'type' ? '*, clients!inner(name, client_type)' : '*, clients(name, client_type)'
    let query = supabase.from('documents').select(sel).order('created_at', { ascending: false }).limit(1000)
    if (scope.kind === 'client') query = query.eq('client_id', scope.id)
    if (scope.kind === 'general') query = query.is('client_id', null)
    if (scope.kind === 'type') query = query.eq('clients.client_type', scope.type)
    const { data, error } = await query
    if (error) toast(error.message, 'err'); else setAll((data ?? []) as unknown as DocRow[])
  }, [scopeKey])
  useEffect(() => { load() }, [load])

  // نعرض آخر إصدار فقط، والإصدارات القديمة تظهر في سجل المستند
  const replaced = useMemo(() => new Set((all ?? []).map(d => d.replaces_id).filter(Boolean)), [all])
  const docs = useMemo(() => (all ?? []).filter(d => {
    if (replaced.has(d.id)) return false
    if (cat && d.category !== cat) return false
    if (svc && d.service !== svc) return false
    const t = q.trim()
    return !t || d.title.includes(t) || d.file_name.includes(t) || d.tags.some(x => x.includes(t)) || (d.clients?.name ?? '').includes(t)
  }), [all, replaced, q, cat, svc])

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDrag(false)
    const list = [...e.dataTransfer.files]
    if (list.length) setFiles(list)
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={e => { if (e.currentTarget === e.target) setDrag(false) }} onDrop={onDrop}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="relative w-full max-w-64">
          <IconSearch size={15} className="absolute inset-y-0 right-2.5 my-auto text-muted" />
          <input className="input ps-8" placeholder="ابحث بالعنوان أو الوسم أو العميل" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={cat} onChange={e => setCat(e.target.value)} aria-label="التصنيف">
          <option value="">كل التصنيفات</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
        <select className="input w-auto" value={svc} onChange={e => setSvc(e.target.value)} aria-label="القسم">
          <option value="">كل الأقسام</option>
          {can('legal') && <option value="legal">محاماة</option>}
          {can('accounting') && <option value="accounting">محاسبة</option>}
          <option value="shared">مشترك</option>
        </select>
        <input ref={picker} type="file" multiple hidden onChange={e => { const l = [...(e.target.files ?? [])]; if (l.length) setFiles(l); e.target.value = '' }} />
        <button className="btn btn-primary ms-auto" onClick={() => picker.current?.click()}><IconUpload size={15} />رفع مستندات</button>
      </div>

      {!all ? <Skeleton /> : docs.length === 0 ? (
        <Empty icon={<IconCloudUpload size={20} />} title={all.length ? 'لا توجد نتائج' : 'لا توجد مستندات بعد'}
          hint={all.length ? 'جرّب كلمة بحث أخرى أو غيّر الفلاتر.' : 'اسحب الملفات وأفلتها هنا، أو اضغط "رفع مستندات". يمكنك رفع عدة ملفات مرة واحدة.'} />
      ) : (
        <table className="w-full">
          <thead><tr>
            <th className="th">المستند</th>
            {showClientCol && <th className="th">العميل</th>}
            <th className="th">التصنيف</th><th className="th">القسم</th>
            <th className="th hidden md:table-cell">تاريخ المستند</th><th className="th hidden lg:table-cell">الحجم</th>
          </tr></thead>
          <tbody>
            {docs.map(d => (
              <tr key={d.id} className="row" onClick={() => setPreview(d)}>
                <td className="td"><div className="flex items-center gap-2">
                  <FileIcon name={d.file_name} />
                  <span className="font-medium">{d.title}</span>
                  {d.version > 1 && <Tag>إصدار {d.version.toLocaleString('ar-EG')}</Tag>}
                  {d.tags.slice(0, 3).map(t => <span key={t} className="text-xs text-muted">#{t}</span>)}
                </div></td>
                {showClientCol && <td className="td">{d.clients
                  ? <div className="flex items-center gap-1.5"><Avatar name={d.clients.name} size={18} square={d.clients.client_type === 'company'} />{d.clients.name}</div>
                  : <span className="text-muted">الأرشيف العام</span>}</td>}
                <td className="td text-neutral-600">{d.category}</td>
                <td className="td"><Tag tone={d.service}>{SERVICE_LABEL[d.service]}</Tag></td>
                <td className="td hidden text-neutral-600 md:table-cell">{fmtDate(d.doc_date ?? d.created_at)}</td>
                <td className="td hidden text-neutral-600 lg:table-cell">{fmtSize(d.size_bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {drag && (
        <div className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink/40 bg-ink-soft/80 text-ink">
          <IconCloudUpload size={32} /><div className="text-sm font-medium">أفلت الملفات لرفعها إلى الأرشيف</div>
        </div>
      )}

      {files && <UploadModal files={files} clientId={uploadClient} clients={uploadClients} onClose={() => setFiles(null)}
        onDone={n => { setFiles(null); toast(n === 1 ? 'تم رفع المستند' : `تم رفع ${n.toLocaleString('ar-EG')} مستندات`); load() }} />}
      {newVersionOf && <UploadModal files={null} base={newVersionOf} clientId={newVersionOf.client_id} onClose={() => setNewVersionOf(null)}
        onDone={() => { setNewVersionOf(null); setPreview(null); toast('تم رفع الإصدار الجديد'); load() }} />}
      {preview && <Preview doc={preview} all={all ?? []} showClient={!clientId} onClose={() => setPreview(null)}
        onNewVersion={() => setNewVersionOf(preview)} onDeleted={() => { setPreview(null); toast('تم حذف المستند'); load() }} />}
    </div>
  )
}

/* ---------- معاينة المستند ---------- */
function Preview({ doc, all, showClient, onClose, onNewVersion, onDeleted }: {
  doc: DocRow; all: DocRow[]; showClient: boolean; onClose: () => void; onNewVersion: () => void; onDeleted: () => void
}) {
  const { role } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const [url, setUrl] = useState<string | null>(null)
  const [current, setCurrent] = useState(doc)
  const ext = current.file_name.split('.').pop()?.toLowerCase() ?? ''
  const isImg = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)
  const isPdf = ext === 'pdf'

  useEffect(() => {
    setUrl(null)
    supabase.storage.from('archive').createSignedUrl(current.storage_path, 600).then(({ data }) => setUrl(data?.signedUrl ?? null))
  }, [current])

  // سلسلة الإصدارات: من الأحدث للأقدم
  const history = useMemo(() => {
    const byId = new Map(all.map(d => [d.id, d]))
    const out: DocRow[] = []; let d: DocRow | undefined = byId.get(doc.id)
    while (d) { out.push(d); d = d.replaces_id ? byId.get(d.replaces_id) : undefined }
    return out
  }, [all, doc])

  async function download() {
    const { data, error } = await supabase.storage.from('archive').createSignedUrl(current.storage_path, 60, { download: current.file_name })
    if (error) return toast(error.message, 'err')
    window.location.href = data.signedUrl
  }
  async function remove() {
    if (!confirm(`سيتم حذف "${current.title}" وكل إصداراته نهائيا ولا يمكن استرجاعه. متابعة؟`)) return
    for (const h of history) {
      const { error } = await supabase.from('documents').delete().eq('id', h.id)
      if (error) return toast(error.message, 'err')
    }
    await supabase.storage.from('archive').remove(history.map(h => h.storage_path))
    onDeleted()
  }

  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex py-1.5"><div className="w-28 shrink-0 text-muted">{k}</div><div className="min-w-0">{v}</div></div>

  return (
    <Drawer title={<span className="flex items-center gap-2"><FileIcon name={current.file_name} />{current.title}</span>} onClose={onClose}
      actions={<>
        <button className="btn" onClick={download}><IconDownload size={15} />تحميل</button>
        {url && <a className="btn btn-icon" href={url} target="_blank" rel="noreferrer" title="فتح في نافذة جديدة" aria-label="فتح في نافذة جديدة"><IconExternalLink size={15} /></a>}
      </>}>
      <div className="border-b border-line bg-side">
        {!url ? <div className="flex h-72 items-center justify-center text-muted"><IconLoader2 className="animate-spin" /></div>
          : isImg ? <img src={url} alt={current.title} className="mx-auto max-h-[420px] object-contain" />
          : isPdf ? <iframe src={url} title={current.title} className="h-[420px] w-full bg-white" />
          : <div className="flex h-40 flex-col items-center justify-center gap-2 text-muted"><FileIcon name={current.file_name} size={32} />لا تتوفر معاينة لهذا النوع. استخدم "تحميل".</div>}
      </div>
      <div className="p-4">
        {showClient && <Row k="العميل" v={current.client_id
          ? <button className="flex items-center gap-1.5 hover:underline" onClick={() => nav(`/clients/${current.client_id}`)}><Avatar name={current.clients?.name ?? '?'} size={18} square={current.clients?.client_type === 'company'} />{current.clients?.name}</button>
          : 'الأرشيف العام'} />}
        <Row k="التصنيف" v={current.category} />
        <Row k="القسم" v={<Tag tone={current.service}>{SERVICE_LABEL[current.service]}</Tag>} />
        <Row k="تاريخ المستند" v={fmtDate(current.doc_date)} />
        <Row k="تاريخ الرفع" v={fmtDate(current.created_at)} />
        <Row k="اسم الملف" v={<span className="break-all">{current.file_name} <span className="text-muted">({fmtSize(current.size_bytes)})</span></span>} />
        {current.tags.length > 0 && <Row k="وسوم" v={<div className="flex flex-wrap gap-1">{current.tags.map(t => <Tag key={t}>#{t}</Tag>)}</div>} />}

        <div className="mt-5 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 font-medium"><IconHistory size={15} className="text-muted" />الإصدارات</h3>
          <button className="btn" onClick={onNewVersion}><IconUpload size={15} />رفع إصدار جديد</button>
        </div>
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
          {history.map(h => (
            <li key={h.id}><button onClick={() => setCurrent(h)} className={`flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-side ${h.id === current.id ? 'bg-side font-medium' : ''}`}>
              <span className="w-16">إصدار {h.version.toLocaleString('ar-EG')}</span>
              <span className="flex-1 truncate text-muted">{h.file_name}</span>
              <span className="text-xs text-muted">{fmtDate(h.created_at)}</span>
            </button></li>
          ))}
        </ul>

        {role === 'admin' && (
          <button className="btn mt-6 border-red-200 text-red-700 hover:bg-red-50" onClick={remove}><IconTrash size={15} />حذف المستند</button>
        )}
      </div>
    </Drawer>
  )
}

/* ---------- رفع (ملفات متعددة أو إصدار جديد) ---------- */
function UploadModal({ files: initial, base, clientId, clients, onClose, onDone }: {
  files: File[] | null; base?: DocRow
  clientId?: string | null   // نص = عميل ثابت، null = الأرشيف العام، undefined = يُختار
  clients?: ClientOpt[]
  onClose: () => void; onDone: (n: number) => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const [files, setFiles] = useState<File[]>(initial ?? [])
  const [titles, setTitles] = useState<string[]>((initial ?? []).map(f => f.name.replace(/\.[^.]+$/, '')))
  const [cid, setCid] = useState(clientId === null ? GENERAL : clientId ?? '')
  const realCid = cid === GENERAL ? null : cid
  const [category, setCategory] = useState(base?.category ?? 'أخرى')
  const [service, setService] = useState<'legal' | 'accounting' | 'shared'>(base?.service ?? (can('legal') ? 'legal' : can('accounting') ? 'accounting' : 'shared'))
  const [docDate, setDocDate] = useState(base?.doc_date ?? '')
  const [tags, setTags] = useState(base?.tags.join('، ') ?? '')
  const [caseId, setCaseId] = useState(base?.case_id ?? '')
  const [cases, setCases] = useState<CaseRow[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [level, setLevel] = useState<Level>('normal')
  const [stat, setStat] = useState<Record<number, { text: string; tone: 'muted' | 'ok' | 'err' }>>({})
  const anyCompressible = files.some(isCompressible)
  const anyPdf = files.some(f => /\.pdf$/i.test(f.name))

  useEffect(() => {
    if (!realCid || !can('legal') || base) { setCases([]); return }
    supabase.from('cases').select('id, title, case_number').eq('client_id', realCid).then(({ data }) => setCases((data ?? []) as CaseRow[]))
  }, [cid])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!files.length || !cid) return
    const tagList = tags.split(/[,،]/).map(t => t.trim()).filter(Boolean)
    let done = 0
    setProgress(0); setStat({})
    const mark = (i: number, text: string, tone: 'muted' | 'ok' | 'err' = 'muted') => setStat(s => ({ ...s, [i]: { text, tone } }))
    for (let i = 0; i < files.length; i++) {
      let file = files[i]
      if (level !== 'none' && isCompressible(file)) {
        mark(i, 'جارٍ الضغط…')
        const r = await compressFile(file, level)
        file = r.file
        mark(i, r.after < r.before ? `${fmtSize(r.before)} ← ${fmtSize(r.after)} (−${Math.round((1 - r.after / r.before) * 100).toLocaleString('ar-EG')}٪)` : (r.note ?? 'بدون تغيير'), r.after < r.before ? 'ok' : 'muted')
      }
      if (file.size > MAX_BYTES) { mark(i, `أكبر من ${fmtSize(MAX_BYTES)}، لم يُرفع`, 'err'); toast(`${file.name}: الحجم أكبر من الحد المسموح (50 م.ب)`, 'err'); continue }
      const ext = file.name.includes('.') ? '.' + file.name.split('.').pop()!.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() : ''
      const path = `${realCid ?? 'general'}/${crypto.randomUUID()}${ext}`
      const up = await supabase.storage.from('archive').upload(path, file, { contentType: file.type || undefined })
      if (up.error) { mark(i, 'فشل الرفع', 'err'); toast(`${file.name}: ${up.error.message}`, 'err'); continue }
      const { error } = await supabase.from('documents').insert({
        client_id: realCid, case_id: caseId || null, service, category,
        title: base ? base.title : (titles[i].trim() || file.name), doc_date: docDate || null, tags: tagList,
        storage_path: path, file_name: file.name, mime_type: file.type, size_bytes: file.size,
        ...(base ? { replaces_id: base.id, version: base.version + 1 } : {}),
      })
      if (error) { await supabase.storage.from('archive').remove([path]); toast(`${file.name}: ${error.message}`, 'err'); continue }
      done++; setProgress(i + 1)
    }
    setProgress(null)
    if (done === files.length) onDone(done)
    else if (done) toast(`تم رفع ${done.toLocaleString('ar-EG')} من ${files.length.toLocaleString('ar-EG')}. راجع الملفات المعلّمة بالأحمر.`, 'err')
  }

  const busy = progress !== null
  return (
    <Modal title={base ? `إصدار جديد من "${base.title}"` : files.length > 1 ? `رفع ${files.length.toLocaleString('ar-EG')} مستندات` : 'رفع مستند'} onClose={busy ? () => {} : onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {base ? (
          <Field label="الملف الجديد"><input type="file" required className="input pt-1" onChange={e => setFiles(e.target.files?.[0] ? [e.target.files[0]] : [])} /></Field>
        ) : (
          <div className="max-h-48 divide-y divide-line overflow-auto rounded-lg border border-line">
            {files.map((f, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-1.5">
                <FileIcon name={f.name} />
                <input className="input h-7 flex-1 border-transparent hover:border-line" value={titles[i]} aria-label="عنوان المستند"
                  onChange={e => setTitles(titles.map((t, j) => j === i ? e.target.value : t))} />
                {stat[i]
                  ? <span className={`shrink-0 text-xs ${stat[i].tone === 'ok' ? 'text-[#1e6b4e]' : stat[i].tone === 'err' ? 'text-red-600' : 'text-muted'}`}>{stat[i].text}</span>
                  : <span className="shrink-0 text-xs text-muted">{fmtSize(f.size)}</span>}
                {progress !== null && i < progress && <IconCheck size={14} className="shrink-0 text-[#1e6b4e]" aria-label="تم الرفع" />}
                {!busy && files.length > 1 && <button type="button" className="btn btn-ghost btn-icon h-7" aria-label="إزالة"
                  onClick={() => { setFiles(files.filter((_, j) => j !== i)); setTitles(titles.filter((_, j) => j !== i)) }}><IconX size={14} /></button>}
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {clientId === undefined && (
            <Field label="يُحفظ في"><select className="input" required value={cid} onChange={e => setCid(e.target.value)}>
              <option value="">اختر العميل أو الأرشيف العام</option>
              <option value={GENERAL}>الأرشيف العام (مستندات المكتب)</option>
              {(['company', 'individual'] as const).map(t => {
                const list = clients?.filter(c => c.client_type === t) ?? []
                return list.length > 0 && <optgroup key={t} label={t === 'company' ? 'الشركات' : 'الأفراد'}>
                  {list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              })}
            </select></Field>
          )}
          <Field label="التصنيف"><select className="input" value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
          <Field label="يظهر لقسم">
            <select className="input" value={service} onChange={e => setService(e.target.value as typeof service)}>
              {can('legal') && <option value="legal">المحاماة</option>}
              {can('accounting') && <option value="accounting">المحاسبة</option>}
              <option value="shared">الكل (مشترك)</option>
            </select></Field>
          <Field label="تاريخ المستند"><input type="date" className="input" value={docDate} onChange={e => setDocDate(e.target.value)} /></Field>
          <Field label="وسوم (افصل بفاصلة)"><input className="input" placeholder="مثال: 2026، إيجار" value={tags} onChange={e => setTags(e.target.value)} /></Field>
          {cases.length > 0 && (
            <Field label="القضية (اختياري)"><select className="input" value={caseId} onChange={e => setCaseId(e.target.value)}>
              <option value="">بدون قضية</option>{cases.map(c => <option key={c.id} value={c.id}>{c.title}{c.case_number ? ` (${c.case_number})` : ''}</option>)}</select></Field>
          )}
        </div>
        {(anyCompressible || base) && (
          <div>
            <span className="label">ضغط الملفات قبل الرفع</span>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['none', 'بدون ضغط', 'يُرفع الملف كما هو'],
                ['normal', 'عادي', anyPdf ? 'يصغّر الصور، ويعيد حفظ PDF بدون فقد' : 'يصغّر الصور مع جودة واضحة'],
                ['strong', 'قوي', anyPdf ? 'للمستندات الممسوحة ضوئيا. النص في PDF يصبح صورة' : 'أصغر حجم، جودة أقل'],
              ] as [Level, string, string][]).map(([v, l, h]) => (
                <label key={v} className={`cursor-pointer rounded-md border p-2 ${level === v ? 'border-ink bg-ink-soft' : 'border-line hover:bg-side'}`}>
                  <span className="flex items-center gap-1.5 font-medium"><input type="radio" name="lvl" className="accent-[#1f3a5f]" checked={level === v} onChange={() => setLevel(v)} disabled={busy} />{l}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted">{h}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          {busy && <span className="me-auto text-muted">جارٍ الرفع {progress!.toLocaleString('ar-EG')} من {files.length.toLocaleString('ar-EG')}…</span>}
          <button type="button" className="btn" onClick={onClose} disabled={busy}>إلغاء</button>
          <button className="btn btn-primary" disabled={busy || !files.length}>{busy && <IconLoader2 size={15} className="animate-spin" />}رفع</button>
        </div>
      </form>
    </Modal>
  )
}
