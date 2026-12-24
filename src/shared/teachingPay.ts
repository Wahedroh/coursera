/**
 * ค่าสอน + ค่าเดินทาง แยก 3 กลุ่ม (ตามที่ครูกำหนด)
 * 1) ห้อง Change = ทุกโรงเรียน ยกเว้นประทีปวิทยา และคัมภีร์วิทยา · 2) ประทีปวิทยา · 3) คัมภีร์วิทยา
 * คาบละ 350 · เดินทางครั้งละ 200 (ดารุลฟุรกอน ครั้งละ 400 · ประทีปวิทยาไม่คิดค่าเดินทาง)
 * สอน/ชดออนไลน์ คาบละ 75% ของ 350 = 262.5 ไม่มีค่าเดินทาง · ชดที่โรงเรียนได้เต็ม 350
 * ค่าเดินทางนับทุกครั้งที่ไปถึงโรงเรียน (ไปต่อที่เดิมติดกันนับครั้งเดียว · ที่ปิดไม่นับ)
 */
export const PERIOD_RATE = 350
export const TRIP_RATE = 200
export const ONLINE_SHARE = 0.75
export const ONLINE_RATE = PERIOD_RATE * ONLINE_SHARE
const TRIP_RATE_BY_SCHOOL: { match: string; rate: number }[] = [
  { match: 'ดารุลฟุรกอน', rate: 400 },
  { match: 'ประทีป', rate: 0 },
]

export const PAY_GROUPS: { key: string; label: string; match: (school: string) => boolean }[] = [
  { key: 'change', label: 'ห้อง Change', match: (n) => !n.includes('ประทีป') && !n.includes('คัมภีร์') },
  { key: 'prateep', label: 'ประทีปวิทยา', match: (n) => n.includes('ประทีป') },
  { key: 'khampee', label: 'คัมภีร์วิทยา', match: (n) => n.includes('คัมภีร์') },
]

export const tripRateOf = (school: string) => TRIP_RATE_BY_SCHOOL.find((x) => school.includes(x.match))?.rate ?? TRIP_RATE

/** periods = คาบที่โรงเรียน · onlinePeriods = คาบออนไลน์ (คนละส่วนกัน) */
export type PayLine = { name: string; periods: number; onlinePeriods: number; trips: number; periodRate: number; onlineRate: number; tripRate: number; teach: number; travel: number; total: number }
export type PaySum = { periods: number; onlinePeriods: number; trips: number; teach: number; travel: number; total: number }
export type PayGroup = PaySum & { key: string; label: string; schools: PayLine[] }
export type TeachingPay = PaySum & { groups: PayGroup[] }

const sum = (xs: PaySum[]): PaySum => ({
  periods: xs.reduce((n, x) => n + x.periods, 0),
  onlinePeriods: xs.reduce((n, x) => n + x.onlinePeriods, 0),
  trips: xs.reduce((n, x) => n + x.trips, 0),
  teach: xs.reduce((n, x) => n + x.teach, 0),
  travel: xs.reduce((n, x) => n + x.travel, 0),
  total: xs.reduce((n, x) => n + x.total, 0),
})

/**
 * จากยอดรายโรงเรียน → ค่าสอนแยกกลุ่ม และรวมทุกโรงเรียน
 * `periods` ของ input = คาบทั้งหมดที่นับ (รวมออนไลน์) · `onlinePeriods` = ส่วนที่เป็นออนไลน์ · `visits` = ครั้งที่ไปโรงเรียน
 */
export function teachingPay(bySchool: { name: string; periods: number; onlinePeriods?: number; visits: number }[]): TeachingPay {
  const lines: PayLine[] = bySchool
    .filter((s) => s.periods > 0 || s.visits > 0)
    .map((s) => {
      const tripRate = tripRateOf(s.name)
      const online = Math.min(s.onlinePeriods ?? 0, s.periods)
      const onsite = s.periods - online
      const teach = onsite * PERIOD_RATE + online * ONLINE_RATE
      const travel = s.visits * tripRate
      return { name: s.name, periods: onsite, onlinePeriods: online, trips: s.visits, periodRate: PERIOD_RATE, onlineRate: ONLINE_RATE, tripRate, teach, travel, total: teach + travel }
    })
  const groups = PAY_GROUPS.map((g) => {
    const schools = lines.filter((l) => g.match(l.name))
    return { key: g.key, label: g.label, schools, ...sum(schools) }
  })
  return { groups, ...sum(groups) }
}

/** ยอดรายวันรายโรงเรียน (จาก /api/teacher/workload/pay-detail) — periods รวมออนไลน์แล้ว เหมือน bySchool */
export type PayDayLine = { date: string; id: string; name: string; periods: number; onlinePeriods: number; trips: number; visits: number; closedPeriods: number; classes: string[] }
export type PayDetail = { from: string; to: string; today: string; lines: PayDayLine[] }
export type PaySheetRow = PayLine & { date: string; classes: string[] }
export type PaySheetGroup = PaySum & { key: string; label: string; rows: PaySheetRow[] }

/** ใบสรุปค่าสอนรายเดือน: แถวรายวันแยก 3 กลุ่ม (ยอดรวมแต่ละกลุ่มเท่ากับ teachingPay ของยอดรายโรงเรียน) */
export function paySheet(lines: PayDayLine[]): PaySheetGroup[] {
  const rows: PaySheetRow[] = [...lines]
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'th'))
    .flatMap((l) => teachingPay([l]).groups.flatMap((g) => g.schools).map((p) => ({ ...p, date: l.date, classes: l.classes })))
  return PAY_GROUPS.map((g) => {
    const rs = rows.filter((r) => g.match(r.name))
    return { key: g.key, label: g.label, rows: rs, ...sum(rs) }
  })
}
