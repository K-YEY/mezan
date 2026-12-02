import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  IconUsers, IconChevronLeft, IconFileSpreadsheet, IconDownload, IconCloudUpload, IconLoader2, IconCheck, IconAlertTriangle, IconCopy, IconArrowRight,
} from '@tabler/icons-react'
import { supabase, SERVICE_LABEL, type Service } from '../lib/supabase'
import {
  FIELDS, autoMap, cellText, headerRow, normId, normName, normPhone, parseServices, parseType, readCsv, templateCsv, type Cell, type FieldKey,
} from '../lib/importClients'
import { Avatar, Tag, useToast } from '../components/ui'

type Step = 'upload' | 'map' | 'preview' | 'done'
type Dup = 'skip' | 'merge'
interface Existing { id: string; name: string; national_id: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null; client_type: string; client_services: { service: Service }[] }
interface Row {
  line: number; name: string; client_type: 'individual' | 'company'; national_id: string; phone: string; email: string; address: string; notes: string
  services: Service[]; status: 'new' | 'dup-db' | 'dup-file' | 'error'; reason?: string; match?: Existing
}

export default function ImportClients() {
  const toast = useToast()
  const nav = useNavigate()
  const picker = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('upload')
  const [fileName, setFileName] = useState('')
  const [sheets, setSheets] = useState<string[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [raw, setRaw] = useState<Cell[][]>([])
  const [hdr, setHdr] = useState(0)
  const [map, setMap] = useState<Partial<Record<FieldKey, number>>>({})
  const [defType, setDefType] = useState<'individual' | 'company'>('individual')
  const [defSvc, setDefSvc] = useState<Service[]>(['legal'])
  const [existing, setExisting] = useState<Existing[]>([])
  const [dup, setDup] = useState<Dup>('skip')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const [result, setResult] = useState({ added: 0, merged: 0, skipped: 0, failed: 0 })
  const [show, setShow] = useState<'all' | Row['status']>('all')

  const headers = (raw[hdr] ?? []).map(c => cellText(c))

  async function load(f: File, sheet?: string) {
    setBusy(true)
    try {
      let rows: Cell[][]
      if (/\.csv$/i.test(f.name)) rows = await readCsv(f)
      else if (/\.xlsx$/i.test(f.name)) {
        const { default: readXlsx, readSheetNames } = await import('read-excel-file')
        const names = await readSheetNames(f)
        setSheets(names)
        rows = (await readXlsx(f, { sheet: sheet ?? names[0] })) as Cell[][]
      } else throw new Error('الملف لازم يكون .xlsx أو .csv. لو الملف .xls قديم، افتحه في Excel واحفظه باسم ‎.xlsx')
      if (rows.length < 2) throw new Error('الملف فاضي أو فيه صف واحد بس.')
      const h = headerRow(rows)
      setFile(f); setFileName(f.name); setRaw(rows); setHdr(h)
      setMap(autoMap(rows[h].map(c => cellText(c))))
      const { data } = await supabase.from('clients').select('id, name, national_id, phone, email, address, notes, client_type, client_services(service)')
      setExisting((data ?? []) as Existing[])
      setStep('map')
    } catch (e) { toast((e as Error).message, 'err') }
    setBusy(false)
  }

  const rows: Row[] = useMemo(() => {
    if (step === 'upload') return []
    const byId = new Map<string, Existing>(), byPhone = new Map<string, Existing>(), byName = new Map<string, Existing>()
    for (const c of existing) {
      if (c.national_id) byId.set(normId(c.national_id), c)
      if (c.phone) byPhone.set(normPhone(c.phone), c)
      byName.set(normName(c.name), c)
    }
    const seen = { id: new Set<string>(), phone: new Set<string>(), name: new Set<string>() }
    const get = (r: Cell[], k: FieldKey) => (map[k] === undefined ? '' : cellText(r[map[k]!] ?? null))
    return raw.slice(hdr + 1).map((r, i): Row => {
      const name = get(r, 'name')
      const row: Row = {
        line: hdr + i + 2, name,
        client_type: parseType(get(r, 'client_type'), name, defType),
        national_id: normId(get(r, 'national_id')), phone: normPhone(get(r, 'phone')), email: get(r, 'email').toLowerCase(),
        address: get(r, 'address'), notes: get(r, 'notes'),
        services: parseServices(get(r, 'services'), defSvc), status: 'new',
      }
      if (!r.some(c => cellText(c))) return { ...row, status: 'error', reason: 'صف فاضي' }
      if (!name) return { ...row, status: 'error', reason: 'بدون اسم' }
      if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) row.email = ''
      // مكرر في الملف لو اتطابق الرقم القومي أو الهاتف أو الاسم مع صف سابق
      const nn = normName(name)
      if ((row.national_id && seen.id.has(row.national_id)) || (row.phone && seen.phone.has(row.phone)) || seen.name.has(nn))
        return { ...row, status: 'dup-file', reason: 'مكرر في الملف' }
      if (row.national_id) seen.id.add(row.national_id)
      if (row.phone) seen.phone.add(row.phone)
      seen.name.add(nn)
      const match = (row.national_id && byId.get(row.national_id)) || (row.phone && byPhone.get(row.phone)) || byName.get(normName(name))
      if (match) return { ...row, status: 'dup-db', match, reason: `موجود باسم "${match.name}"` }
      return row
    }).filter(r => r.reason !== 'صف فاضي')
  }, [raw, hdr, map, defType, defSvc, existing, step])

  const count = (s: Row['status']) => rows.filter(r => r.status === s).length

  async function runImport() {
    setBusy(true)
    const res = { added: 0, merged: 0, skipped: count('dup-file') + count('error'), failed: 0 }
    const fresh = rows.filter(r => r.status === 'new')
    // إضافة على دفعات
    for (let i = 0; i < fresh.length; i += 200) {
      const chunk = fresh.slice(i, i + 200)
      const { data, error } = await supabase.from('clients').insert(chunk.map(r => ({
        name: r.name, client_type: r.client_type, national_id: r.national_id || null, phone: r.phone || null,
        email: r.email || null, address: r.address || null, notes: r.notes || null,
      }))).select('id')
      if (error || !data) { res.failed += chunk.length; toast(error?.message ?? 'خطأ', 'err'); continue }
      const svc = data.flatMap((d, k) => chunk[k].services.map(service => ({ client_id: d.id as string, service })))
      if (svc.length) await supabase.from('client_services').insert(svc)
      res.added += data.length
    }
    // العملاء الموجودين: تخطي أو تكملة البيانات الناقصة فقط (لا نكتب فوق بيانات موجودة)
    for (const r of rows.filter(x => x.status === 'dup-db')) {
      if (dup === 'skip') { res.skipped++; continue }
      const m = r.match!
      const patch: Record<string, string> = {}
      for (const k of ['national_id', 'phone', 'email', 'address', 'notes'] as const) if (!m[k] && r[k]) patch[k] = r[k]
      if (Object.keys(patch).length) {
        const { error } = await supabase.from('clients').update(patch).eq('id', m.id)
        if (error) { res.failed++; continue }
      }
      const missing = r.services.filter(s => !m.client_services.some(x => x.service === s))
      if (missing.length) await supabase.from('client_services').insert(missing.map(service => ({ client_id: m.id, service })))
      if (Object.keys(patch).length || missing.length) res.merged++; else res.skipped++
    }
    setResult(res); setBusy(false); setStep('done')
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([templateCsv()], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = 'نموذج-استيراد-العملاء.csv'; a.click(); URL.revokeObjectURL(url)
  }

  const STEPS: [Step, string][] = [['upload', 'الملف'], ['map', 'الأعمدة'], ['preview', 'المراجعة'], ['done', 'تم']]
  const si = STEPS.findIndex(s => s[0] === step)

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-line px-4 text-sm">
        <Link to="/clients" className="flex items-center gap-1.5 text-muted hover:text-neutral-800"><IconUsers size={16} />العملاء</Link>
        <IconChevronLeft size={14} className="text-muted" /><span className="font-semibold">استيراد من Excel</span>
        <ol className="ms-auto hidden items-center gap-1 text-xs sm:flex" aria-label="خطوات الاستيراد">
          {STEPS.map(([k, l], i) => (
            <li key={k} className="flex items-center gap-1">
              <span className={`flex h-5 w-5 items-center justify-center rounded-full ${i < si ? 'bg-ink text-white' : i === si ? 'border-2 border-ink font-semibold text-ink' : 'border border-line text-muted'}`}>
                {i < si ? <IconCheck size={11} /> : (i + 1).toLocaleString('ar-EG')}</span>
              <span className={i === si ? 'font-medium' : 'text-muted'}>{l}</span>{i < STEPS.length - 1 && <span className="mx-1 h-px w-4 bg-line" />}
            </li>))}
        </ol>
      </header>

      <div className="mx-auto w-full max-w-5xl flex-1 p-6">
        {step === 'upload' && (
          <div className="mx-auto max-w-xl space-y-4">
            <div onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
              onDrop={(e: DragEvent) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) load(f) }}
              onClick={() => picker.current?.click()} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && picker.current?.click()}
              className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors ${drag ? 'border-ink bg-ink-soft' : 'border-line hover:bg-side'}`}>
              {busy ? <IconLoader2 size={28} className="animate-spin text-muted" /> : <IconFileSpreadsheet size={28} className="text-[#1e6b4e]" />}
              <div className="text-sm font-medium">اسحب ملف Excel هنا أو اضغط للاختيار</div>
              <div className="text-muted">ملفات ‎.xlsx أو ‎.csv — أول صف فيه عناوين الأعمدة</div>
              <input ref={picker} type="file" hidden accept=".xlsx,.csv" onChange={e => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = '' }} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line p-3">
              <div><div className="font-medium">مش عارف تنظم الملف إزاي؟</div><div className="text-muted">نزّل نموذج جاهز بالأعمدة، املاه وارفعه.</div></div>
              <button className="btn" onClick={downloadTemplate}><IconDownload size={15} />تحميل النموذج</button>
            </div>
          </div>
        )}

        {step === 'map' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5 font-medium"><IconFileSpreadsheet size={16} className="text-[#1e6b4e]" />{fileName}</span>
              <span className="text-muted">{(raw.length - hdr - 1).toLocaleString('ar-EG')} صف</span>
              {sheets.length > 1 && <select className="input w-auto" onChange={e => file && load(file, e.target.value)} aria-label="الورقة">
                {sheets.map(s => <option key={s}>{s}</option>)}</select>}
              <label className="ms-auto flex items-center gap-2 text-muted">صف العناوين
                <select className="input w-20" value={hdr} onChange={e => { const h = +e.target.value; setHdr(h); setMap(autoMap(raw[h].map(c => cellText(c)))) }}>
                  {raw.slice(0, 10).map((_, i) => <option key={i} value={i}>{(i + 1).toLocaleString('ar-EG')}</option>)}</select></label>
            </div>

            <section className="rounded-lg border border-line">
              <h2 className="border-b border-line px-4 py-2.5 font-medium">ربط أعمدة الملف ببيانات العميل</h2>
              <div className="divide-y divide-line">
                {FIELDS.map(f => (
                  <div key={f.key} className="grid grid-cols-[12rem_1fr_1fr] items-center gap-3 px-4 py-2">
                    <div>{f.label}{f.required && <span className="text-red-600"> *</span>}</div>
                    <select className="input" value={map[f.key] ?? ''} aria-label={`عمود ${f.label}`}
                      onChange={e => setMap({ ...map, [f.key]: e.target.value === '' ? undefined : +e.target.value })}>
                      <option value="">— غير موجود في الملف —</option>
                      {headers.map((h, i) => <option key={i} value={i}>{h || `عمود ${i + 1}`}</option>)}
                    </select>
                    <div className="truncate text-xs text-muted">{map[f.key] !== undefined && `مثال: ${raw.slice(hdr + 1, hdr + 4).map(r => cellText(r[map[f.key]!] ?? null)).filter(Boolean).join('، ') || '—'}`}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2">
              <div>
                <div className="label">النوع لو مش محدد في الملف</div>
                <select className="input" value={defType} onChange={e => setDefType(e.target.value as 'individual' | 'company')}>
                  <option value="individual">فرد</option><option value="company">شركة</option></select>
                <p className="mt-1 text-xs text-muted">الأسماء اللي فيها "شركة" أو "مؤسسة" أو "ش.م.م" بتتسجل شركة تلقائيا.</p>
              </div>
              <div>
                <div className="label">الخدمة لو مش محددة في الملف</div>
                <div className="flex gap-2">
                  {(['legal', 'accounting'] as Service[]).map(s => (
                    <label key={s} className={`flex h-8 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border ${defSvc.includes(s) ? 'border-ink bg-ink-soft font-medium text-ink' : 'border-line text-muted'}`}>
                      <input type="checkbox" className="accent-[#1f3a5f]" checked={defSvc.includes(s)} onChange={() => setDefSvc(defSvc.includes(s) ? defSvc.filter(x => x !== s) : [...defSvc, s])} />{SERVICE_LABEL[s]}</label>))}
                </div>
              </div>
            </section>

            <div className="flex justify-between">
              <button className="btn" onClick={() => setStep('upload')}><IconArrowRight size={15} />ملف آخر</button>
              <button className="btn btn-primary" disabled={map.name === undefined} onClick={() => setStep('preview')}>مراجعة البيانات</button>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {([['all', 'الكل', rows.length, 'gray'], ['new', 'جديد', count('new'), 'open'], ['dup-db', 'موجود بالفعل', count('dup-db'), 'archived'],
                ['dup-file', 'مكرر في الملف', count('dup-file'), 'gray'], ['error', 'به خطأ', count('error'), 'late']] as const).map(([k, l, c, tone]) => (
                <button key={k} onClick={() => setShow(k)} className={`flex items-center gap-2 rounded-md border px-3 py-1.5 ${show === k ? 'border-ink bg-ink-soft' : 'border-line hover:bg-side'}`}>
                  <span>{l}</span><Tag tone={tone}>{c.toLocaleString('ar-EG')}</Tag></button>))}
            </div>

            {count('dup-db') > 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#ecdcb8] bg-[#fbf6ea] p-3">
                <IconCopy size={16} className="text-[#8a6a24]" />
                <span>{count('dup-db').toLocaleString('ar-EG')} عميل موجود بالفعل (نفس الرقم القومي أو الهاتف أو الاسم):</span>
                <label className="flex items-center gap-1.5"><input type="radio" name="dup" checked={dup === 'skip'} onChange={() => setDup('skip')} className="accent-[#1f3a5f]" />تخطيهم</label>
                <label className="flex items-center gap-1.5"><input type="radio" name="dup" checked={dup === 'merge'} onChange={() => setDup('merge')} className="accent-[#1f3a5f]" />كمّل بياناتهم الناقصة فقط</label>
              </div>
            )}

            <div className="max-h-[55vh] overflow-auto rounded-lg border border-line">
              <table className="w-full">
                <thead><tr><th className="th w-12">صف</th><th className="th">الاسم</th><th className="th">الخدمات</th><th className="th">الهاتف</th><th className="th hidden md:table-cell">الرقم القومي / السجل</th><th className="th">الحالة</th></tr></thead>
                <tbody>
                  {rows.filter(r => show === 'all' || r.status === show).slice(0, 500).map(r => (
                    <tr key={r.line} className={r.status === 'error' ? 'bg-red-50/50' : ''}>
                      <td className="td tabular-nums text-muted">{r.line.toLocaleString('ar-EG')}</td>
                      <td className="td"><span className="flex items-center gap-1.5">{r.name && <Avatar name={r.name} size={18} square={r.client_type === 'company'} />}{r.name || '—'}</span></td>
                      <td className="td"><span className="flex gap-1">{r.services.map(s => <Tag key={s} tone={s}>{SERVICE_LABEL[s]}</Tag>)}</span></td>
                      <td className="td text-neutral-600" dir="ltr" style={{ textAlign: 'right' }}>{r.phone || '—'}</td>
                      <td className="td hidden text-neutral-600 md:table-cell">{r.national_id || '—'}</td>
                      <td className="td">{r.status === 'new' ? <Tag tone="open">جديد</Tag>
                        : r.status === 'error' ? <span className="flex items-center gap-1 text-red-700"><IconAlertTriangle size={14} />{r.reason}</span>
                        : <span className="text-xs text-muted">{r.reason}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between">
              <button className="btn" onClick={() => setStep('map')}><IconArrowRight size={15} />تعديل الأعمدة</button>
              <button className="btn btn-primary" disabled={busy || (count('new') === 0 && (dup === 'skip' || count('dup-db') === 0))} onClick={runImport}>
                {busy && <IconLoader2 size={15} className="animate-spin" />}
                استيراد {count('new').toLocaleString('ar-EG')} عميل جديد{dup === 'merge' && count('dup-db') > 0 ? ` وتحديث ${count('dup-db').toLocaleString('ar-EG')}` : ''}</button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="mx-auto max-w-md space-y-4 py-10 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#e7f3ee] text-[#1e6b4e]"><IconCheck size={22} /></div>
            <h2 className="text-base font-semibold">تم الاستيراد</h2>
            <dl className="mx-auto grid w-64 grid-cols-[1fr_auto] gap-y-1 text-start">
              <dt className="text-muted">عملاء جدد</dt><dd className="font-medium">{result.added.toLocaleString('ar-EG')}</dd>
              <dt className="text-muted">تم تكملة بياناتهم</dt><dd className="font-medium">{result.merged.toLocaleString('ar-EG')}</dd>
              <dt className="text-muted">تم تخطيهم</dt><dd className="font-medium">{result.skipped.toLocaleString('ar-EG')}</dd>
              {result.failed > 0 && <><dt className="text-red-700">فشل</dt><dd className="font-medium text-red-700">{result.failed.toLocaleString('ar-EG')}</dd></>}
            </dl>
            <div className="flex justify-center gap-2">
              <button className="btn" onClick={() => { setStep('upload'); setRaw([]) }}>استيراد ملف آخر</button>
              <button className="btn btn-primary" onClick={() => nav('/clients')}>عرض العملاء</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
