import { and, eq, inArray, sql } from 'drizzle-orm'
import { examExp } from '../../shared/points'
import { newId, now, type Db } from '../db/client'
import { pointEvents, scoreItems, scores } from '../db/schema'

const prefixOf = (itemId: string) => `exam:${itemId}:`

/** EXP จากคะแนนสอบของรายการนี้ ให้ตรงกับสถานะปัจจุบัน (เผยแพร่ · หมวด · คะแนนเต็ม · คะแนนนับ)
 *  ไม่พบรายการ/ยังไม่เผยแพร่/หมวดอื่น = ไม่มี EXP · คงเวลาเดิมของ EXP ที่เคยได้ · only = เฉพาะบางคน */
export async function syncExamExp(db: Db, itemId: string, only?: string[], t = now(), loaded?: typeof scoreItems.$inferSelect): Promise<void> {
  const prefix = prefixOf(itemId)
  const [item] = loaded?.id === itemId ? [loaded] : await db.select().from(scoreItems).where(eq(scoreItems.id, itemId))
  const inScope = (studentId: string) => !only || only.includes(studentId)
  const existing = (
    await db
      .select({ studentId: pointEvents.studentId, refId: pointEvents.refId, delta: pointEvents.delta })
      .from(pointEvents)
      .where(and(eq(pointEvents.source, 'exam'), sql`substr(${pointEvents.refId}, 1, ${prefix.length}) = ${prefix}`))
  ).filter((e) => inScope(e.studentId))
  const want = new Map<string, number>()
  if (item?.published) {
    const rows = await db
      .select({ studentId: scores.studentId, score: scores.score, absent: scores.absent })
      .from(scores)
      .where(only ? and(eq(scores.itemId, itemId), inArray(scores.studentId, only)) : eq(scores.itemId, itemId))
    for (const r of rows) {
      const d = r.absent ? 0 : examExp(item.category, r.score, item.maxScore)
      if (d > 0) want.set(r.studentId, d)
    }
  }
  const have = new Map(existing.map((e) => [e.studentId, e.delta]))
  const reason = `สอบ: ${item?.title ?? ''}`
  const stmts = [
    ...[...want].filter(([id, d]) => have.get(id) !== d).map(([studentId, delta]) =>
      db
        .insert(pointEvents)
        .values({ id: newId(), studentId, delta, reason, source: 'exam', refId: prefix + studentId, createdAt: t })
        .onConflictDoUpdate({ target: [pointEvents.source, pointEvents.refId], set: { delta, reason } }),
    ),
    ...existing.filter((e) => !want.has(e.studentId)).map((e) => db.delete(pointEvents).where(and(eq(pointEvents.source, 'exam'), eq(pointEvents.refId, e.refId!)))),
  ]
  for (let i = 0; i < stmts.length; i += 40) {
    const chunk = stmts.slice(i, i + 40)
    await db.batch(chunk as [(typeof chunk)[number], ...(typeof chunk)[number][]])
  }
}
