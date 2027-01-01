import { and, eq, sql, type SQL } from 'drizzle-orm'
import { thaiDay, todayBangkok } from '../../shared/attendance'
import { addDays } from '../../shared/leave'
import { VIDEO_WATCH_RATIO } from '../../shared/points'
import { MISSED_DAYS, MISSED_STATUSES, type MissedRoster, type MissedStatus } from '../../shared/videos'
import type { Db } from '../db/client'
import { attendanceDays, attendanceRecords, students, videos } from '../db/schema'
import { apiError } from '../http'
import { enqueue, type NewNotification } from '../push/service'

const PASS = Math.round(VIDEO_WATCH_RATIO * 100)
const MISSED = sql.raw(MISSED_STATUSES.map((s) => `'${s}'`).join(', '))

/** ดูครบเกณฑ์แล้ว: ได้ EXP หรือดูถึง 90% (ในคำสั่งที่มี v = videos, s = students) */
export const DONE: SQL = sql`(EXISTS (SELECT 1 FROM video_progress p WHERE p.video_id = v.id AND p.student_id = s.id AND p.percent >= ${sql.raw(String(PASS))})
  OR EXISTS (SELECT 1 FROM point_events e WHERE e.source = 'video' AND e.ref_id = v.id || ':' || s.id))`
/** ไม่ได้มาเรียนในวันของคลิป */
export const WAS_MISSING: SQL = sql`EXISTS (SELECT 1 FROM attendance_days d JOIN attendance_records r ON r.day_id = d.id
  WHERE d.class_id = v.class_id AND d.date = v.taught_on AND r.student_id = s.id AND r.status IN (${MISSED}))`
/** คลิปนี้นักเรียนคนนี้ต้องดู */
const MUST_WATCH: SQL = sql`(v.audience = 'all' OR ${WAS_MISSING})`

/** ใครไม่ได้มาเรียนในวันหนึ่งของห้อง · null = ยังไม่ได้เช็กชื่อวันนั้น */
export async function missedOn(db: Db, classId: string, date: string): Promise<Map<string, MissedStatus> | null> {
  const [day] = await db
    .select({ id: attendanceDays.id })
    .from(attendanceDays)
    .where(and(eq(attendanceDays.classId, classId), eq(attendanceDays.date, date)))
  if (!day) return null
  const rows = await db.select({ id: attendanceRecords.studentId, status: attendanceRecords.status }).from(attendanceRecords).where(eq(attendanceRecords.dayId, day.id))
  // เปิดวันเช็กชื่อไว้แต่ยังไม่ได้เช็กใครเลย = ยังไม่รู้
  if (!rows.length) return null
  return new Map(rows.filter((r): r is { id: string; status: MissedStatus } => (MISSED_STATUSES as readonly string[]).includes(r.status)).map((r) => [r.id, r.status]))
}

export async function missedRoster(db: Db, classId: string, date: string): Promise<MissedRoster> {
  const missed = await missedOn(db, classId, date)
  if (!missed) return { checked: false, students: [] }
  const roster = await db.all<{ id: string; name: string; nickname: string | null }>(sql`
    SELECT s.id, trim(s.first_name || ' ' || s.last_name) AS name, a.nickname FROM students s LEFT JOIN student_avatars a ON a.student_id = s.id
    WHERE s.class_id = ${classId} AND s.active = 1 ORDER BY s.sort_order, s.zipgrade_id`)
  return {
    checked: true,
    students: roster.flatMap((s, i) => (missed.has(s.id) ? [{ id: s.id, no: i + 1, name: s.name, nickname: s.nickname ?? '', status: missed.get(s.id)! }] : [])),
  }
}

type Clip = { id: string; title: string; taughtOn: string | null; dueOn: string | null }
const until = (v: Clip) => (v.dueOn ? ` · ดูภายใน ${thaiDay(v.dueOn)}` : '')
const missedNotice = (v: Clip, studentId: string): NewNotification => ({
  studentId,
  title: `🎬 คลิปวันที่ไม่ได้มาเรียน (${thaiDay(v.taughtOn!)})`,
  body: `${v.title}${until(v)}`,
  url: `/me/videos/${v.id}`,
  dedupeKey: `absv:${v.id}:${v.taughtOn}:${studentId}`,
})

/** คลิปเผยแพร่แล้ว → แจ้งนักเรียน (กันแจ้งซ้ำต่อคลิป)
 *  คนที่ไม่ได้มาเรียนวันนั้นได้ข้อความเฉพาะ · คนอื่นได้ "คลิปใหม่" ถ้าเป็นคลิปที่ทั้งห้องต้องดู
 *  only = 'missed': แจ้งเฉพาะคนที่ไม่ได้มา (ครูเพิ่มวันที่เรียนทีหลัง) */
export async function announceVideo(db: Db, id: string, t: number, only?: 'missed'): Promise<void> {
  const [v] = await db.select().from(videos).where(eq(videos.id, id))
  if (!v) return
  const missed = (v.taughtOn && (await missedOn(db, v.classId, v.taughtOn))) || new Map<string, MissedStatus>()
  const roster = await db
    .select({ id: students.id })
    .from(students)
    .where(and(eq(students.classId, v.classId), eq(students.active, true)))
  const rows = roster.flatMap((s): NewNotification[] => {
    if (missed.has(s.id)) return [missedNotice(v, s.id)]
    if (only === 'missed' || v.audience === 'absent') return []
    return [{ studentId: s.id, title: '🎬 คลิปใหม่', body: `${v.title}${until(v)}`, url: `/me/videos/${v.id}`, dedupeKey: `pub:v:${v.id}:${s.id}` }]
  })
  await enqueue(db, rows, t)
}

/** ครูกดเตือนคนที่ยังไม่ดู → คืนจำนวนคนที่แจ้งใหม่ (วันเดียวกันไม่เตือนซ้ำ) */
export async function remindWaiting(db: Db, id: string, t: number): Promise<number> {
  const [v] = await db.select().from(videos).where(eq(videos.id, id))
  if (!v) throw apiError('video_not_found', 'ไม่พบคลิปนี้', 404)
  if (!v.published) throw apiError('not_published', 'คลิปยังไม่เผยแพร่ นักเรียนยังเปิดดูไม่ได้', 400)
  const key = `remv:${id}:${todayBangkok(t)}:`
  const rows = await db.all<{ id: string }>(sql`
    SELECT s.id FROM videos v CROSS JOIN students s ON s.class_id = v.class_id AND s.active = 1
    WHERE v.id = ${id} AND ${MUST_WATCH} AND NOT ${DONE} AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.dedupe_key = ${key} || s.id)`)
  await enqueue(db, rows.map((s) => ({ studentId: s.id, title: '🎬 อย่าลืมดูคลิปย้อนหลัง', body: `${v.title}${until(v)}`, url: `/me/videos/${id}`, dedupeKey: key + s.id })), t)
  return rows.length
}

/** รอบต้นชั่วโมง: แจ้งคนที่ขาดเรียน (กรณีครูเช็กชื่อหลังลงคลิป) · 17:00–18:59 เตือนคนที่ยังไม่ดู ก่อนถึงกำหนด 1 วัน และในวันสุดท้าย */
export async function remindVideos(db: Db, t: number): Promise<number> {
  const today = todayBangkok(t)
  const late = await db.all<Clip & { studentId: string }>(sql`
    SELECT v.id, v.title, v.taught_on AS taughtOn, v.due_on AS dueOn, s.id AS studentId
    FROM videos v CROSS JOIN attendance_days d ON d.class_id = v.class_id AND d.date = v.taught_on
      CROSS JOIN attendance_records r ON r.day_id = d.id AND r.status IN (${MISSED})
      CROSS JOIN students s ON s.id = r.student_id AND s.active = 1 AND s.class_id = v.class_id
    WHERE v.published = 1 AND v.taught_on >= ${addDays(today, -MISSED_DAYS)}
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.dedupe_key = 'absv:' || v.id || ':' || v.taught_on || ':' || s.id) AND NOT ${DONE}`)
  const rows = late.map((r) => missedNotice(r, r.studentId))
  const hour = new Date(t + 7 * 3600_000).getUTCHours()
  if (hour === 17 || hour === 18) {
    const due = await db.all<Clip & { studentId: string }>(sql`
      SELECT v.id, v.title, v.taught_on AS taughtOn, v.due_on AS dueOn, s.id AS studentId
      FROM videos v CROSS JOIN students s ON s.class_id = v.class_id AND s.active = 1
      WHERE v.published = 1 AND v.due_on IN (${today}, ${addDays(today, 1)}) AND ${MUST_WATCH} AND NOT ${DONE}
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.dedupe_key = 'duev:' || v.id || ':' || v.due_on || ':' || ${today} || ':' || s.id)`)
    for (const r of due)
      rows.push({
        studentId: r.studentId,
        title: r.dueOn === today ? '⏰ วันนี้วันสุดท้าย: ดูคลิปย้อนหลัง' : '⏰ ดูคลิปย้อนหลังภายในพรุ่งนี้',
        body: r.title,
        url: `/me/videos/${r.id}`,
        dedupeKey: `duev:${r.id}:${r.dueOn}:${today}:${r.studentId}`,
      })
  }
  if (rows.length) await enqueue(db, rows, t)
  return rows.length
}

/** คลิปที่นักเรียนคนนี้ต้องดูแต่ยังไม่ดูครบ: วันที่ไม่ได้มาเรียน (ภายใน 14 วัน) หรือยังไม่เลยกำหนด */
export async function clipsToWatch(db: Db, studentId: string, classId: string, t: number): Promise<{ id: string; title: string; missed: boolean; taughtOn: string | null; dueOn: string | null }[]> {
  const today = todayBangkok(t)
  const rows = await db.all<{ id: string; title: string; missed: number; taughtOn: string | null; dueOn: string | null; audience: string }>(sql`
    SELECT v.id, v.title, v.taught_on AS taughtOn, v.due_on AS dueOn, v.audience, ${WAS_MISSING} AS missed
    FROM videos v CROSS JOIN students s ON s.id = ${studentId}
    WHERE v.class_id = ${classId} AND v.published = 1 AND (v.taught_on >= ${addDays(today, -MISSED_DAYS)} OR v.due_on >= ${today}) AND NOT ${DONE}`)
  return rows
    .map(({ audience, ...r }) => ({ ...r, missed: !!r.missed, must: audience === 'all' || !!r.missed }))
    .filter((r) => (r.missed && (!r.taughtOn || r.taughtOn >= addDays(today, -MISSED_DAYS))) || (r.must && r.dueOn !== null && r.dueOn >= today))
    .map(({ must: _, ...r }) => r)
    .sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'))
}
