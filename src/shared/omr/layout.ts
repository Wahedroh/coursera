/**
 * แบบกระดาษคำตอบ (A4) — พิกัดชุดเดียวใช้ทั้งตอนพิมพ์และตอนอ่าน
 * หน่วย = จุดบนกระดาษ 794×1123 (96 จุดต่อนิ้ว)
 */
export const SHEET_W = 794
export const SHEET_H = 1123
export const BUBBLE_R = 7.6
export const CHOICES = ['A', 'B', 'C', 'D', 'E'] as const
export const MC_COUNT = 40
export const NUM_COUNT = 5
export const NUM_COLS = 5
export const WORK_COUNT = 2
export const WORK_MAX = 5
/** รหัสนักเรียนยาวสุด 5 หลัก (คนที่สั้นกว่าเว้นช่องที่เหลือ) */
export const ID_DIGITS = 5

export type Point = { x: number; y: number }
export type GroupKind = 'id' | 'mc' | 'num' | 'work'
/** วงที่เลือกได้แค่ 1 วง: ข้อปรนัย 1 ข้อ · 1 หลักของตัวเลข · ช่องคะแนนครู 1 ข้อ */
export type Group = { kind: GroupKind; /** เลขข้อบนกระดาษ (รหัสนักเรียน = 0) */ q: number; col: number; labels: string[]; at: Point[] }

/** มุมกระดาษ 4 จุด (จุดศูนย์กลาง): บนซ้าย บนขวา ล่างขวา ล่างซ้าย */
export const CORNER_SIZE = 24
export const CORNERS: Point[] = [
  { x: 44, y: 44 },
  { x: 750, y: 44 },
  { x: 750, y: 1079 },
  { x: 44, y: 1079 },
]
/** จุดเล็ก: แก้กระดาษโค้งงอ/ย่น */
export const DOT_SIZE = 13
const SIDE_YS = [303, 476, 640, 786]
export const DOTS = {
  left: SIDE_YS.map((y) => ({ x: 38.5, y })),
  right: SIDE_YS.map((y) => ({ x: 755.5, y })),
  top: { x: 440, y: 44 },
  bottom: { x: 440, y: 1079 },
}
export const ALL_DOTS: Point[] = [...DOTS.left, ...DOTS.right, DOTS.top, DOTS.bottom]

/** กรอบ QR (ไม่รวมขอบขาว) */
export const QR_BOX = { x: 632, y: 34, size: 84 }

const digits = [...'0123456789']

export const GROUPS: Group[] = (() => {
  const out: Group[] = []
  for (let c = 0; c < ID_DIGITS; c++) out.push({ kind: 'id', q: 0, col: c, labels: digits, at: digits.map((_, r) => ({ x: 78 + c * 20, y: 214 + r * 20.5 })) })
  for (let i = 0; i < MC_COUNT; i++) {
    const x = 212 + Math.floor(i / 10) * 140
    out.push({ kind: 'mc', q: i + 1, col: 0, labels: [...CHOICES], at: CHOICES.map((_, k) => ({ x: x + k * 20, y: 186 + (i % 10) * 24 })) })
  }
  for (let i = 0; i < NUM_COUNT; i++)
    for (let c = 0; c < NUM_COLS; c++) {
      const labels = [c === 0 ? '-' : '/', '.', ...digits]
      out.push({ kind: 'num', q: MC_COUNT + 1 + i, col: c, labels, at: labels.map((_, r) => ({ x: 80 + i * 136 + c * 24, y: 522 + r * 19.4 })) })
    }
  for (let i = 0; i < WORK_COUNT; i++) {
    const labels = Array.from({ length: WORK_MAX + 1 }, (_, k) => String(k))
    out.push({ kind: 'work', q: MC_COUNT + NUM_COUNT + 1 + i, col: 0, labels, at: labels.map((_, k) => ({ x: 370 + i * 342, y: 838 + k * 38 })) })
  }
  return out
})()

/** ข้อความใน QR ของกระดาษทดลอง */
export const trialQr = (sheet: number) => `OMR1:T:${String(sheet).padStart(2, '0')}`
export function parseTrialQr(text: string): number | null {
  const m = /^OMR1:T:(\d{2})$/.exec(text.trim())
  return m ? Number(m[1]) : null
}
