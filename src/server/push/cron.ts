import { drainTeacher, generateTeacherNotifications } from '../teacherNotify/service'
import { releaseDue } from '../timetable/release'
import { sql } from 'drizzle-orm'
import { getDb } from '../db/client'
import type { Env } from '../env'
import { termWindow } from '../terms/service'
import { drain, type PushSender } from './service'
import { enqueueEventReminders } from '../calendar/service'
import { purgeChat } from '../chat/service'
import { purgeSheetPhotos } from '../scores/scan'
import { remindVideos } from '../videos/notify'
import { purgeProctorPhotos, remindMakeupDeadlines, sweepMakeups } from '../makeupExam/service'

const DAY = 86400_000

/** เตือนงานที่จะครบกำหนดใน 24 ชั่วโมง ให้คนที่ยังไม่ส่ง (ครั้งเดียวต่องานต่อคน)
 *  CROSS JOIN = บังคับให้เริ่มจากงานที่ใกล้ครบกำหนด (ไม่งั้น SQLite ไล่นักเรียนทุกคนทุกรอบ) */
export async function enqueueDueReminders(env: Pick<Env, 'DB'>, t: number): Promise<number> {
  const db = getDb(env)
  const { start } = await termWindow(db)
  const res = await db.run(sql`
    INSERT INTO notifications (id, student_id, title, body, url, dedupe_key, created_at)
    SELECT lower(hex(randomblob(13))), st.id, '⏰ งานใกล้ครบกำหนด', a.title || ' · ครบกำหนดภายใน 24 ชั่วโมง', '/me/assignments/' || a.id, 'due:' || a.id || ':' || st.id, ${t}
    FROM assignments a CROSS JOIN students st ON st.class_id = a.class_id AND st.active = 1
    WHERE a.published = 1 AND a.created_at >= ${start} AND a.due_at > ${t} AND a.due_at <= ${t + DAY}
      AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = st.id AND s.status != 'returned')
      AND NOT EXISTS (SELECT 1 FROM assignment_closed x WHERE x.assignment_id = a.id AND x.student_id = st.id)
    ON CONFLICT DO NOTHING`)
  return res.meta.changes ?? 0
}

/** งานตามเวลา (ทุก 5 นาที): เตือนงานใกล้ครบกำหนด แล้วส่ง push ที่ค้าง */
export async function runCron(env: Pick<Env, 'DB' | 'BUCKET'>, t: number, send?: PushSender) {
  const released = await releaseDue(getDb(env), t, true)
  const reminders = await enqueueDueReminders(env, t)
  const events = await enqueueEventReminders(getDb(env), t)
  // สอบย้อนหลัง: หมดเวลาส่งให้ · หมดสิทธิ์ได้ 0 · เตือนก่อนหมดสิทธิ์
  const makeups = await sweepMakeups(getDb(env), t)
  // เรื่องที่นับเป็นวัน ไม่ต้องเช็กทุก 5 นาที → รอบแรกของชั่วโมงพอ (ประหยัดโควตาอ่านของ D1)
  const hourly = new Date(t).getUTCMinutes() < 5
  const makeupReminders = hourly ? await remindMakeupDeadlines(getDb(env), t) : 0
  // คลิป: แจ้งคนที่ขาดเรียน (เช็กชื่อทีหลัง) · เตือนคนที่ยังไม่ดูก่อนถึงกำหนด
  const clips = hourly ? await remindVideos(getDb(env), t) : 0
  // ภาพคุมสอบ: ลบเองหลังสอบ 7 วัน
  const proctorPurged = hourly ? await purgeProctorPhotos(getDb(env), env.BUCKET, t) : 0
  // รูปกระดาษคำตอบ: ลบเองหลังสแกน 30 วัน (วันละครั้ง ตีสาม)
  const sheetsPurged = hourly && new Date(t).getUTCHours() === 20 ? await purgeSheetPhotos(getDb(env), env.BUCKET, t) : 0
  // แชทห้อง: ลบข้อความเก่ากว่า 30 วัน
  const chatPurged = hourly ? await purgeChat(getDb(env), t) : 0
  const teacher = await generateTeacherNotifications(getDb(env), t)
  const teacherPushed = await drainTeacher(getDb(env), t, send)
  return { released, reminders, events, makeups, makeupReminders, clips, proctorPurged, sheetsPurged, chatPurged, teacher, teacherPushed, ...(await drain(getDb(env), t, send)) }
}
