import { and, eq } from 'drizzle-orm'
import { newId, type Db } from '../db/client'
import { attendanceDays, attendanceRecords, scoreItems, scores, settings, students } from '../db/schema'
import { apiError } from '../http'
import { deleteScoreItem } from '../scores/service'

/**
 * คะแนนพิเศษ (คะแนนเก็บ) ให้คนที่มาเรียนวันนั้นทั้งห้อง
 * = รายการคะแนน 1 รายการต่อวันเช็กชื่อ: มา (และสาย ถ้าเลือก) ได้เต็ม · คนอื่นได้ 0
 * เก็บว่าวันไหนผูกกับรายการไหนใน settings (attbonus:<dayId>)
 */
const key = (dayId: string) => `attbonus:${dayId}`
const thDay = (d: string) => new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(Date.parse(`${d}T00:00:00Z`))

async function linkedItem(db: Db, dayId: string) {
  const [row] = await db.select().from(settings).where(eq(settings.key, key(dayId)))
  if (!row) return null
  const { itemId, includeLate } = JSON.parse(row.value) as { itemId: string; includeLate: boolean }
  const [item] = await db.select().from(scoreItems).where(eq(scoreItems.id, itemId))
  return item ? { item, includeLate } : null
}

export async function dayBonus(db: Db, dayId: string): Promise<{ itemId: string | null; points: number; includeLate: boolean; count: number }> {
  const l = await linkedItem(db, dayId)
  if (!l) return { itemId: null, points: 0, includeLate: true, count: 0 }
  const got = await db.select({ score: scores.score }).from(scores).where(eq(scores.itemId, l.item.id))
  return { itemId: l.item.id, points: l.item.maxScore, includeLate: l.includeLate, count: got.filter((g) => (g.score ?? 0) > 0).length }
}

/** ให้ / อัปเดตตามสถานะเช็กชื่อล่าสุด */
export async function giveDayBonus(db: Db, dayId: string, p: { points: number; includeLate: boolean }, t: number): Promise<{ itemId: string; count: number }> {
  const [day] = await db.select().from(attendanceDays).where(eq(attendanceDays.id, dayId))
  if (!day) throw apiError('attendance_day_not_found', 'ไม่พบวันเช็กชื่อนี้', 404)
  const l = await linkedItem(db, dayId)
  let itemId = l?.item.id
  if (!itemId) {
    itemId = newId()
    await db.insert(scoreItems).values({ id: itemId, classId: day.classId, title: `คะแนนพิเศษ มาเรียน ${thDay(day.date)}`, category: 'other', maxScore: p.points, takenOn: day.date, published: true, makeupDays: 0, createdAt: t, updatedAt: t })
  } else {
    await db.update(scoreItems).set({ maxScore: p.points, updatedAt: t }).where(eq(scoreItems.id, itemId))
  }
  const value = JSON.stringify({ itemId, includeLate: p.includeLate })
  await db.insert(settings).values({ key: key(dayId), value }).onConflictDoUpdate({ target: settings.key, set: { value } })

  const roster = await db.select({ id: students.id }).from(students).where(and(eq(students.classId, day.classId), eq(students.active, true)))
  const recs = await db.select({ studentId: attendanceRecords.studentId, status: attendanceRecords.status }).from(attendanceRecords).where(eq(attendanceRecords.dayId, dayId))
  const status = new Map(recs.map((r) => [r.studentId, r.status]))
  const ok = (id: string) => status.get(id) === 'present' || (p.includeLate && status.get(id) === 'late')
  const id = itemId
  const stmts = roster.map((st) => {
    const values = { score: ok(st.id) ? p.points : 0, absent: false, bonus: 0, updatedAt: t }
    return db.insert(scores).values({ id: newId(), itemId: id, studentId: st.id, note: '', ...values }).onConflictDoUpdate({ target: [scores.itemId, scores.studentId], set: values })
  })
  for (let i = 0; i < stmts.length; i += 40) {
    const chunk = stmts.slice(i, i + 40)
    if (chunk.length) await db.batch(chunk as [(typeof chunk)[number], ...(typeof chunk)[number][]])
  }
  return { itemId: id, count: roster.filter((st) => ok(st.id)).length }
}

/** ยกเลิก = ลบรายการคะแนนพิเศษของวันนั้น */
export async function clearDayBonus(db: Db, dayId: string): Promise<void> {
  const l = await linkedItem(db, dayId)
  if (l) await deleteScoreItem(db, l.item.id)
  await db.delete(settings).where(eq(settings.key, key(dayId)))
}
