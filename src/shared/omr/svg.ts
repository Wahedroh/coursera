import { ALL_DOTS, BUBBLE_R, CORNERS, CORNER_SIZE, DOT_SIZE, NUM_COLS, QR_BOX, SHEET_H, SHEET_W, type PartKind, type SetName, type SheetLayout } from './layout'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** สีวงอ่อนกว่าดินสอเสมอ: พิมพ์ขาวดำก็ยังเป็นเทาอ่อน ไม่สับสนกับรอยฝน */
const INK = '#cf7f9b'

const HEAD_TEXT: Record<PartKind, string> = {
  mc: 'ปรนัย · ฝนให้เต็มวง ข้อละ 1 วง',
  num: 'อัตนัย · เขียนคำตอบในช่อง (ชิดซ้าย) แล้วฝนให้ตรงกัน',
  work: 'แสดงวิธีทำ · ครูตรวจแล้วฝนคะแนน',
}

export type SheetOptions = {
  layout: SheetLayout
  /** บรรทัดเด่นบนหัวกระดาษ: ชื่อนักเรียน หรือแผ่นทดลองที่เท่าไร · null = แผ่นสำรอง (เว้นเส้นให้เขียนชื่อเอง) */
  name: string | null
  /** ชื่อการสอบ (พิมพ์จากรายการสอบ) ไว้ให้คนเทียบกับจอสแกน · ตัวอ่านไม่ได้ใช้ */
  exam?: string
  /** บรรทัดรอง: ห้อง เลขที่ รหัส */
  detail: string
  /** ชุดข้อสอบ: ตัวใหญ่ข้าง QR ให้คนเห็นชัดว่าต้องได้ข้อสอบชุดไหน */
  set?: SetName
  /** ตาราง QR: true = จุดดำ */
  qr: boolean[][]
  qrCaption: string
}

/** ชื่อยาวให้ตัวเล็กลง ไม่ชน QR (สระ/วรรณยุกต์บนล่างไม่กินที่) */
const fitSize = (s: string, size: number, room: number) => Math.min(size, room / (Math.max(1, s.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length) * 0.62))
/** ยาวจนตัวเล็กกว่า min → ตัดท้ายใส่ … */
function cutToFit(s: string, min: number, room: number): string {
  if (fitSize(s, min, room) >= min) return s
  const chars = [...s]
  while (chars.length > 1 && fitSize(`${chars.join('')}…`, min, room) < min) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** กระดาษคำตอบ 1 แผ่นเป็น SVG (ใช้พิมพ์จริง และใช้จำลองภาพถ่ายตอนทดสอบตัวอ่าน) */
export function sheetSvg({ layout, name, exam, detail, set, qr, qrCaption }: SheetOptions): string {
  let o = ''
  const text = (x: number, y: number, s: string, size = 12, anchor = 'start', weight = 400, fill = '#111') =>
    (o += `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`)
  const rect = (x: number, y: number, w: number, h: number, fill = 'none', stroke = '#666', rx = 0) => (o += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`)
  const square = (x: number, y: number, s: number) => (o += `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" fill="#000"/>`)

  for (const c of CORNERS) square(c.x, c.y, CORNER_SIZE)
  for (const d of ALL_DOTS) square(d.x, d.y, DOT_SIZE)

  const room = QR_BOX.x - 20 - 70 - (set ? 62 : 0)
  if (exam) {
    // ชื่อการสอบอยู่ต่ำกว่าจุดดำกลางขอบบน (y 44) ให้ตัวอ่านเห็นจุดชัด
    const title = cutToFit(exam, 11, room)
    text(70, 53, 'กระดาษคำตอบ', 12, 'start', 600, '#333')
    text(70, 77, title, fitSize(title, 18, room), 'start', 800)
  } else text(70, 60, 'กระดาษคำตอบ', 22, 'start', 800)
  if (name === null) {
    const line = (x: number, y: number, label: string, from: number, to: number) => {
      text(x, y, label, 13, 'start', 700, '#333')
      o += `<path d="M${from} ${y + 2}H${to}" stroke="#999"/>`
    }
    const end = 70 + room
    line(70, 103, 'ชื่อ–สกุล', 130, end)
    line(70, 129, 'ห้อง', 102, 300)
    line(310, 129, 'เลขที่', 348, end)
  } else {
    text(70, exam ? 99 : 92, name, fitSize(name, exam ? 16 : 17, room), 'start', 700)
    text(70, exam ? 119 : 116, detail, fitSize(detail, 14, room), 'start', 600, '#333')
  }
  if (set) {
    const x = QR_BOX.x - 70
    rect(x, 62, 52, 60, 'none', '#555', 6)
    text(x + 26, 78, 'ชุด', 12, 'middle', 700, '#333')
    text(x + 26, 114, set, 36, 'middle', 800, '#333')
  }

  const m = QR_BOX.size / qr.length
  let d = ''
  qr.forEach((row, r) => row.forEach((on, c) => on && (d += `M${(QR_BOX.x + c * m).toFixed(2)} ${(QR_BOX.y + r * m).toFixed(2)}h${m.toFixed(2)}v${m.toFixed(2)}h-${m.toFixed(2)}z`)))
  o += `<path d="${d}" fill="#000" shape-rendering="crispEdges"/>`
  text(QR_BOX.x + QR_BOX.size / 2, 130, qrCaption, 9, 'middle', 600, '#444')

  layout.heads.forEach(({ kind, y }, i) => {
    rect(60, y, 674, 22, '#eaf1ec', '#b9cdbf', 5)
    text(72, y + 16, `ตอนที่ ${i + 1} ${HEAD_TEXT[kind]}`, 13, 'start', 700, '#1f5e46')
  })
  for (const g of layout.groups) if (g.kind === 'mc') text(g.at[0].x - 16, g.at[0].y + 4, String(g.q), 12, 'end', 700)
  for (const n of layout.nums) {
    text(n.x, n.y - 4, `${n.q}.`, 13, 'start', 800)
    for (let c = 0; c < NUM_COLS; c++) rect(n.x + c * 24, n.y, 20, 24)
  }
  for (const w of layout.works) {
    rect(w.x, w.y, w.w, w.h, 'none', '#999', 6)
    text(w.x + 10, w.y + 20, `${w.q}.`, 13, 'start', 800)
    for (let y = w.y + 50; y < w.y + w.h - 6; y += 30) o += `<path d="M${w.x + 12} ${y}H${w.x + w.w - 54}" stroke="#ddd"/>`
    o += `<path d="M${w.x + w.w - 44} ${w.y}V${w.y + w.h}" stroke="#999"/>`
    text(w.x + w.w - 22, w.y + w.h - 8, 'ครูให้', 10, 'middle', 700, '#555')
  }

  for (const g of layout.groups)
    g.at.forEach((p, k) => {
      o += `<circle cx="${p.x}" cy="${p.y}" r="${BUBBLE_R}" fill="#fff" stroke="${INK}" stroke-width="1"/>`
      text(p.x, p.y + 3.1, g.labels[k].replace('-', '−'), 8.5, 'middle', 600, INK)
    })
  text(SHEET_W / 2, 1104, 'ใช้ดินสอ 2B หรือปากกาดำ · ลบให้สะอาด · ห้ามขีดทับสี่เหลี่ยมดำ', 10, 'middle', 400, '#666')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET_W} ${SHEET_H}" style="display:block;width:100%;height:100%;font-family:'Noto Sans Thai',sans-serif;font-style:normal">${o}</svg>`
}
