import { z } from 'zod'
import { dateSchema } from './attendance'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** ความยาวคาบมาตรฐาน (นาที) ใช้คิดจำนวนคาบจากช่วงเวลาในตารางสอน */
export const PERIOD_MINUTES = 50
/** จำนวนคาบของช่วงเวลา: ครูกำหนดเอง หรือคิดจากความยาว (ปัดเศษ อย่างน้อย 1) */
export function slotPeriods(s: { start: string; end: string; periods?: number | null }): number {
  if (s.periods) return s.periods
  return Math.max(1, Math.round((minutes(s.end) - minutes(s.start)) / PERIOD_MINUTES))
}

// ---------- ปิดโรงเรียน ----------
export const CLOSURE_REASONS = ['holiday', 'school-event', 'exam', 'disaster', 'leave', 'other'] as const
export type ClosureReason = (typeof CLOSURE_REASONS)[number]
export const CLOSURE_LABEL: Record<ClosureReason, string> = {
  holiday: 'วันหยุดราชการ',
  'school-event': 'กิจกรรมโรงเรียน',
  exam: 'สอบ',
  disaster: 'ภัยธรรมชาติ',
  leave: 'ครูลา',
  other: 'อื่น ๆ',
}
const MAX_CLOSURE_DAYS = 120
export const closureInputSchema = z
  .object({
    /** null = ปิดทุกโรงเรียน */
    schoolId: z.string().min(1).nullable(),
    from: dateSchema,
    to: dateSchema,
    reason: z.enum(CLOSURE_REASONS),
    note: z.string().trim().max(200).default(''),
    /** สร้างประกาศ "งดเรียน" ให้นักเรียนของโรงเรียนนั้น */
    notifyStudents: z.boolean().default(false),
    /** ลาเฉพาะห้องเดียว (วันเดียว) · periods = งดกี่คาบ (null = ทุกคาบของห้องนั้นวันนั้น) */
    classId: z.string().min(1).nullable().default(null),
    periods: z.number().int().min(1).max(12).nullable().default(null),
  })
  .refine((x) => x.from <= x.to, { message: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม' })
  .refine((x) => !x.classId || x.from === x.to, { message: 'ลาเฉพาะห้องได้ทีละวัน' })
  .refine((x) => !x.periods || x.classId, { message: 'ระบุจำนวนคาบได้เฉพาะการลาเฉพาะห้อง' })
  .refine((x) => (Date.parse(x.to) - Date.parse(x.from)) / 86400_000 < MAX_CLOSURE_DAYS, { message: `ปิดได้ครั้งละไม่เกิน ${MAX_CLOSURE_DAYS} วัน` })
export type ClosureInput = z.infer<typeof closureInputSchema>
export type Closure = {
  id: string
  schoolId: string | null
  schoolName: string | null
  /** ลาเฉพาะห้อง: ห้องและจำนวนคาบที่งด (null = ทุกคาบของห้องนั้นวันนั้น) */
  classId: string | null
  className: string | null
  periods: number | null
  from: string
  to: string
  reason: ClosureReason
  note: string
  createdAt: number
}
export const closureText = (c: Pick<Closure, 'reason' | 'note'>) => (c.note ? `${CLOSURE_LABEL[c.reason]} · ${c.note}` : CLOSURE_LABEL[c.reason])

// ---------- สถานที่ ----------
export type LatLng = { lat: number; lng: number }
const valid = (lat: number, lng: number): LatLng | null => (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null)
const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)'

/** อ่านพิกัดจากลิงก์ Google Maps / Apple Maps หรือข้อความ "lat, lng" */
export function parsePlace(text: string): LatLng | null {
  let s = text.trim()
  try {
    s = decodeURIComponent(s)
  } catch {
    // ใช้ข้อความเดิม
  }
  const tries = [
    new RegExp(`!3d${NUM}!4d${NUM}`), // หมุดสถานที่ของ Google (แม่นกว่า @)
    new RegExp(`[?&](?:q|query|ll|daddr|destination|sll|center)=${NUM},\\s*${NUM}`),
    new RegExp(`@${NUM},${NUM}`),
    new RegExp(`^${NUM}\\s*,\\s*${NUM}$`),
    new RegExp(`/(?:search|dir|place)/(?:[^/]*/)?${NUM},\\s*\\+?${NUM}`),
  ]
  for (const re of tries) {
    const m = re.exec(s)
    if (m) {
      const p = valid(Number(m[1]), Number(m[2]))
      if (p) return p
    }
  }
  return null
}

/** ลิงก์นำทางของ Apple Maps (เปิดแอปแผนที่) — ไม่มีพิกัดใช้ชื่อค้นหาแทน */
export function navUrl(place: { lat: number | null; lng: number | null; name: string }): string {
  const dest = place.lat !== null && place.lng !== null ? `${place.lat},${place.lng}` : encodeURIComponent(place.name)
  return `https://maps.apple.com/?daddr=${dest}&dirflg=d`
}

/** ลิงก์นำทางของ Google Maps (แจ้งเตือนนำทางไปสอน) — ไม่มีพิกัดใช้ชื่อค้นหาแทน */
export function googleNavUrl(place: { lat: number | null; lng: number | null; name: string }): string {
  const dest = place.lat !== null && place.lng !== null ? `${place.lat},${place.lng}` : encodeURIComponent(place.name)
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`
}

export const placeInputSchema = z.object({ mapUrl: z.string().trim().max(1000) })
export type SchoolPlace = { id: string; name: string; mapUrl: string | null; lat: number | null; lng: number | null; navLeadMinutes: number | null }
/** แจ้งเตือนนำทางล่วงหน้า (นาที) ที่เลือกได้ · null = ไม่เตือน */
export const NAV_LEAD_OPTIONS = [15, 30, 45, 60, 90, 120] as const
export const navLeadSchema = z.object({ navLeadMinutes: z.number().int().min(5).max(240).nullable() })
export const navLeadLabel = (m: number | null) => (m === null ? 'ไม่เตือน' : m % 60 === 0 ? `${m / 60} ชม.` : m > 60 ? `${Math.floor(m / 60)} ชม. ${m % 60} นาที` : `${m} นาที`)

// ---------- นัดพิเศษ ----------
export const appointmentInputSchema = z.object({
  date: dateSchema,
  start: z.string().regex(HHMM),
  title: z.string().trim().min(1).max(120),
  mapUrl: z.string().trim().max(1000).default(''),
})
export type AppointmentInput = z.infer<typeof appointmentInputSchema>

// ---------- สอนชดเชย ----------
export const MAKEUP_MODES = ['onsite', 'online'] as const
export type MakeupMode = (typeof MAKEUP_MODES)[number]
/** ลิงก์ของคาบชด (Meet / คลิป) ได้กี่ลิงก์ */
export const MAX_LINKS = 10
/** คอลัมน์ meet_url · video_url: บรรทัดละลิงก์ */
export const splitLinks = (v: string | null) => (v ? v.split('\n') : [])
export const joinLinks = (v: string[]) => v.join('\n') || null
export const isMeetLink = (u: string) => /^https:\/\/[^\s]+$/.test(u)
/** ลิงก์ Google Meet หลายลิงก์ · ซ้ำเก็บครั้งเดียว */
export const meetUrlsSchema = z
  .array(z.string().trim().max(500).refine(isMeetLink, 'ลิงก์ต้องขึ้นต้นด้วย https://'))
  .max(MAX_LINKS)
  .transform((us) => [...new Set(us)])
export const makeupInputSchema = z
  .object({
    closureId: z.string().min(1).nullable(),
    classIds: z.array(z.string().min(1)).min(1).max(20),
    date: dateSchema,
    start: z.string().regex(HHMM),
    end: z.string().regex(HHMM),
    mode: z.enum(MAKEUP_MODES),
    meetUrls: meetUrlsSchema.default([]),
    notifyStudents: z.boolean().default(false),
    /** แทนคาบของวันที่ (ไม่บังคับ) · หมายเหตุ · จำนวนคาบ (ไม่ใส่ = คิดจากเวลา 50 นาที/คาบ) */
    forDate: dateSchema.nullable().default(null),
    note: z.string().trim().max(200).default(''),
    periods: z.number().int().min(1).max(12).nullable().default(null),
  })
  .refine((x) => x.start < x.end, { message: 'เวลาจบต้องหลังเวลาเริ่ม' })
export type MakeupInput = z.infer<typeof makeupInputSchema>
export type MakeupItem = {
  id: string
  classId: string
  className: string
  schoolName: string
  date: string
  start: string
  end: string
  periods: number
  mode: MakeupMode
  /** ออนไลน์: ลิงก์ Google Meet (ได้หลายลิงก์) */
  meetUrls: string[]
  /** ออนไซต์: ลิงก์คลิป YouTube ที่สอนวันนั้น (ได้หลายคลิป) */
  videoUrls: string[]
  forDate: string | null
  note: string
  closure: { reason: ClosureReason; note: string } | null
}
export type MakeupSummary = {
  closures: {
    id: string
    schoolName: string | null
    from: string
    to: string
    reason: ClosureReason
    note: string
    makeupNeeded: boolean
    classes: { id: string; name: string; schoolName: string; closed: number; madeUp: number; online: number }[]
  }[]
  totals: { closed: number; madeUp: number; online: number; notNeeded: number; owed: number }
}
/** คาบที่ยังต้องสอนชดเชย (ทั้งเทอม) แยกโรงเรียน → ห้อง → การปิดที่ยังชดไม่ครบ */
export type OwedMakeups = {
  total: number
  schools: {
    name: string
    owed: number
    classes: { id: string; name: string; owed: number; closures: { id: string; from: string; to: string; reason: ClosureReason; note: string; closed: number; madeUp: number }[] }[]
  }[]
}
export type Appointment = { id: string; date: string; start: string; title: string; mapUrl: string | null; lat: number | null; lng: number | null }

// ---------- แผนรายวัน ----------
/** จุดแวะในวันหนึ่ง: คาบที่ติดกันในโรงเรียนเดียวกันรวมเป็นจุดเดียว · นัดพิเศษเป็นจุดของตัวเอง */
export type Stop = {
  kind: 'school' | 'appointment' | 'makeup'
  /** โรงเรียน = schoolId · นัด = appointment id */
  key: string
  name: string
  start: string
  end: string | null
  periods: number
  classes: { id: string; name: string; periods: number }[]
  closed: {
    reason: ClosureReason
    note: string
    closureId: string
    allSchools: boolean
    /** ลาเฉพาะห้อง (บางคาบ) ไม่ใช่ปิดทั้งโรงเรียน */
    classOnly: boolean
    makeupNeeded: boolean
    /** คาบชดเชยที่นับให้คาบที่ปิดนี้ (ต่อห้อง · periods = นับให้จุดนี้กี่คาบ) — ครบหรือยังดูที่ makeupLeft */
    madeUp: { classId: string; date: string; mode: MakeupMode; periods: number }[]
  } | null
  lat: number | null
  lng: number | null
  nav: string
  /** โรงเรียนนี้นับคาบ / นับการเดินทางไหม (ครูตั้งรายโรงเรียน) */
  countPeriods: boolean
  countTrips: boolean
  /** คาบสอนชดเชย */
  makeup?: { id: string; mode: MakeupMode; meetUrls: string[]; forDate: string | null; reason: ClosureReason | null; note: string }
}
/** คาบที่ปิดนี้ยังขาดอีกกี่คาบ (ต่อห้อง · ห้องที่ชดครบแล้ว = 0) */
export const makeupLeft = (s: Pick<Stop, 'classes' | 'closed'>) =>
  s.classes.map((c) => ({ ...c, left: Math.max(0, c.periods - (s.closed?.madeUp ?? []).filter((m) => m.classId === c.id).reduce((n, m) => n + m.periods, 0)) }))
export type DayPlan = { date: string; weekday: number; stops: Stop[]; periods: number; closedPeriods: number; trips: number }

/** นับการเดินทาง: จำนวนครั้งที่ย้ายไปอีกที่ (เช้า A + บ่าย B = 2 · A → B → A = 3) ไม่นับที่ที่ปิด
 *  ที่ที่ครูตั้ง "ไม่นับการเดินทาง": ไม่นับเที่ยวที่ไปที่นั้น แต่เที่ยวที่ออกจากที่นั้นไปที่อื่นยังนับ (A → B(ไม่นับ) → A = 2) */
export function countTrips(stops: (Pick<Stop, 'key' | 'closed'> & { countTrips?: boolean })[]): number {
  let n = 0
  let prev: string | null = null
  for (const s of stops) {
    if (s.closed) continue
    if (s.key !== prev && s.countTrips !== false) n++
    prev = s.key
  }
  return n
}
export const schoolCountingSchema = z.object({ countPeriods: z.boolean(), countTrips: z.boolean() })

export type WorkloadTargets = {
  schools: { id: string; name: string; countPeriods: boolean; countTrips: boolean; classes: { id: string; name: string; target: number | null; scheduled: number; slots: { id: string; weekday: number; start: string; end: string; periods: number; custom: boolean }[] }[]; target: number; scheduled: number }[]
  target: number
  scheduled: number
}
export type WorkloadRange = {
  from: string
  to: string
  today: string
  days: DayPlan[]
  /** รวมถึงวันนี้ (สอนจริง) และทั้งช่วง (ตามแผน) */
  done: { periods: number; trips: number; closedPeriods: number; makeupPeriods: number; onlinePeriods: number }
  planned: { periods: number; trips: number; closedPeriods: number; makeupPeriods: number; onlinePeriods: number }
  bySchool: { id: string; name: string; periods: number; onlinePeriods: number; trips: number; visits: number; closedPeriods: number }[]
}
export const weeklyPeriodsSchema = z.object({ weeklyPeriods: z.number().int().min(0).max(60).nullable() })
export const slotPeriodsSchema = z.object({ periods: z.number().int().min(1).max(12).nullable() })

// ---------- สรุปรายสัปดาห์ (คัดลอกส่งต่อ) ----------
/** สัปดาห์ของครู: เสาร์–ศุกร์ */
export function weekOf(date: string): { from: string; to: string } {
  const t = Date.parse(`${date}T00:00:00Z`)
  const dow = new Date(t).getUTCDay() // 0 อา … 6 ส
  const back = (dow + 1) % 7 // ถอยไปเสาร์
  const from = new Date(t - back * 86400_000).toISOString().slice(0, 10)
  const to = new Date(t + (6 - back) * 86400_000).toISOString().slice(0, 10)
  return { from, to }
}
/** สัปดาห์ที่ควรสรุป: เสาร์/อาทิตย์ = สัปดาห์ที่เพิ่งจบ · วันอื่น = สัปดาห์นี้ */
export function summaryWeek(today: string): { from: string; to: string } {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay()
  if (dow === 6 || dow === 0) return weekOf(new Date(Date.parse(`${today}T00:00:00Z`) - 2 * 86400_000).toISOString().slice(0, 10))
  return weekOf(today)
}

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const thaiDate = (d: string) => `${Number(d.slice(8, 10))} ${TH_MONTH[Number(d.slice(5, 7)) - 1]}`
/** "โรงเรียน ชั้น 4" → "ม.4" · ชื่อแบบอื่นใช้ตามเดิม */
const classLabel = (name: string) => {
  const m = name.match(/ชั้น\s*(\d+)/)
  return m ? `ม.${m[1]}` : name
}

/** โรงเรียนที่มีสอนในช่วงนี้ (ไม่รวมนัดหมาย/ที่ปิด) เรียงตามที่พบก่อน — ให้ครูเลือกว่าจะคัดลอกโรงเรียนไหน */
export function summarySchools(days: DayPlan[]): string[] {
  const out: string[] = []
  for (const d of days) for (const s of d.stops) if (s.kind !== 'appointment' && !s.closed && !out.includes(s.name)) out.push(s.name)
  return out
}

/**
 * ข้อความสรุปรายสัปดาห์ แบบที่ครูส่งทุกสัปดาห์:
 * ชื่อครู · "1/12 ประสาน 4 คาบ" เรียงตามวัน/เวลา (ชดเชยแยกบรรทัด บอกห้องและวันที่ชด) · รวมคาบ · เดินทางรวม + ต่อโรงเรียน
 * ไม่นับที่ที่ปิด · โรงเรียนที่ตั้งไม่นับคาบไม่มีบรรทัดคาบ · ที่ตั้งไม่นับการเดินทางไม่อยู่ในบรรทัดเดินทาง
 * `schools` = เฉพาะโรงเรียนที่ครูเลือกจะคัดลอก (ไม่ส่ง = ทุกโรงเรียน)
 */
export function weeklySummaryText(days: DayPlan[], teacherName: string, schools?: ReadonlySet<string>): string {
  const lines: string[] = []
  const tripOrder: string[] = []
  const trips = new Map<string, number>()
  let total = 0
  for (const d of days) {
    const regular = new Map<string, number>()
    const dayLines: (string | { school: string })[] = []
    let prev: string | null = null
    for (const s of d.stops) {
      if (s.closed) continue
      // นัดหมาย / โรงเรียนที่ครูไม่ได้เลือก: ไม่นับคาบ ไม่นับเดินทาง (แต่ถือว่าย้ายที่แล้ว)
      if (s.kind === 'appointment' || (schools && !schools.has(s.name))) {
        prev = s.key
        continue
      }
      if (s.key !== prev && s.countTrips !== false) {
        if (!trips.has(s.name)) tripOrder.push(s.name)
        trips.set(s.name, (trips.get(s.name) ?? 0) + 1)
      }
      prev = s.key
      if (!s.countPeriods || !s.periods) continue
      total += s.periods
      if (s.kind === 'makeup') {
        const what = [s.makeup?.mode === 'online' ? 'ชดออนไลน์' : 'ชดเชย', s.classes.map((c) => classLabel(c.name)).join(','), s.makeup?.forDate ? `ของ ${thaiDate(s.makeup.forDate)}` : '']
        dayLines.push(`${dm(d.date)} ${s.name} ${s.periods} คาบ(${what.filter(Boolean).join(' ')})`)
      } else {
        if (!regular.has(s.name)) dayLines.push({ school: s.name })
        regular.set(s.name, (regular.get(s.name) ?? 0) + s.periods)
      }
    }
    for (const l of dayLines) lines.push(typeof l === 'string' ? l : `${dm(d.date)} ${l.school} ${regular.get(l.school)} คาบ`)
  }
  const tripTotal = [...trips.values()].reduce((a, b) => a + b, 0)
  const footer = [`รวม ${total} คาบ`, tripTotal ? `เดินทาง ${tripTotal}  ${tripOrder.map((n) => `${n}${trips.get(n)}`).join(' ')}` : ''].filter(Boolean).join('\n')
  return [teacherName.trim(), lines.join('\n'), footer].filter(Boolean).join('\n\n')
}
