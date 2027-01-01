/**
 * แบบกระดาษคำตอบ (A4) — พิกัดชุดเดียวใช้ทั้งตอนพิมพ์และตอนอ่าน
 * หน่วย = จุดบนกระดาษ 794×1123 (96 จุดต่อนิ้ว)
 */
export const SHEET_W = 794
export const SHEET_H = 1123
export const BUBBLE_R = 7.6
export const CHOICES = ['A', 'B', 'C', 'D', 'E'] as const
/** จำนวนข้อของแต่ละส่วน (0 = ไม่มีส่วนนี้) */
export type Parts = { mc: number; num: number; work: number }
export type PartKind = keyof Parts
export const PART_KINDS: PartKind[] = ['mc', 'num', 'work']
export const MAX_PARTS: Parts = { mc: 100, num: 15, work: 8 }
export const DEFAULT_PARTS: Parts = { mc: 40, num: 5, work: 2 }
export const NUM_COLS = 5
export const WORK_MAX = 5

export type Point = { x: number; y: number }
/** วงที่เลือกได้แค่ 1 วง: ข้อปรนัย 1 ข้อ · 1 หลักของตัวเลข · ช่องคะแนนครู 1 ข้อ */
export type Group = { kind: PartKind; /** เลขข้อบนกระดาษ */ q: number; col: number; labels: string[]; at: Point[] }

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

// ── จัดหน้า: ส่วนที่เลือกเรียงจากบนลงล่าง ส่วนแสดงวิธีทำได้พื้นที่ที่เหลือทั้งหมด ──
const TOP = 140
const BOTTOM = 1062
/** แถบหัวข้อของแต่ละส่วน + ช่องไฟ */
const HEAD = 30
const MC_COLS = 5
const MC_ROW = 24
const MC_COL_W = 134
const NUM_PER_ROW = 5
const NUM_ROW = 276
/** ช่องวิธีทำเตี้ยกว่านี้เขียนไม่พอ */
const WORK_MIN = 200

export type Box = { q: number; x: number; y: number; w: number; h: number }
export type SheetLayout = {
  parts: Parts
  groups: Group[]
  /** แถบหัวข้อ: ส่วนไหน อยู่ที่ y เท่าไร */
  heads: { kind: PartKind; y: number }[]
  /** ช่องเขียนตัวเลข 5 ช่องต่อข้อ (x, y = มุมบนซ้ายของช่องแรก) */
  nums: { q: number; x: number; y: number }[]
  works: Box[]
}

const mcHeight = (n: number) => (n ? HEAD + 16 + Math.ceil(n / MC_COLS) * MC_ROW : 0)
const numHeight = (n: number) => (n ? HEAD + 4 + Math.ceil(n / NUM_PER_ROW) * NUM_ROW : 0)
const workRows = (n: number) => (n === 1 ? 1 : Math.ceil(n / 2))

export function fits(p: Parts): boolean {
  if (PART_KINDS.some((k) => !Number.isInteger(p[k]) || p[k] < 0 || p[k] > MAX_PARTS[k])) return false
  if (p.mc + p.num + p.work === 0) return false
  const rest = BOTTOM - TOP - mcHeight(p.mc) - numHeight(p.num)
  return p.work ? (rest - HEAD) / workRows(p.work) >= WORK_MIN : rest >= 0
}

/** ส่วนนี้ใส่ได้มากสุดกี่ข้อเมื่อส่วนอื่นเท่าเดิม · null = ลดส่วนนี้จนหมดก็ยังไม่พอ */
export function roomFor(p: Parts, kind: PartKind): number | null {
  for (let n = MAX_PARTS[kind]; n >= 0; n--) if (fits({ ...p, [kind]: n })) return n
  return null
}

const cache = new Map<string, SheetLayout>()
/** พิกัดทั้งแผ่นตามจำนวนข้อ · null = ใส่ไม่พอ 1 หน้า */
export function layoutOf(p: Parts): SheetLayout | null {
  if (!fits(p)) return null
  const key = partsKey(p)
  const hit = cache.get(key)
  if (hit) return hit
  const out: SheetLayout = { parts: { mc: p.mc, num: p.num, work: p.work }, groups: [], heads: [], nums: [], works: [] }
  let y = TOP
  let q = 1
  if (p.mc) {
    out.heads.push({ kind: 'mc', y })
    const rows = Math.ceil(p.mc / MC_COLS)
    for (let i = 0; i < p.mc; i++) {
      const x = 98 + Math.floor(i / rows) * MC_COL_W
      out.groups.push({ kind: 'mc', q: q++, col: 0, labels: [...CHOICES], at: CHOICES.map((_, k) => ({ x: x + k * 20, y: y + 46 + (i % rows) * MC_ROW })) })
    }
    y += mcHeight(p.mc)
  }
  if (p.num) {
    out.heads.push({ kind: 'num', y })
    for (let i = 0; i < p.num; i++) {
      const x = 70 + (i % NUM_PER_ROW) * 136
      const top = y + HEAD + 14 + Math.floor(i / NUM_PER_ROW) * NUM_ROW
      out.nums.push({ q, x, y: top })
      for (let c = 0; c < NUM_COLS; c++) {
        const labels = [c === 0 ? '-' : '/', '.', ...'0123456789']
        out.groups.push({ kind: 'num', q, col: c, labels, at: labels.map((_, r) => ({ x: x + 10 + c * 24, y: top + 36 + r * 19.4 })) })
      }
      q++
    }
    y += numHeight(p.num)
  }
  if (p.work) {
    out.heads.push({ kind: 'work', y })
    const each = (BOTTOM - y - HEAD) / workRows(p.work)
    for (let i = 0; i < p.work; i++) {
      // ข้อสุดท้ายที่ไม่มีคู่ ใช้เต็มความกว้าง
      const wide = i === p.work - 1 && p.work % 2 === 1
      const box = { q: q++, x: 60 + (i % 2) * 342, y: y + HEAD + Math.floor(i / 2) * each, w: wide ? 674 : 332, h: each - 8 }
      const step = Math.min(38, (box.h - 40) / WORK_MAX - 2)
      const labels = Array.from({ length: WORK_MAX + 1 }, (_, k) => String(k))
      out.works.push(box)
      out.groups.push({ kind: 'work', q: box.q, col: 0, labels, at: labels.map((_, k) => ({ x: box.x + box.w - 22, y: box.y + 18 + k * step })) })
    }
  }
  cache.set(key, out)
  return out
}

// ── QR ───────────────────────────────────────────────────────
// บอกรูปแบบกระดาษเสมอ ตัวอ่านจึงรู้ตำแหน่งวงเอง · ไม่มีชื่อนักเรียน
const partsKey = (p: Parts) => `${p.mc}-${p.num}-${p.work}`
export const QR_PREFIX = 'OMR2:'
export const trialQr = (sheet: number, p: Parts) => `${QR_PREFIX}T:${String(sheet).padStart(2, '0')}:${partsKey(p)}`
/** ชุดข้อสอบ (กันลอก): พิมพ์มากับกระดาษ นักเรียนไม่ต้องฝนเลือกชุด */
export const SET_NAMES = ['A', 'B', 'C', 'D'] as const
export type SetName = (typeof SET_NAMES)[number]
/** สลับชุดตามเลขที่: 1 = A, 2 = B, … (พิมพ์ใหม่เมื่อไรก็ได้ชุดเดิม) */
export const setFor = (no: number, sets: number): SetName | undefined => (sets > 1 ? SET_NAMES[(no - 1) % sets] : undefined)
// ชุดอยู่ในตัวอักษรบอกชนิด (S = ไม่มีชุด) ไม่ต่อท้าย เพราะเกิน 20 ตัวแล้ว QR จะถี่ขึ้น กล้องอ่านยากขึ้นมาก (รหัส 5 หลัก = 19–20 ตัวพอดี)
export const studentQr = (id: string, p: Parts, set?: SetName) => `${QR_PREFIX}${set ?? 'S'}:${id.toUpperCase()}:${partsKey(p)}`
/** แผ่นสำรองไม่มีชื่อ: serial แยกแต่ละแผ่นที่พิมพ์ (ถ่ายเอกสารแล้วเลขซ้ำได้ จึงถามครูทุกแผ่น ไม่จำว่าเป็นของใคร) */
export const spareQr = (serial: string, p: Parts, set?: SetName) => `${QR_PREFIX}N${set ?? ''}:${serial}:${partsKey(p)}`
/** รหัสที่ QR แบบตัวอักษรใหญ่+ตัวเลขเก็บได้ */
export const canPrintId = (id: string) => /^[0-9A-Z-]{1,20}$/.test(id)

export type SheetCode = { type: 'trial'; sheet: number; layout: SheetLayout } | { type: 'student'; id: string; set?: SetName; layout: SheetLayout } | { type: 'spare'; serial: string; set?: SetName; layout: SheetLayout }
export function parseSheetQr(text: string): SheetCode | null {
  const m = /^OMR2:(?:T:(\d{2})|([SA-D]):([0-9A-Z-]{1,20})|N([A-D])?:([0-9A-Z]{4})):(\d{1,3})-(\d{1,2})-(\d)$/.exec(text.trim())
  const layout = m && layoutOf({ mc: Number(m[6]), num: Number(m[7]), work: Number(m[8]) })
  if (!m || !layout) return null
  if (m[1]) return { type: 'trial', sheet: Number(m[1]), layout }
  const name = m[5] ? m[4] : m[2] === 'S' ? undefined : m[2]
  const set = name ? { set: name as SetName } : {}
  return m[5] ? { type: 'spare', serial: m[5], ...set, layout } : { type: 'student', id: m[3], ...set, layout }
}
