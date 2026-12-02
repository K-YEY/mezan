// ضغط الملفات في المتصفح قبل الرفع إلى Supabase Storage.
// - الصور: تصغير الأبعاد وإعادة الحفظ JPEG.
// - PDF عادي: إعادة حفظ بدون فقد (يحافظ على النص القابل للنسخ والبحث).
// - PDF قوي: تحويل كل صفحة لصورة JPEG بدقة 150 نقطة. مناسب للمستندات الممسوحة ضوئيا فقط، لأن النص يتحول لصورة.
// لو الناتج مش أصغر من الأصل، يرجع الملف الأصلي كما هو.

export type Level = 'none' | 'normal' | 'strong'

export interface Result { file: File; before: number; after: number; note?: string }

const IMG = ['image/jpeg', 'image/png', 'image/webp', 'image/bmp']

export function isCompressible(f: File) {
  return IMG.includes(f.type) || isPdf(f)
}
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

export async function compressFile(file: File, level: Level): Promise<Result> {
  const keep = (note?: string): Result => ({ file, before: file.size, after: file.size, note })
  if (level === 'none' || !isCompressible(file)) return keep()
  try {
    const out = IMG.includes(file.type) ? await compressImage(file, level)
      : level === 'strong' ? await rasterizePdf(file) : await resavePdf(file)
    return out.size < file.size * 0.97 ? { file: out, before: file.size, after: out.size } : keep('الملف مضغوط بالفعل')
  } catch (e) {
    return keep(e instanceof Error && /encrypt/i.test(e.message) ? 'ملف محمي بكلمة مرور' : 'تعذّر الضغط، سيُرفع الأصل')
  }
}

function canvasBlob(c: HTMLCanvasElement, q: number) {
  return new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', q))
}
const rename = (name: string, ext: string) => name.replace(/\.[^.]+$/, '') + ext

async function compressImage(file: File, level: Level) {
  const bmp = await createImageBitmap(file)
  const max = level === 'strong' ? 1600 : 2400
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height) // خلفية بيضاء بدل الشفافية
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const blob = await canvasBlob(c, level === 'strong' ? 0.7 : 0.82)
  return new File([blob], rename(file.name, '.jpg'), { type: 'image/jpeg' })
}

async function resavePdf(file: File) {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.load(await file.arrayBuffer())
  const bytes = await doc.save({ useObjectStreams: true })
  return new File([bytes as BlobPart], file.name, { type: 'application/pdf' })
}

async function rasterizePdf(file: File) {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const { PDFDocument } = await import('pdf-lib')

  const src = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out = await PDFDocument.create()
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')!
  for (let i = 1; i <= src.numPages; i++) {
    const page = await src.getPage(i)
    const base = page.getViewport({ scale: 1 })              // بالنقاط (72 في البوصة)
    const vp = page.getViewport({ scale: 150 / 72 })          // 150 نقطة في البوصة
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height)
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise
    const jpg = await out.embedJpg(await (await canvasBlob(c, 0.65)).arrayBuffer())
    out.addPage([base.width, base.height]).drawImage(jpg, { x: 0, y: 0, width: base.width, height: base.height })
    page.cleanup()
  }
  await src.cleanup()
  const bytes = await out.save({ useObjectStreams: true })
  return new File([bytes as BlobPart], file.name, { type: 'application/pdf' })
}
