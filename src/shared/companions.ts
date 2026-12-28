import { z } from 'zod'
import { dateSchema } from './attendance'
import { tripRateOf } from './teachingPay'
import type { Stop } from './workload'

/** ค่าเดินทางเริ่มต้นของครูร่วมทาง: บาท ต่อคน ต่อสถานที่ ต่อครั้ง */
export const COMPANION_RATE = 200

export const companionInputSchema = z.object({
  name: z.string().trim().min(1, 'ใส่ชื่อครู').max(60),
  rate: z.number().int().min(0).max(10_000).default(COMPANION_RATE),
})
export const companionDaySchema = z.object({
  companionId: z.string().min(1).max(40),
  date: dateSchema,
  /** ไปด้วยกันที่ไหนบ้างวันนั้น (ว่าง = ไม่ได้ไปด้วยกัน) */
  places: z.array(z.object({ key: z.string().min(1).max(80), visit: z.number().int().min(1).max(20) })).max(30),
})
export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)

export type Companion = { id: string; name: string; rate: number }
/** ไปถึงสถานที่หนึ่งครั้ง · suggested = เลือกให้ก่อนเมื่อกดชื่อครู */
export type Visit = { key: string; visit: number; name: string; start: string | null; suggested: boolean }
export type CompanionTrip = { companionId: string; date: string; key: string; visit: number; name: string; amount: number }
export type CompanionDay = { date: string; places: Visit[]; companions: Companion[]; trips: CompanionTrip[] }
export type CompanionMonth = {
  id: string
  name: string
  count: number
  amount: number
  places: { name: string; count: number }[]
  days: { date: string; places: string[]; amount: number }[]
}

export const visitId = (v: { key: string; visit: number }) => `${v.key}#${v.visit}`

/** สถานที่ที่ไปในวันนั้น นับแบบเดียวกับการเดินทางของครู: ที่เดิมติดกัน = 1 · A → B → A = 3 · ที่ปิดและออนไลน์ไม่นับ */
export function visitsOf(stops: Pick<Stop, 'key' | 'name' | 'start' | 'closed' | 'countTrips' | 'makeup'>[]): Visit[] {
  const out: Visit[] = []
  for (const s of stops) {
    if (s.closed || s.makeup?.mode === 'online' || out.at(-1)?.key === s.key) continue
    out.push({ key: s.key, visit: out.filter((v) => v.key === s.key).length + 1, name: s.name, start: s.start, suggested: s.countTrips && tripRateOf(s.name) > 0 })
  }
  return out
}

/** สรุปรายเดือนต่อคน เรียงตามชื่อ */
export function companionMonth(companions: Companion[], trips: CompanionTrip[]): CompanionMonth[] {
  return companions
    .map((c) => {
      const mine = trips.filter((t) => t.companionId === c.id)
      const places = new Map<string, number>()
      const days = new Map<string, { date: string; places: string[]; amount: number }>()
      for (const t of mine) {
        places.set(t.name, (places.get(t.name) ?? 0) + 1)
        const d = days.get(t.date) ?? { date: t.date, places: [], amount: 0 }
        d.places.push(t.name)
        d.amount += t.amount
        days.set(t.date, d)
      }
      return {
        id: c.id,
        name: c.name,
        count: mine.length,
        amount: mine.reduce((n, t) => n + t.amount, 0),
        places: [...places].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'th')),
        days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
      }
    })
    .filter((c) => c.count)
    .sort((a, b) => a.name.localeCompare(b.name, 'th'))
}

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`
const baht = (n: number) => n.toLocaleString('en-US')
/** ข้อความสรุปของครูหนึ่งคน สำหรับคัดลอกส่งต่อ */
export function companionText(c: CompanionMonth, monthLabel: string): string {
  return [
    `ร่วมเดินทาง ${monthLabel}`,
    c.name,
    '',
    ...c.days.map((d) => `${dm(d.date)} ${d.places.join(', ')} ${baht(d.amount)} บาท`),
    '',
    ...c.places.map((p) => `${p.name} ${p.count} ครั้ง`),
    `รวม ${c.count} ครั้ง ${baht(c.amount)} บาท`,
  ].join('\n')
}
