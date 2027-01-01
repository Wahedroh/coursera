import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { answersOk, itemScore, keyFor, mayWrite, paperOf, sameParts, sameScore, setNames, SHEET_PHOTO_DAYS, todoOf, type ScanBook, type ScanKey, type ScanSheet, type ShareLevel, type SheetInput, type SheetSaved, type StudentPaper } from '../../shared/scanScore'
import { newId, type Db } from '../db/client'
import { classes, scanKeys, scanSheets, scoreItems, scores, students } from '../db/schema'
import { checkImage, EXT, putImage } from '../files/service'
import { apiError } from '../http'
import { assertRoom, recordFile, removeFiles } from '../storage/service'
import { activeIn, getItem, importScores, saveScore } from './service'

const round2 = (v: number) => Math.round(v * 100) / 100
/** คะแนนสอบจริงในสมุด (ไม่รวมโบนัสพัฒนาการ) */
const rawScore = (r: { score: number | null; bonus: number | null }) => (r.score === null ? null : round2(r.score - (r.bonus ?? 0)))

async function keyRow(db: Db, itemId: string) {
  const [k] = await db.select({ data: scanKeys.data, share: scanKeys.share }).from(scanKeys).where(eq(scanKeys.itemId, itemId))
  return k ?? null
}
const keyOf = async (db: Db, itemId: string): Promise<ScanKey | null> => (await keyRow(db, itemId))?.data ?? null
const sheetsOf = (db: Db, itemId: string): Promise<ScanSheet[]> =>
  db.select({ studentId: scanSheets.studentId, answers: scanSheets.answers, asks: scanSheets.asks, set: scanSheets.variant, applied: scanSheets.applied, photo: scanSheets.photo }).from(scanSheets).where(eq(scanSheets.itemId, itemId))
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
  const row = await keyRow(db, itemId)
  return {
    item: { id: item.id, title: item.title, maxScore: item.maxScore, published: item.published },
    class: cls,
    key: row?.data ?? null,
    share: row?.share ?? 'off',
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
  if (old?.sets && setNames(old).length > setNames(key).length) {
    const [used] = await db.select({ set: scanSheets.variant }).from(scanSheets).where(and(eq(scanSheets.itemId, itemId), inArray(scanSheets.variant, setNames(old).slice(setNames(key).length)))).limit(1)
    if (used) throw apiError('scan_set_used', `สแกนกระดาษชุด ${used.set} ไปแล้ว ลบเฉลยชุดนี้ไม่ได้`, 409)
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
    const k = keyFor(key, s.set)
    if (!st || todoOf(k, s).length) continue
    const next = itemScore(k, s.answers, item.maxScore)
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
export async function saveScanSheet(db: Db, bucket: R2Bucket, itemId: string, studentId: string, input: SheetInput, t: number): Promise<SheetSaved> {
  const item = await getItem(db, itemId)
  const all = await scanKey(db, itemId)
  if (!setNames(all).includes(input.set)) throw apiError('scan_set_missing', `ยังไม่มีเฉลยชุด ${input.set}`, 400)
  const key = keyFor(all, input.set)
  if (!answersOk(key.parts, input.answers) || input.asks.some((a) => a.q > input.answers.length)) throw apiError('scan_mismatch', 'กระดาษไม่ตรงกับเฉลยของรายการนี้ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง', 400)
  const [st] = await db
    .select({ id: students.id, score: scores.score, bonus: scores.bonus, absent: scores.absent, note: scores.note, applied: scanSheets.applied, photo: scanSheets.photo })
    .from(students)
    .leftJoin(scores, and(eq(scores.studentId, students.id), eq(scores.itemId, itemId)))
    .leftJoin(scanSheets, and(eq(scanSheets.studentId, students.id), eq(scanSheets.itemId, itemId)))
    .where(and(eq(students.id, studentId), activeIn(item.classId)))
  if (!st) throw apiError('student_not_found', 'ไม่พบนักเรียนในห้องนี้', 404)
  const values = { answers: input.answers, asks: input.asks, variant: input.set, updatedAt: t, ...(input.scanned ? { photo: null } : {}) }
  await db
    .insert(scanSheets)
    .values({ itemId, studentId, ...values })
    .onConflictDoUpdate({ target: [scanSheets.itemId, scanSheets.studentId], set: values })
  if (input.scanned && st.photo) await removeFiles(db, bucket, [st.photo])
  const now = { score: rawScore(st), absent: st.absent ?? false }
  const sheet: ScanSheet = { studentId, answers: input.answers, asks: input.asks, set: input.set, applied: st.applied, photo: input.scanned ? null : st.photo }
  if (todoOf(key, sheet).length) return { sheet, student: now }
  const next = itemScore(key, input.answers, item.maxScore)
  if (!input.overwrite && !mayWrite(now, st.applied, next)) return { sheet, student: now }
  await saveScore(db, itemId, studentId, { score: next, absent: false, note: st.note ?? '' }, t)
  await db.update(scanSheets).set({ applied: next }).where(and(eq(scanSheets.itemId, itemId), eq(scanSheets.studentId, studentId)))
  return { sheet: { ...sheet, applied: next }, student: { score: next, absent: false } }
}

const oneSheet = (itemId: string, studentId: string) => and(eq(scanSheets.itemId, itemId), eq(scanSheets.studentId, studentId))

/** เก็บรูปกระดาษไว้เป็นหลักฐาน (แทนรูปเดิมของคนเดียวกัน) */
export async function saveSheetPhoto(db: Db, bucket: R2Bucket, itemId: string, studentId: string, body: ArrayBuffer, contentType: string, t: number): Promise<{ photo: string }> {
  if (body.byteLength > MAX_SHEET_BYTES) throw apiError('invalid_image', 'รูปใหญ่เกินไป', 400)
  const type = checkImage(body, contentType)
  const [old] = await db.select({ photo: scanSheets.photo }).from(scanSheets).where(oneSheet(itemId, studentId))
  if (!old) throw apiError('sheet_not_found', 'ยังไม่ได้สแกนกระดาษของคนนี้', 404)
  await assertRoom(db, body.byteLength, true)
  const photo = `sheet/${newId()}.${EXT[type]}`
  await putImage(bucket, photo, body, type)
  await recordFile(db, photo, body.byteLength, t)
  await db.update(scanSheets).set({ photo }).where(oneSheet(itemId, studentId))
  if (old.photo) await removeFiles(db, bucket, [old.photo])
  return { photo }
}
const MAX_SHEET_BYTES = 1024 * 1024

/** ลบผลสแกนของคนนี้ (เช่น เลือกชื่อผิดตอนสแกนแผ่นสำรอง) · คะแนนที่การสแกนลงไว้ถูกเอาออกด้วย แต่คะแนนที่ครูแก้เองคงเดิม */
export async function removeScanSheet(db: Db, bucket: R2Bucket, itemId: string, studentId: string, t: number): Promise<SheetSaved['student']> {
  const [s] = await db
    .select({ applied: scanSheets.applied, photo: scanSheets.photo, score: scores.score, bonus: scores.bonus, absent: scores.absent, note: scores.note })
    .from(scanSheets)
    .leftJoin(scores, and(eq(scores.itemId, scanSheets.itemId), eq(scores.studentId, scanSheets.studentId)))
    .where(oneSheet(itemId, studentId))
  if (!s) throw apiError('sheet_not_found', 'ยังไม่ได้สแกนกระดาษของคนนี้', 404)
  const score = rawScore(s)
  const fromScan = s.applied !== null && !s.absent && sameScore(score, s.applied)
  await db.delete(scanSheets).where(oneSheet(itemId, studentId))
  if (fromScan) await saveScore(db, itemId, studentId, { score: null, absent: false, note: s.note ?? '' }, t)
  if (s.photo) await removeFiles(db, bucket, [s.photo])
  return { score: fromScan ? null : score, absent: s.absent ?? false }
}

/** ลบรูปกระดาษที่ครบกำหนด (รวมรูปของรายการที่ถูกลบไปแล้ว) · คำตอบและคะแนนยังอยู่ */
export async function purgeSheetPhotos(db: Db, bucket: R2Bucket, t: number): Promise<number> {
  const rows = await db.all<{ key: string }>(sql`SELECT key FROM stored_files WHERE key >= 'sheet/' AND key < 'sheet0' AND created_at < ${t - SHEET_PHOTO_DAYS * 86400_000} LIMIT 1000`)
  for (let i = 0; i < rows.length; i += 90) await db.update(scanSheets).set({ photo: null }).where(inArray(scanSheets.photo, rows.slice(i, i + 90).map((r) => r.key)))
  if (rows.length) await removeFiles(db, bucket, rows.map((r) => r.key))
  return rows.length
}

export async function setScanShare(db: Db, itemId: string, share: ShareLevel): Promise<void> {
  const r = await db.update(scanKeys).set({ share }).where(eq(scanKeys.itemId, itemId)).returning({ id: scanKeys.itemId })
  if (!r.length) throw apiError('scan_key_missing', 'รายการนี้ยังไม่มีเฉลย', 404)
}

/** ผลรายข้อของนักเรียนคนเดียว: ต้องเผยแพร่คะแนนแล้ว ครูเปิดให้ดู และคะแนนมาจากกระดาษแผ่นนี้ */
export async function studentPaper(db: Db, itemId: string, studentId: string, classId: string): Promise<StudentPaper> {
  const [r] = await db
    .select({ title: scoreItems.title, key: scanKeys.data, share: scanKeys.share, answers: scanSheets.answers, asks: scanSheets.asks, set: scanSheets.variant, applied: scanSheets.applied, photo: scanSheets.photo })
    .from(scanSheets)
    .innerJoin(scanKeys, eq(scanKeys.itemId, scanSheets.itemId))
    .innerJoin(scoreItems, eq(scoreItems.id, scanSheets.itemId))
    .where(and(oneSheet(itemId, studentId), eq(scoreItems.classId, classId), eq(scoreItems.published, true)))
  if (!r || r.share === 'off' || r.applied === null || todoOf(keyFor(r.key, r.set), r).length) throw apiError('paper_not_found', 'ครูยังไม่ได้เปิดผลรายข้อของการสอบนี้', 404)
  return { title: r.title, photo: r.photo, ...paperOf(r.key, r, r.share) }
}
