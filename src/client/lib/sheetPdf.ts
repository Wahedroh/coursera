import { SHEET_H, SHEET_W } from '../../shared/omr/layout'

/** ความคมชัด: 300 จุดต่อนิ้ว */
const SCALE = 300 / 96
/** เส้นแบ่งบนกระดาษที่ไม่มีอะไรพาด: เหนือเส้น = ชื่อ + QR (ต่างกันทุกแผ่น) · ใต้เส้น = ช่องคำตอบ (เหมือนกันทุกแผ่นที่จำนวนข้อเท่ากัน) */
const HEAD_H = 136
const FONT = "'Noto Sans Thai', sans-serif"

/** วาด SVG ของกระดาษคำตอบ (มีแค่ rect · circle · path · text) เฉพาะช่วง y ที่ต้องการลงภาพ */
async function drawPart(svg: string, top: number, height: number): Promise<Uint8Array> {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(SHEET_W * SCALE)
  canvas.height = Math.round(height * SCALE)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(canvas.width / SHEET_W, canvas.height / height)
  ctx.translate(0, -top)
  for (const el of root.children) {
    const n = (k: string) => Number(el.getAttribute(k) ?? 0)
    const fill = el.getAttribute('fill') ?? '#000'
    const stroke = el.getAttribute('stroke') ?? 'none'
    if (el.tagName === 'text') {
      ctx.font = `${el.getAttribute('font-weight') ?? 400} ${n('font-size')}px ${FONT}`
      ctx.textAlign = ({ middle: 'center', end: 'right' } as const)[el.getAttribute('text-anchor') ?? ''] ?? 'left'
      ctx.fillStyle = fill
      ctx.fillText(el.textContent ?? '', n('x'), n('y'))
      continue
    }
    const p = new Path2D(el.tagName === 'path' ? el.getAttribute('d')! : undefined)
    if (el.tagName === 'circle') p.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2)
    if (el.tagName === 'rect') {
      if (n('rx') && 'roundRect' in p) p.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'))
      else p.rect(n('x'), n('y'), n('width'), n('height'))
    }
    if (fill !== 'none') {
      ctx.fillStyle = fill
      ctx.fill(p)
    }
    if (stroke !== 'none') {
      ctx.strokeStyle = stroke
      ctx.stroke(p)
    }
  }
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('วาดกระดาษคำตอบไม่สำเร็จ'))), 'image/jpeg', 0.92))
  // คืนหน่วยความจำทันที (Safari จำกัดพื้นที่ canvas รวม)
  canvas.width = canvas.height = 0
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * กระดาษคำตอบเป็น PDF ขนาด A4 พอดี — ไม่ใช้คำสั่งพิมพ์ของหน้าเว็บ
 * เพราะแอปที่ติดตั้งบน Mac (Safari) เลื่อนทั้งหน้าขึ้น มุมดำด้านบนขาด แล้วสแกนไม่ได้
 * body = ชื่อแบบกระดาษ: แผ่นที่ body เดียวกันใช้ภาพช่องคำตอบร่วมกัน ไฟล์จึงเล็ก
 */
export async function buildSheetPdf(sheets: { svg: string; body: string }[], name: string, onPage: (done: number, total: number) => void): Promise<File> {
  const { jsPDF } = await import('jspdf')
  await Promise.all([400, 600, 700, 800].map((w) => document.fonts.load(`${w} 16px ${FONT}`, 'กระดาษคำตอบ ABCDE 0123456789 ·−/.')))
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const headH = (HEAD_H / SHEET_H) * 297
  const bodies = new Map<string, Uint8Array>()
  for (const [i, s] of sheets.entries()) {
    onPage(i, sheets.length)
    if (i) pdf.addPage()
    if (!bodies.has(s.body)) bodies.set(s.body, await drawPart(s.svg, HEAD_H, SHEET_H - HEAD_H))
    pdf.addImage(bodies.get(s.body)!, 'JPEG', 0, headH, 210, 297 - headH, `body-${s.body}`)
    pdf.addImage(await drawPart(s.svg, 0, HEAD_H), 'JPEG', 0, 0, 210, headH, `head-${i}`)
  }
  return new File([pdf.output('blob')], name, { type: 'application/pdf' })
}
