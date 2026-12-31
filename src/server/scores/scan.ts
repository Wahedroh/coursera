import { and, desc, eq, ne, sql } from 'drizzle-orm'
import { answersOk, itemScore, mayWrite, sameParts, todoOf, type ScanBook, type ScanKey, type ScanSheet, type SheetInput, type SheetSaved } from '../../shared/scanScore'
import type { Db } from '../db/client'
import { classes, scanKeys, scanSheets, scoreItems, scores, students } from '../db/schema'
import { apiError } from '../http'
import { activeIn, getItem, importScores, saveScore } from './service'

const round2 = (v: number) => Math.round(v * 100) / 100
/** คะแนนสอบจริงในสมุด (ไม่รวมโบนัสพัฒนาการ) */
const rawScore = (r: { score: number | null; bonus: number | null }) => (r.score === null ? null : round2(r.score - (r.bonus ?? 0)))

async function keyOf(db: Db, itemId: string): Promise<ScanKey | null> {
  const [k] = await db.select({ data: scanKeys.data }).from(scanKeys).where(eq(scanKeys.itemId, itemId))
  return k?.data ?? null
}
const sheetsOf = (db: Db, itemId: string): Promise<ScanSheet[]> =>
  db.select({ studentId: scanSheets.studentId, answers: scanSheets.answers, asks: scanSheets.asks, applied: scanSheets.applied }).from(scanSheets).where(eq(scanSheets.itemId, itemId))
const rosterOf = (db: Db, itemId: string, classId: string) =>
  db
    .select({ id: students.id, zipgradeId: students.zipgradeId, title: students.title, firstName: students.firstName, lastName: students.lastName, score: scores.score, bonus: scores.bonus, absent: scores.absent, note: scores.note })
    .from(students)
    .leftJoin(scores, and(eq(scores.studentId, students.id), eq(scores.itemId, itemId)))
    .where(activeIn(classId))
    .orderBy(students.sortOrder, students.zipgradeId)

export async function scanBook(db: Db, itemId: string): Promise<ScanBook> {
  const item = await getItem(db, itemId)
  const [cls] = await db.select({ id: classes.id, name: classes.name }).from(classes).where(eq(classes.id, item.classId))
  const roster = await rosterOf(db, itemId, item.classId)
  return {
    item: { id: item.id, title: item.title, maxScore: item.maxScore },
    class: cls,
    key: await keyOf(db, itemId),
    students: roster.map((r) => ({ id: r.id, zipgradeId: r.zipgradeId, name: `${r.title ?? ''}${r.firstName} ${r.lastName}`.trim(), score: rawScore(r), absent: r.absent ?? false })),
    sheets: (await sheetsOf(db, itemId)).filter((s) => roster.some((r) => r.id === s.studentId)),
    others: await db
      .select({ id: scoreItems.id, title: scoreItems.title, className: classes.name })
      .from(scanKeys)
      .innerJoin(scoreItems, eq(scoreItems.id, scanKeys.itemId))
      .innerJoin(classes, eq(classes.id, scoreItems.classId))
      .where(ne(scanKeys.itemId, itemId))
      .orderBy(desc(scanKeys.updatedAt))
      .limit(30),
  }
}

export async function scanKey(db: Db, itemId: string): Promise<ScanKey> {
  const key = await keyOf(db, itemId)
  if (!key) throw apiError('scan_key_missing', 'รายการนี้ยังไม่มีเฉลย', 404)
  return key
}

export async function saveScanKey(db: Db, itemId: string, key: ScanKey, t: number): Promise<void> {
  await getItem(db, itemId)
  const old = await keyOf(db, itemId)
  if (old && !sameParts(old.parts, key.parts)) {
    const [one] = await db.select({ id: scanSheets.studentId }).from(scanSheets).where(eq(scanSheets.itemId, itemId)).limit(1)
    // เลขข้อบนกระดาษที่สแกนแล้วจะเลื่อนหมด
    if (one) throw apiError('scan_parts_locked', 'สแกนกระดาษไปแล้ว เปลี่ยนจำนวนข้อไม่ได้ (แก้เฉลยและคะแนนต่อข้อได้)', 409)
  }
  await db.insert(scanKeys).values({ itemId, data: key, updatedAt: t }).onConflictDoUpdate({ target: scanKeys.itemId, set: { data: key, updatedAt: t } })
  await regradeScans(db, itemId, t)
}

/** คิดคะแนนกระดาษที่สแกนแล้วใหม่ (แก้เฉลย/คะแนนเต็ม) · คะแนนที่ครูแก้เองในสมุดไม่ถูกทับ · คืนจำนวนคนที่คิดใหม่ */
export async function regradeScans(db: Db, itemId: string, t: number): Promise<number> {
  const key = await keyOf(db, itemId)
  if (!key) return 0
  const item = await getItem(db, itemId)
  const sheets = await sheetsOf(db, itemId)
  if (!sheets.length) return 0
  const people = new Map((await rosterOf(db, itemId, item.classId)).map((r) => [r.id, r]))
  const rows: { zipgradeId: string; score: number }[] = []
  const ids: string[] = []
  for (const s of sheets) {
    const st = people.get(s.studentId)
    if (!st || todoOf(key, s).length) continue
    const next = itemScore(key, s.answers, item.maxScore)
    if (!mayWrite({ score: rawScore(st), absent: st.absent ?? false }, s.applied, next)) continue
    rows.push({ zipgradeId: st.zipgradeId, score: next })
    ids.push(st.id)
  }
  if (!rows.length) return 0
  await importScores(db, itemId, { rows, overwrite: true, absentMissing: false }, t)
  for (let i = 0; i < ids.length; i += 80)
    await db.run(sql`UPDATE scan_sheets SET applied = (SELECT round(s.score - s.bonus, 2) FROM scores s WHERE s.item_id = scan_sheets.item_id AND s.student_id = scan_sheets.student_id)
      WHERE item_id = ${itemId} AND student_id IN (${sql.join(ids.slice(i, i + 80).map((x) => sql`${x}`), sql`, `)})`)
  return rows.length
}

/** บันทึกคำตอบที่สแกน/ที่ครูตัดสิน แล้วลงคะแนนถ้าไม่มีอะไรค้าง · คะแนนที่ครูกรอกไว้เองไม่ถูกทับจนกว่าจะยืนยัน */
export async function saveScanSheet(db: Db, itemId: string, studentId: string, input: SheetInput, t: number): Promise<SheetSaved> {
  const item = await getItem(db, itemId)
  const key = await scanKey(db, itemId)
  if (!answersOk(key.parts, input.answers) || input.asks.some((a) => a.q > input.answers.length)) throw apiError('scan_mismatch', 'กระดาษไม่ตรงกับเฉลยของรายการนี้ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง', 400)
  const [st] = await db
    .select({ id: students.id, score: scores.score, bonus: scores.bonus, absent: scores.absent, note: scores.note, applied: scanSheets.applied })
    .from(students)
    .leftJoin(scores, and(eq(scores.studentId, students.id), eq(scores.itemId, itemId)))
    .leftJoin(scanSheets, and(eq(scanSheets.studentId, students.id), eq(scanSheets.itemId, itemId)))
    .where(and(eq(students.id, studentId), activeIn(item.classId)))
  if (!st) throw apiError('student_not_found', 'ไม่พบนักเรียนในห้องนี้', 404)
  const values = { answers: input.answers, asks: input.asks, updatedAt: t }
  await db
    .insert(scanSheets)
    .values({ itemId, studentId, ...values })
    .onConflictDoUpdate({ target: [scanSheets.itemId, scanSheets.studentId], set: values })
  const now = { score: rawScore(st), absent: st.absent ?? false }
  const sheet: ScanSheet = { studentId, answers: input.answers, asks: input.asks, applied: st.applied }
  if (todoOf(key, sheet).length) return { sheet, student: now }
  const next = itemScore(key, input.answers, item.maxScore)
  if (!input.overwrite && !mayWrite(now, st.applied, next)) return { sheet, student: now }
  await saveScore(db, itemId, studentId, { score: next, absent: false, note: st.note ?? '' }, t)
  await db.update(scanSheets).set({ applied: next }).where(and(eq(scanSheets.itemId, itemId), eq(scanSheets.studentId, studentId)))
  return { sheet: { ...sheet, applied: next }, student: { score: next, absent: false } }
}
