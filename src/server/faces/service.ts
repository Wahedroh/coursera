import { and, asc, eq, sql } from 'drizzle-orm'
import { todayBangkok } from '../../shared/attendance'
import { isFaceKeyOf, type ClassFaces, type MyFace } from '../../shared/faces'
import { newId, type Db } from '../db/client'
import { classes, studentAvatars, studentFaces, students } from '../db/schema'
import { apiError } from '../http'
import { removeFiles } from '../storage/service'

const EMPTY: MyFace = { approvedKey: null, pendingKey: null, rejectedAt: null }

export async function myFace(db: Db, studentId: string): Promise<MyFace> {
  const [r] = await db.select().from(studentFaces).where(eq(studentFaces.studentId, studentId))
  return r ? { approvedKey: r.approvedKey, pendingKey: r.pendingKey, rejectedAt: r.rejectedAt } : EMPTY
}

/** นักเรียนส่งรูปหน้า (key ที่อัปโหลดด้วย kind=face) → รอครูอนุมัติ · รูปที่รออยู่ก่อนถูกแทนและลบไฟล์ */
export async function submitFace(db: Db, bucket: R2Bucket, s: { studentId: string; classId: string }, key: string, t: number): Promise<void> {
  if (!isFaceKeyOf(s.studentId, key)) throw apiError('invalid_image', 'รูปไม่ถูกต้อง กรุณาอัปโหลดใหม่', 400)
  const old = await myFace(db, s.studentId)
  const set = { pendingKey: key, pendingAt: t, rejectedAt: null, updatedAt: t }
  await db.insert(studentFaces).values({ studentId: s.studentId, ...set }).onConflictDoUpdate({ target: studentFaces.studentId, set })
  if (old.pendingKey && old.pendingKey !== key) await removeFiles(db, bucket, [old.pendingKey])
  await notifyFace(db, s.classId, t)
}

/** แจ้งครู: รวมเป็นรายการเดียวต่อห้องต่อวัน */
async function notifyFace(db: Db, classId: string, t: number): Promise<void> {
  const [c] = await db.select({ name: classes.name }).from(classes).where(eq(classes.id, classId))
  const name = c?.name ?? ''
  await db.run(sql`
    INSERT INTO teacher_notifications (id, kind, title, body, url, dedupe_key, count, created_at)
    VALUES (${newId()}, 'face', ${`📷 รูปหน้ารออนุมัติ 1 คน · ${name}`.slice(0, 120)}, 'แตะเพื่อดูและอนุมัติ', ${`/teacher/classes/${classId}/faces`}, ${`face:${classId}:${todayBangkok(t)}`}, 1, ${t})
    ON CONFLICT (dedupe_key) DO UPDATE SET count = count + 1, title = substr('📷 รูปหน้ารออนุมัติ ' || (count + 1) || ' คน · ' || ${name}, 1, 120), read_at = NULL`)
}

/** นักเรียนลบรูปตัวเอง (ทั้งที่ใช้อยู่และที่รอ) */
export async function deleteMyFace(db: Db, bucket: R2Bucket, studentId: string): Promise<void> {
  const f = await myFace(db, studentId)
  await db.delete(studentFaces).where(eq(studentFaces.studentId, studentId))
  await removeFiles(db, bucket, [f.approvedKey, f.pendingKey].filter((k): k is string => !!k))
}

export async function classFaces(db: Db, classId: string): Promise<ClassFaces> {
  const [c] = await db.select({ name: classes.name }).from(classes).where(eq(classes.id, classId))
  if (!c) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  const rows = await db
    .select({ id: students.id, zipgradeId: students.zipgradeId, firstName: students.firstName, lastName: students.lastName, nickname: studentAvatars.nickname, approvedKey: studentFaces.approvedKey, pendingKey: studentFaces.pendingKey, pendingAt: studentFaces.pendingAt })
    .from(students)
    .leftJoin(studentFaces, eq(studentFaces.studentId, students.id))
    .leftJoin(studentAvatars, eq(studentAvatars.studentId, students.id))
    .where(and(eq(students.classId, classId), eq(students.active, true)))
    .orderBy(asc(students.sortOrder), asc(students.zipgradeId))
  return {
    className: c.name,
    students: rows.map((r, i) => ({ id: r.id, no: i + 1, zipgradeId: r.zipgradeId, name: `${r.firstName} ${r.lastName}`.trim(), nickname: (r.nickname ?? '').trim(), approvedKey: r.approvedKey ?? null, pendingKey: r.pendingKey ?? null, pendingAt: r.pendingAt ?? null })),
  }
}

async function faceRow(db: Db, studentId: string) {
  const [r] = await db.select().from(studentFaces).where(eq(studentFaces.studentId, studentId))
  return r
}

export async function approveFace(db: Db, bucket: R2Bucket, studentId: string, t: number): Promise<void> {
  const r = await faceRow(db, studentId)
  if (!r?.pendingKey) throw apiError('no_pending_face', 'ไม่มีรูปที่รออนุมัติ', 409)
  const res = await db
    .update(studentFaces)
    .set({ approvedKey: r.pendingKey, approvedAt: t, pendingKey: null, pendingAt: null, rejectedAt: null, updatedAt: t })
    .where(and(eq(studentFaces.studentId, studentId), eq(studentFaces.pendingKey, r.pendingKey)))
    .returning({ id: studentFaces.studentId })
  if (!res.length) throw apiError('no_pending_face', 'รูปเปลี่ยนไปแล้ว กรุณาโหลดใหม่', 409)
  if (r.approvedKey && r.approvedKey !== r.pendingKey) await removeFiles(db, bucket, [r.approvedKey])
}

export async function rejectFace(db: Db, bucket: R2Bucket, studentId: string, t: number): Promise<void> {
  const r = await faceRow(db, studentId)
  if (!r?.pendingKey) throw apiError('no_pending_face', 'ไม่มีรูปที่รออนุมัติ', 409)
  await db.update(studentFaces).set({ pendingKey: null, pendingAt: null, rejectedAt: t, updatedAt: t }).where(eq(studentFaces.studentId, studentId))
  await removeFiles(db, bucket, [r.pendingKey])
}

/** ครูลบรูปที่ใช้อยู่ (รูปที่รออนุมัติยังอยู่) */
export async function removeApprovedFace(db: Db, bucket: R2Bucket, studentId: string, t: number): Promise<void> {
  const r = await faceRow(db, studentId)
  if (!r?.approvedKey) return
  await db.update(studentFaces).set({ approvedKey: null, approvedAt: null, updatedAt: t }).where(eq(studentFaces.studentId, studentId))
  await removeFiles(db, bucket, [r.approvedKey])
}
