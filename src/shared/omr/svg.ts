import { ALL_DOTS, BUBBLE_R, CORNERS, CORNER_SIZE, DOT_SIZE, GROUPS, ID_DIGITS, MC_COUNT, NUM_COLS, NUM_COUNT, QR_BOX, SHEET_H, SHEET_W, WORK_COUNT } from './layout'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** สีวงอ่อนกว่าดินสอเสมอ: พิมพ์ขาวดำก็ยังเป็นเทาอ่อน ไม่สับสนกับรอยฝน */
const INK = '#cf7f9b'

export type SheetOptions = { title: string; /** ข้อความใต้ชื่อกระดาษ */ subtitle: string; /** ตาราง QR: true = จุดดำ */ qr: boolean[][]; qrCaption: string; units?: string[] }

/** กระดาษคำตอบ 1 แผ่นเป็น SVG (ใช้พิมพ์จริง และใช้จำลองภาพถ่ายตอนทดสอบตัวอ่าน) */
export function sheetSvg({ title, subtitle, qr, qrCaption, units = [] }: SheetOptions): string {
  let o = ''
  const text = (x: number, y: number, s: string, size = 12, anchor = 'start', weight = 400, fill = '#111') =>
    (o += `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`)
  const rect = (x: number, y: number, w: number, h: number, fill = 'none', stroke = '#666', rx = 0) => (o += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`)
  const square = (x: number, y: number, s: number) => (o += `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" fill="#000"/>`)

  for (const c of CORNERS) square(c.x, c.y, CORNER_SIZE)
  for (const d of ALL_DOTS) square(d.x, d.y, DOT_SIZE)

  text(70, 58, title, 22, 'start', 800)
  text(70, 80, subtitle, 13, 'start', 600, '#444')
  text(70, 112, 'ชื่อ-สกุล', 13, 'start', 600)
  text(400, 112, 'ห้อง', 13, 'start', 600)
  o += '<path d="M124 115H385M430 115H560" stroke="#999" stroke-dasharray="2 2"/>'

  const m = QR_BOX.size / qr.length
  let d = ''
  qr.forEach((row, r) => row.forEach((on, c) => on && (d += `M${(QR_BOX.x + c * m).toFixed(2)} ${(QR_BOX.y + r * m).toFixed(2)}h${m.toFixed(2)}v${m.toFixed(2)}h-${m.toFixed(2)}z`)))
  o += `<path d="${d}" fill="#000" shape-rendering="crispEdges"/>`
  text(QR_BOX.x + QR_BOX.size / 2, 130, qrCaption, 9, 'middle', 600, '#444')

  const section = (y: number, s: string) => {
    rect(60, y, 674, 22, '#eaf1ec', '#b9cdbf', 5)
    text(72, y + 16, s, 13, 'start', 700, '#1f5e46')
  }
  section(140, 'ตอนที่ 1 ปรนัย · ฝนให้เต็มวง ข้อละ 1 วง')
  section(446, 'ตอนที่ 2 อัตนัย · เขียนคำตอบในช่อง (ชิดซ้าย) แล้วฝนให้ตรงกัน')
  section(792, 'ตอนที่ 3 แสดงวิธีทำ · ครูตรวจแล้วฝนคะแนน')

  text(118, 176, 'รหัส (ชิดซ้าย)', 11, 'middle', 700)
  for (let c = 0; c < ID_DIGITS; c++) rect(69 + c * 20, 181, 18, 20)
  for (let i = 0; i < MC_COUNT; i++) text(196 + Math.floor(i / 10) * 140, 190 + (i % 10) * 24, String(i + 1), 12, 'end', 700)
  for (let i = 0; i < NUM_COUNT; i++) {
    const x = 70 + i * 136
    text(x, 482, `${MC_COUNT + 1 + i}.`, 13, 'start', 800)
    if (units[i]) text(x + 116, 482, `หน่วย ${units[i]}`, 10, 'end', 400, '#555')
    for (let c = 0; c < NUM_COLS; c++) rect(x + c * 24, 486, 20, 24)
  }
  for (let i = 0; i < WORK_COUNT; i++) {
    const x = 60 + i * 342
    rect(x, 820, 332, 238, 'none', '#999', 6)
    text(x + 10, 840, `${MC_COUNT + NUM_COUNT + 1 + i}.`, 13, 'start', 800)
    for (let k = 0; k < 6; k++) o += `<path d="M${x + 12} ${870 + k * 30}H${x + 278}" stroke="#ddd"/>`
    o += `<path d="M${x + 288} 820V1058" stroke="#999"/>`
    text(x + 310, 1050, 'ครูให้', 10, 'middle', 700, '#555')
  }

  for (const g of GROUPS)
    g.at.forEach((p, k) => {
      o += `<circle cx="${p.x}" cy="${p.y}" r="${BUBBLE_R}" fill="#fff" stroke="${INK}" stroke-width="1"/>`
      text(p.x, p.y + 3.1, g.labels[k].replace('-', '−'), 8.5, 'middle', 600, INK)
    })
  text(SHEET_W / 2, 1104, 'ใช้ดินสอ 2B หรือปากกาดำ · ลบให้สะอาด · ห้ามขีดทับสี่เหลี่ยมดำ', 10, 'middle', 400, '#666')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET_W} ${SHEET_H}" style="display:block;width:100%;height:100%;font-family:'Noto Sans Thai',sans-serif;font-style:normal">${o}</svg>`
}
