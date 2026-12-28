import { and, asc, eq, gte, lte } from 'drizzle-orm'
import type { z } from 'zod'
import { companionMonth, visitId, visitsOf, type Companion, type CompanionDay, type companionDaySchema, type companionInputSchema, type CompanionMonth, type CompanionTrip } from '../../shared/companions'
import { newId, type Db } from '../db/client'
import { companions, companionTrips } from '../db/schema'
import { apiError } from '../http'
import { dayPlan } from '../workload/service'

type Input = z.infer<typeof companionInputSchema>

const listCompanions = (db: Db): Promise<Companion[]> =>
  db.select({ id: companions.id, name: companions.name, rate: companions.rate }).from(companions).where(eq(companions.archived, false)).orderBy(asc(companions.name))

async function tripsBetween(db: Db, from: string, to: string): Promise<CompanionTrip[]> {
  const rows = await db
    .select()
    .from(companionTrips)
    .where(and(gte(companionTrips.date, from), lte(companionTrips.date, to)))
    .orderBy(asc(companionTrips.date), asc(companionTrips.createdAt))
  return rows.map((r) => ({ companionId: r.companionId, date: r.date, key: r.placeKey, visit: r.visit, name: r.placeName, amount: r.amount }))
}

const byName = async (db: Db, name: string) => (await db.select().from(companions).where(eq(companions.name, name)))[0]
const duplicate = () => apiError('companion_exists', 'มีครูชื่อนี้แล้ว', 409)

/** เพิ่มครู · ชื่อเดิมที่เคยลบ = เอากลับมา (ประวัติเดิมยังอยู่) */
export async function addCompanion(db: Db, input: Input, t: number): Promise<string> {
  const old = await byName(db, input.name)
  if (old && !old.archived) throw duplicate()
  if (old) {
    await db.update(companions).set({ archived: false, rate: input.rate }).where(eq(companions.id, old.id))
    return old.id
  }
  const id = newId()
  await db.insert(companions).values({ id, ...input, createdAt: t })
  return id
}

/** แก้ชื่อ/ราคา · ราคาใหม่ใช้กับครั้งที่บันทึกหลังจากนี้ ของเดิมไม่เปลี่ยน */
export async function updateCompanion(db: Db, id: string, input: Input): Promise<void> {
  const same = await byName(db, input.name)
  if (same && same.id !== id) throw duplicate()
  const r = await db.update(companions).set(input).where(eq(companions.id, id)).returning({ id: companions.id })
  if (!r.length) throw notFound()
}
const notFound = () => apiError('companion_not_found', 'ไม่พบครูคนนี้', 404)

/** เอาออกจากรายชื่อ · ที่บันทึกไว้แล้วยังอยู่ในสรุปรายเดือน */
export async function removeCompanion(db: Db, id: string): Promise<void> {
  const r = await db.update(companions).set({ archived: true }).where(eq(companions.id, id)).returning({ id: companions.id })
  if (!r.length) throw notFound()
}

export async function companionDay(db: Db, date: string): Promise<CompanionDay> {
  const [plan, list, trips] = await Promise.all([dayPlan(db, date), db.select().from(companions).orderBy(asc(companions.name)), tripsBetween(db, date, date)])
  const places = visitsOf(plan.stops)
  // ที่ที่เคยบันทึกไว้แต่ตารางวันนั้นเปลี่ยนไปแล้ว: ยังโชว์ให้แก้ได้
  for (const t of trips) if (!places.some((p) => visitId(p) === visitId(t))) places.push({ key: t.key, visit: t.visit, name: t.name, start: null, suggested: false })
  return {
    date,
    places,
    companions: list.filter((c) => !c.archived || trips.some((t) => t.companionId === c.id)).map(({ id, name, rate }) => ({ id, name, rate })),
    trips,
  }
}

/** บันทึกว่าครูคนนี้ไปที่ไหนด้วยบ้างในวันนั้น (แทนที่ของเดิมทั้งวัน · ที่เดิมที่ยังอยู่คงราคาเดิม) */
export async function saveCompanionDay(db: Db, input: z.infer<typeof companionDaySchema>, t: number): Promise<CompanionDay> {
  const { companionId, date } = input
  const [c] = await db.select().from(companions).where(eq(companions.id, companionId))
  if (!c) throw notFound()
  const day = await companionDay(db, date)
  const want = new Set(input.places.map(visitId))
  const chosen = day.places.filter((p) => want.has(visitId(p)))
  if (chosen.length !== want.size) throw apiError('place_not_found', 'ตารางวันนี้เปลี่ยนไปแล้ว ลองโหลดหน้าใหม่', 409)
  const mine = and(eq(companionTrips.companionId, companionId), eq(companionTrips.date, date))
  for (const x of day.trips)
    if (x.companionId === companionId && !want.has(visitId(x))) await db.delete(companionTrips).where(and(mine, eq(companionTrips.placeKey, x.key), eq(companionTrips.visit, x.visit)))
  if (chosen.length)
    for (let i = 0; i < chosen.length; i += 12)
      await db
        .insert(companionTrips)
        .values(chosen.slice(i, i + 12).map((p) => ({ companionId, date, placeKey: p.key, visit: p.visit, placeName: p.name, amount: c.rate, createdAt: t })))
        .onConflictDoNothing()
  return { ...day, trips: await tripsBetween(db, date, date) }
}

export async function monthSummary(db: Db, month: string): Promise<CompanionMonth[]> {
  const [list, trips] = await Promise.all([db.select().from(companions), tripsBetween(db, `${month}-01`, `${month}-31`)])
  return companionMonth(list, trips)
}

export { listCompanions }
