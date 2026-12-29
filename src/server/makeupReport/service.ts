import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { ATTENDANCE_STATUSES, todayBangkok, type AttendanceStatus } from '../../shared/attendance'
import { evidenceKinds, type AttendanceCount, type Evidence, type EvidenceKind, type MakeupReportItem } from '../../shared/makeupReport'
import { joinLinks, type MakeupItem } from '../../shared/workload'
import type { Db } from '../db/client'
import { makeupClasses, makeupEvidence, schoolClosures, storedFiles } from '../db/schema'
import { apiError } from '../http'
import { removeFiles } from '../storage/service'
import { currentTerm } from '../terms/service'
import { closuresBetween, makeupItems, missedDays } from '../workload/service'

export async function evidenceOf(db: Db, ids: string[]): Promise<Map<string, Evidence>> {
  const out = new Map<string, Evidence>()
  for (let i = 0; i < ids.length; i += 90)
    for (const r of await db.select().from(makeupEvidence).where(inArray(makeupEvidence.makeupId, ids.slice(i, i + 90)))) out.set(r.makeupId, { ...out.get(r.makeupId), [r.kind]: r.key })
  return out
}

/** ยอดเช็กชื่อของห้องในวันที่สอนชด (นักเรียนที่ยังเรียนอยู่ — เหมือนหน้าเช็กชื่อ) */
async function attendanceOf(db: Db, items: { classId: string; date: string }[]): Promise<Map<string, AttendanceCount>> {
  const out = new Map<string, AttendanceCount>()
  const pairs = [...new Map(items.map((x) => [`${x.classId}|${x.date}`, x])).values()]
  for (let i = 0; i < pairs.length; i += 40) {
    const rows = await db.all<{ classId: string; date: string; status: AttendanceStatus; n: number }>(sql`
      SELECT d.class_id AS classId, d.date, r.status, count(*) AS n
      FROM attendance_days d JOIN attendance_records r ON r.day_id = d.id JOIN students s ON s.id = r.student_id AND s.class_id = d.class_id AND s.active = 1
      WHERE (d.class_id, d.date) IN (VALUES ${sql.join(pairs.slice(i, i + 40).map((p) => sql`(${p.classId}, ${p.date})`), sql`, `)})
      GROUP BY d.id, r.status`)
    for (const r of rows) {
      const k = `${r.classId}|${r.date}`
      const c = out.get(k) ?? (Object.fromEntries(ATTENDANCE_STATUSES.map((s) => [s, 0])) as AttendanceCount)
      c[r.status] = r.n
      out.set(k, c)
    }
  }
  return out
}

async function build(db: Db, items: MakeupItem[]): Promise<MakeupReportItem[]> {
  if (!items.length) return []
  const ids = items.map((m) => m.id)
  // การปิดทั้งหมดในช่วงของคาบที่ชด (ต้องเห็นการปิดโรงเรียนที่ทับกับการลาเฉพาะห้องด้วย)
  const linked: { from: string; to: string }[] = []
  for (let i = 0; i < ids.length; i += 90)
    linked.push(
      ...(await db
        .selectDistinct({ from: schoolClosures.fromDate, to: schoolClosures.toDate })
        .from(makeupClasses)
        .innerJoin(schoolClosures, eq(schoolClosures.id, makeupClasses.closureId))
        .where(inArray(makeupClasses.id, ids.slice(i, i + 90)))),
    )
  const span = linked.length ? { from: linked.map((x) => x.from).sort()[0], to: linked.map((x) => x.to).sort().at(-1)! } : null
  const [{ dayOf }, evidence, attendance] = await Promise.all([missedDays(db, span ? await closuresBetween(db, span.from, span.to) : []), evidenceOf(db, ids), attendanceOf(db, items)])
  return items.map((m) => {
    const d = dayOf.get(m.id)
    return {
      ...m,
      missed: d ? { date: d.date, closed: d.closed, madeUp: d.madeUp, reason: d.reason, note: d.note } : null,
      evidence: evidence.get(m.id) ?? {},
      attendance: attendance.get(`${m.classId}|${m.date}`) ?? null,
    }
  })
}

/** สรุปสอนชดเชยของช่วงวันที่สอนชด (รวมห้องที่เก็บถาวรแล้ว) */
export const makeupReport = async (db: Db, from: string, to: string) => build(db, await makeupItems(db, and(gte(makeupClasses.date, from), lte(makeupClasses.date, to))))
export const termMakeupReport = async (db: Db) => makeupReport(db, todayBangkok((await currentTerm(db)).startedAt), '9999-12-31')
export async function makeupReportOne(db: Db, id: string): Promise<MakeupReportItem> {
  const [m] = await build(db, await makeupItems(db, eq(makeupClasses.id, id)))
  if (!m) throw apiError('makeup_not_found', 'ไม่พบคาบชดเชยนี้', 404)
  return m
}

async function modeOf(db: Db, id: string) {
  const [m] = await db.select({ mode: makeupClasses.mode }).from(makeupClasses).where(eq(makeupClasses.id, id))
  if (!m) throw apiError('makeup_not_found', 'ไม่พบคาบชดเชยนี้', 404)
  return m.mode
}

/** แนบ/เปลี่ยนรูปหลักฐาน (รูปเดิมของช่องนั้นถูกลบ) */
export async function putEvidence(db: Db, bucket: R2Bucket, id: string, kind: EvidenceKind, key: string, t: number): Promise<void> {
  if (!evidenceKinds(await modeOf(db, id)).includes(kind)) throw apiError('invalid_request', 'คาบนี้ไม่ใช้หลักฐานชนิดนี้', 400)
  const [file] = await db.select({ key: storedFiles.key }).from(storedFiles).where(eq(storedFiles.key, key))
  if (!file) throw apiError('file_not_found', 'ไม่พบรูปที่อัปโหลด', 404)
  const at = and(eq(makeupEvidence.makeupId, id), eq(makeupEvidence.kind, kind))
  const [old] = await db.select({ key: makeupEvidence.key }).from(makeupEvidence).where(at)
  await db.insert(makeupEvidence).values({ makeupId: id, kind, key, createdAt: t }).onConflictDoUpdate({ target: [makeupEvidence.makeupId, makeupEvidence.kind], set: { key, createdAt: t } })
  if (old && old.key !== key) await removeFiles(db, bucket, [old.key])
}
export async function removeEvidence(db: Db, bucket: R2Bucket, id: string, kind: EvidenceKind): Promise<void> {
  const [old] = await db
    .delete(makeupEvidence)
    .where(and(eq(makeupEvidence.makeupId, id), eq(makeupEvidence.kind, kind)))
    .returning({ key: makeupEvidence.key })
  if (old) await removeFiles(db, bucket, [old.key])
}
export async function setMeetUrls(db: Db, id: string, meetUrls: string[]): Promise<void> {
  if ((await modeOf(db, id)) !== 'online') throw apiError('invalid_request', 'คาบนี้สอนที่โรงเรียน ไม่ใช้ลิงก์ Meet', 400)
  await db.update(makeupClasses).set({ meetUrl: joinLinks(meetUrls) }).where(eq(makeupClasses.id, id))
}
export async function setVideoUrls(db: Db, id: string, videoUrls: string[]): Promise<void> {
  if ((await modeOf(db, id)) !== 'onsite') throw apiError('invalid_request', 'คาบออนไลน์ใช้ลิงก์ Meet ไม่ใช้คลิป YouTube', 400)
  await db.update(makeupClasses).set({ videoUrl: joinLinks(videoUrls) }).where(eq(makeupClasses.id, id))
}
