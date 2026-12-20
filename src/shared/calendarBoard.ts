/** ปฏิทินใหญ่ของครู: ทุกอย่างในแต่ละวัน เขียนย่อในช่องวัน */
export const BOARD_KINDS = ['holiday', 'closed', 'teach', 'makeup', 'appt', 'exam', 'makeupExam', 'activity', 'due', 'todo', 'leave'] as const
export type BoardKind = (typeof BOARD_KINDS)[number]

export const BOARD_LABEL: Record<BoardKind, string> = {
  holiday: 'วันหยุด',
  closed: 'งดสอน',
  teach: 'สอน',
  makeup: 'สอนชดเชย',
  appt: 'นัด',
  exam: 'สอบ',
  makeupExam: 'สอบย้อนหลัง',
  activity: 'กิจกรรม',
  due: 'ครบส่งงาน',
  todo: 'ต้องทำ',
  leave: 'นักเรียนลา',
}
/** สีแถบหน้ารายการ (อ่านง่ายทั้งธีมสว่าง/มืด) */
export const BOARD_COLOR: Record<BoardKind, string> = {
  holiday: '#8D8D8D',
  closed: '#B23B3B',
  teach: '#1F7A4D',
  makeup: '#7B4FB8',
  appt: '#0E7C86',
  exam: '#E53935',
  makeupExam: '#C2185B',
  activity: '#2F5C9E',
  due: '#D98E1C',
  todo: '#5D6B7A',
  leave: '#A0702A',
}

export type BoardEntry = {
  kind: BoardKind
  /** ข้อความย่อในช่องวัน */
  short: string
  /** รายละเอียดเต็ม (ตอนแตะวัน) */
  full: string
  /** HH:MM หรือคาบ (ว่างได้) */
  time: string
  url: string | null
  /** เฉพาะ todo: id ไว้ติ๊กทำแล้ว */
  id?: string
  done?: boolean
  /** งดสอนที่ต้องสอนชดเชยแต่ยังไม่ได้ชด */
  owed?: boolean
}
export type BoardDay = { date: string; entries: BoardEntry[] }
export type CalendarBoard = { month: string; today: string; paused: boolean; days: BoardDay[] }

/** ชื่อโรงเรียนแบบสั้น: ตัดคำว่า "โรงเรียน" ข้างหน้า */
export const shortSchool = (name: string) => name.replace(/^(โรงเรียน|รร\.)\s*/, '').trim() || name

const ORDER: Record<BoardKind, number> = Object.fromEntries(BOARD_KINDS.map((k, i) => [k, i])) as Record<BoardKind, number>
/** วันหยุด/งดสอนขึ้นก่อน แล้วเรียงตามเวลา (รายการที่ไม่มีเวลาอยู่ท้ายกลุ่มเวลา) */
export function sortEntries(xs: BoardEntry[]): BoardEntry[] {
  const timed = (k: BoardKind) => k === 'teach' || k === 'makeup' || k === 'appt' || k === 'closed'
  return [...xs].sort((a, b) => {
    const ga = a.kind === 'holiday' ? 0 : timed(a.kind) ? 1 : 2
    const gb = b.kind === 'holiday' ? 0 : timed(b.kind) ? 1 : 2
    if (ga !== gb) return ga - gb
    if (ga === 1) return a.time.localeCompare(b.time) || ORDER[a.kind] - ORDER[b.kind]
    return ORDER[a.kind] - ORDER[b.kind] || Number(a.done ?? false) - Number(b.done ?? false) || a.time.localeCompare(b.time)
  })
}

/** รวมรายการชื่อเดียวกันหลายห้อง: "สอบกลางภาค (ม.4/1, ม.4/2)" */
export function joinClasses(names: string[]): string {
  const u = [...new Set(names.filter(Boolean).map(shortSchool))]
  if (u.length <= 2) return u.join(', ')
  return `${u.slice(0, 2).join(', ')} +${u.length - 2}`
}
