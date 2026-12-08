import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { openDay } from '../src/server/attendance/service'
import { drainTeacher, generateTeacherNotifications, notifyResubmitted, takeTeacherUnshown } from '../src/server/teacherNotify/service'
import { inQuietHours, DEFAULT_TEACHER_NOTIFY } from '../src/shared/teacherNotify'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedAssignment, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
/** พุธที่ผ่านมาล่าสุด (กล่องแจ้งเตือนแสดงแค่ 14 วัน — วันที่ตายตัวจะหมดอายุเอง) · WED2 = พุธถัดไป */
const ymd = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10)
const todayMs = Date.now()
const WED = ymd(todayMs - (((new Date(todayMs + 7 * 3600_000).getUTCDay() - 3 + 7) % 7) + 7) * 86400_000)
const WED2 = ymd(Date.parse(`${WED}T12:00:00+07:00`) + 7 * 86400_000)
const at = (hhmm: string) => Date.parse(`${WED}T${hhmm}:00+07:00`) // พุธ
const titles = async (cookie: string) => (await json(await getJson('/api/teacher/notifications', cookie))).items.map((n: { title: string }) => n.title)

async function setup() {
  const cookie = await loginTeacher()
  const { classId, schoolId } = await seedClass(db(), { name: 'ห้องทดสอบ ชั้น 5' })
  // เทสต์ชุดนี้ไม่เกี่ยวกับนำทางไปสอน
  await putJson(`/api/teacher/schools/${schoolId}/nav-lead`, { navLeadMinutes: null }, cookie)
  const s = await seedStudent(db(), classId)
  const { id: slotId } = await json(await postJson('/api/teacher/timetable', { classId, weekday: 3, start: '08:30', end: '09:20' }, { cookie }))
  return { cookie, classId, s, slotId }
}

it('ก่อนเข้าคาบ 10 นาที · เริ่มคาบเตือนยืนยันการสอน (ลิงก์เซลฟี) · ลืมเช็กชื่อหลังจบคาบ — ครั้งเดียวต่อเรื่อง', async () => {
  const { cookie, classId } = await setup()
  await generateTeacherNotifications(db(), at('08:10'))
  expect(await titles(cookie)).toEqual([])
  await generateTeacherNotifications(db(), at('08:22'))
  await generateTeacherNotifications(db(), at('08:25'))
  expect(await titles(cookie)).toEqual(['⏰ อีก 8 นาทีเข้าคาบ'])
  await generateTeacherNotifications(db(), at('08:35'))
  const inbox = await json(await getJson('/api/teacher/notifications', cookie))
  expect(inbox.items[0]).toMatchObject({ title: '📸 ยืนยันการสอน (เซลฟี + พิกัด)', url: 'https://change-classroom1.base44.app/' })
  await generateTeacherNotifications(db(), at('09:40'))
  expect((await titles(cookie))[0]).toBe('📋 ยังไม่เช็กชื่อ')
  expect(inbox.unread).toBe(2)

  // เช็กชื่อแล้ว → วันถัดไป(สัปดาห์หน้า)ไม่เตือนลืม
  await openDay(db(), classId, WED2)
  await generateTeacherNotifications(db(), Date.parse(`${WED2}T09:40:00+07:00`))
  expect((await titles(cookie)).filter((x: string) => x === '📋 ยังไม่เช็กชื่อ')).toHaveLength(1)

  // อ่านแล้ว
  await postJson('/api/teacher/notifications/read', {}, { cookie })
  expect((await json(await getJson('/api/teacher/notifications', cookie))).unread).toBe(0)
})

it('กด “ยืนยันแล้ว” ก่อน → ไม่เตือนเซลฟี · ปิดเรื่องไหนไม่เตือนเรื่องนั้น · เปลี่ยนลิงก์ได้', async () => {
  const { cookie, slotId } = await setup()
  await putJson('/api/teacher/selfie-done', { slotId, date: WED, done: true }, cookie)
  await generateTeacherNotifications(db(), at('08:35'))
  expect(await titles(cookie)).toEqual([])
  const s = await json(await getJson('/api/teacher/notify-settings', cookie))
  expect(s.selfie.url).toBe('https://change-classroom1.base44.app/')
  expect((await putJson('/api/teacher/notify-settings', { ...s, selfie: { on: true, url: 'http://ไม่ปลอดภัย' } }, cookie)).status).toBe(400)
  await putJson('/api/teacher/notify-settings', { ...s, beforeClass: { on: false, minutes: 10 }, selfie: { on: true, url: 'https://example.org/checkin' } }, cookie)
  await generateTeacherNotifications(db(), at('08:22'))
  expect(await titles(cookie)).toEqual([])
  await putJson('/api/teacher/selfie-done', { slotId, date: WED, done: false }, cookie)
  await generateTeacherNotifications(db(), at('08:40'))
  expect((await json(await getJson('/api/teacher/notifications', cookie))).items[0].url).toBe('https://example.org/checkin')
})

it('สรุปงานรอตรวจวันละครั้ง · ครบกำหนดแล้วยังค้าง · ส่งแก้แล้ว N คน (รวมเป็นรายการเดียว)', async () => {
  const { cookie, classId, s } = await setup()
  const s2 = await seedStudent(db(), classId)
  const due = Date.now() + 3600_000
  const asg = await seedAssignment(classId, { title: 'ใบงานแรง', dueAt: due })
  await putJson(`/api/student/assignments/${asg}/submission`, { text: 'ส่ง', imageKeys: [], clientRequestId: 'x1' }, await studentCookie(s.id))
  const t17 = Date.parse(`${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}T17:05:00+07:00`)
  await generateTeacherNotifications(db(), t17)
  await generateTeacherNotifications(db(), t17 + 600_000)
  expect((await titles(cookie)).filter((x: string) => x.startsWith('✅'))).toEqual(['✅ งานรอตรวจ 1 ชิ้น'])

  await generateTeacherNotifications(db(), due + 60_000)
  expect(await titles(cookie)).toContain('📮 ครบกำหนด “ใบงานแรง” · ค้าง 1 คน')

  await notifyResubmitted(db(), { id: asg, title: 'ใบงานแรง', classId }, Date.now())
  await notifyResubmitted(db(), { id: asg, title: 'ใบงานแรง', classId }, Date.now())
  expect(await titles(cookie)).toContain('↩️ ส่งแก้แล้ว 2 คน · ใบงานแรง')
  expect(s2).toBeTruthy()
})

it('ส่งแก้จริงผ่าน API: ครูส่งกลับ → นักเรียนส่งใหม่ → ครูได้แจ้งเตือน', async () => {
  const { cookie, classId, s } = await setup()
  const asg = await seedAssignment(classId, { title: 'ใบงานส่งแก้', dueAt: Date.now() + 86400_000 })
  const sc = await studentCookie(s.id)
  await putJson(`/api/student/assignments/${asg}/submission`, { text: 'รอบ 1', imageKeys: [], clientRequestId: 'r1' }, sc)
  const [{ id }] = (await env.DB.prepare('SELECT id FROM submissions WHERE assignment_id = ?').bind(asg).all<{ id: string }>()).results
  await postJson(`/api/teacher/submissions/${id}/return`, { comment: 'แก้ข้อ 2' }, { cookie })
  expect(await titles(cookie)).toEqual([])
  await putJson(`/api/student/assignments/${asg}/submission`, { text: 'รอบ 2', imageKeys: [], clientRequestId: 'r2' }, sc)
  expect(await titles(cookie)).toEqual(['↩️ ส่งแก้แล้ว 1 คน · ใบงานส่งแก้'])
})

it('ช่วงห้ามรบกวน: ไม่ส่ง push แต่เก็บไว้ส่งทีหลัง · เครื่องที่หมดอายุถูกลบ', async () => {
  expect(inQuietHours(DEFAULT_TEACHER_NOTIFY.quiet, 22 * 60)).toBe(true)
  expect(inQuietHours(DEFAULT_TEACHER_NOTIFY.quiet, 6 * 60)).toBe(true)
  expect(inQuietHours(DEFAULT_TEACHER_NOTIFY.quiet, 7 * 60)).toBe(false)
  const { cookie } = await setup()
  expect((await postJson('/api/teacher/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' }, { cookie })).status).toBe(200)
  await postJson('/api/teacher/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/old' }, { cookie })
  await generateTeacherNotifications(db(), at('08:22'))
  const sent: string[] = []
  const sender = async (endpoint: string) => (sent.push(endpoint), endpoint.endsWith('old') ? 410 : 201)
  expect(await drainTeacher(db(), Date.parse(`${WED}T22:00:00+07:00`), sender)).toBe(0)
  expect(sent).toEqual([])
  expect(await drainTeacher(db(), at('08:23'), sender)).toBe(2)
  expect(sent).toHaveLength(2)
  expect(await drainTeacher(db(), at('08:24'), sender)).toBe(0)
  // ใช้เวลาเดียวกับเทสต์ (route ใช้นาฬิกาจริง — วันที่ในเทสต์เป็นค่าคงที่)
  const take = await takeTeacherUnshown(db(), at('08:25'))
  expect(take[0]).toMatchObject({ title: expect.stringMatching(/^⏰ อีก/) })
  const left = (await env.DB.prepare('SELECT endpoint FROM teacher_push_subscriptions').all<{ endpoint: string }>()).results
  expect(left.map((r) => r.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/abc'])
  expect((await getJson('/api/teacher/notifications', await studentCookie((await seedStudent(db(), (await seedClass(db())).classId)).id))).status).toBe(401)
})

it('นำทางไปสอน: ก่อนถึงโรงเรียนแต่ละแห่งล่วงหน้าตามที่ตั้ง (ค่าเริ่มต้น 1 ชม.) · แตะแล้วเปิด Google Maps · ปิดรายโรงเรียนได้ · ส่งได้แม้ช่วงห้ามรบกวน', async () => {
  const cookie = await loginTeacher()
  const a = await seedClass(db(), { schoolName: 'ดรุณทดสอบ', name: 'ดรุณ ชั้น 5' })
  const b = await seedClass(db(), { schoolName: 'ประทีปทดสอบ', name: 'ประทีป ชั้น 2' })
  await putJson(`/api/teacher/places/${a.schoolId}`, { mapUrl: '6.8696, 101.2501' }, cookie)
  await postJson('/api/teacher/timetable', { classId: a.classId, weekday: 3, start: '08:30', end: '10:10' }, { cookie })
  await postJson('/api/teacher/timetable', { classId: b.classId, weekday: 3, start: '13:00', end: '14:40' }, { cookie })
  expect((await putJson(`/api/teacher/schools/${b.schoolId}/nav-lead`, { navLeadMinutes: 30 }, cookie)).status).toBe(200)
  const nav = async () => (await json(await getJson('/api/teacher/notifications', cookie))).items.filter((n: { title: string }) => n.title.startsWith('🚗'))

  await generateTeacherNotifications(db(), at('07:25'))
  expect(await nav()).toEqual([])
  await generateTeacherNotifications(db(), at('07:31'))
  await generateTeacherNotifications(db(), at('07:36'))
  const [first] = await nav()
  expect(first).toMatchObject({ title: '🚗 ออกเดินทางไป ดรุณทดสอบ', url: 'https://www.google.com/maps/dir/?api=1&destination=6.8696,101.2501&travelmode=driving' })
  expect(first.body).toMatch(/^เริ่มสอน 08:30 น\. \(อีก 59 นาที\) · 2 คาบ/)
  expect(await nav()).toHaveLength(1)
  // ประทีป 30 นาที · ไม่มีพิกัด → ค้นหาด้วยชื่อ
  await generateTeacherNotifications(db(), at('12:20'))
  expect(await nav()).toHaveLength(1)
  await generateTeacherNotifications(db(), at('12:31'))
  expect((await nav())[0].url).toBe(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('ประทีปทดสอบ')}&travelmode=driving`)

  // ปิดรายโรงเรียน · ปิดทั้งเรื่องในตั้งค่า
  await putJson(`/api/teacher/schools/${a.schoolId}/nav-lead`, { navLeadMinutes: null }, cookie)
  await generateTeacherNotifications(db(), Date.parse(`${WED2}T07:40:00+07:00`))
  expect(await nav()).toHaveLength(2)
  const s = await json(await getJson('/api/teacher/notify-settings', cookie))
  expect(s.navigate).toEqual({ on: true })
  await putJson('/api/teacher/notify-settings', { ...s, navigate: { on: false } }, cookie)
  await generateTeacherNotifications(db(), Date.parse(`${WED2}T12:40:00+07:00`))
  expect(await nav()).toHaveLength(2)
})

it('นำทางไปสอนตอนเช้าตรู่ (ช่วงห้ามรบกวน) ยังส่ง push · แจ้งเตือนอื่นเก็บไว้', async () => {
  const cookie = await loginTeacher()
  const { classId, schoolId } = await seedClass(db(), { schoolName: 'ดารุลทดสอบ' })
  await putJson(`/api/teacher/schools/${schoolId}/nav-lead`, { navLeadMinutes: 90 }, cookie)
  await postJson('/api/teacher/timetable', { classId, weekday: 3, start: '07:30', end: '08:20' }, { cookie })
  await postJson('/api/teacher/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/nav' }, { cookie })
  const sent: string[] = []
  const sender = async (e: string) => (sent.push(e), 201)
  await generateTeacherNotifications(db(), at('06:01'))
  expect(await drainTeacher(db(), at('06:02'), sender)).toBe(1)
  expect(sent).toHaveLength(1)
})

it('ศุกร์: เตือนส่งสรุปรายสัปดาห์ก่อน 21:00 (ค่าเริ่มต้น 18:00) · ครั้งเดียวต่อสัปดาห์ · วันอื่นไม่เตือน · ปิดได้', async () => {
  const cookie = await loginTeacher()
  const FRI = ymd(Date.parse(`${WED}T12:00:00+07:00`) + 2 * 86400_000)
  const fri = (hhmm: string) => Date.parse(`${FRI}T${hhmm}:00+07:00`)
  const weekly = async () => (await titles(cookie)).filter((x: string) => x.includes('สรุปรายสัปดาห์'))
  await generateTeacherNotifications(db(), at('19:00')) // พุธ
  await generateTeacherNotifications(db(), fri('17:55'))
  expect(await weekly()).toEqual([])
  await generateTeacherNotifications(db(), fri('18:00'))
  await generateTeacherNotifications(db(), fri('20:30'))
  expect(await weekly()).toEqual(['📝 ส่งสรุปรายสัปดาห์ก่อน 21:00'])
  const inbox = await json(await getJson('/api/teacher/notifications', cookie))
  expect(inbox.items.find((n: { title: string }) => n.title.includes('สรุปรายสัปดาห์')).url).toBe('/teacher/workload')
  // ตั้งเวลาเองได้ · ปิดได้
  const s = await json(await getJson('/api/teacher/notify-settings', cookie))
  expect(s.weeklySummary).toEqual({ on: true, at: '18:00' })
  await putJson('/api/teacher/notify-settings', { ...s, weeklySummary: { on: false, at: '18:00' } }, cookie)
  await generateTeacherNotifications(db(), Date.parse(`${FRI}T18:00:00+07:00`) + 7 * 86400_000)
  expect(await weekly()).toHaveLength(1)
})

it('หมดคาบ: เตือนตรงเวลาจบคาบสุดท้ายของแต่ละโรงเรียน (คาบติดกันที่เดียวกัน = ครั้งเดียว) · บอกที่ต่อไป · ปิดได้', async () => {
  const cookie = await loginTeacher()
  const a = await seedClass(db(), { schoolName: 'ดรุณทดสอบ', name: 'ดรุณ ชั้น 5' })
  const a2 = await seedClass(db(), { schoolId: a.schoolId, name: 'ดรุณ ชั้น 6' })
  const b = await seedClass(db(), { schoolName: 'ประทีปทดสอบ', name: 'ประทีป ชั้น 2' })
  for (const x of [a, b]) await putJson(`/api/teacher/schools/${x.schoolId}/nav-lead`, { navLeadMinutes: null }, cookie)
  await postJson('/api/teacher/timetable', { classId: a.classId, weekday: 3, start: '08:30', end: '09:20' }, { cookie })
  await postJson('/api/teacher/timetable', { classId: a2.classId, weekday: 3, start: '09:20', end: '10:10' }, { cookie })
  await postJson('/api/teacher/timetable', { classId: b.classId, weekday: 3, start: '13:00', end: '14:40' }, { cookie })
  const ends = async () => (await json(await getJson('/api/teacher/notifications', cookie))).items.filter((n: { title: string }) => n.title.startsWith('🔔'))

  await generateTeacherNotifications(db(), at('09:20'))
  await generateTeacherNotifications(db(), at('10:09'))
  expect(await ends()).toEqual([])
  await generateTeacherNotifications(db(), at('10:10'))
  await generateTeacherNotifications(db(), at('10:15'))
  const [first] = await ends()
  expect(first).toMatchObject({ title: '🔔 หมดคาบที่ ดรุณทดสอบ (10:10)' })
  expect(first.body).toBe('สอน 2 คาบ · ต่อไป ประทีปทดสอบ 13:00 น.')
  expect(await ends()).toHaveLength(1)
  // เลยมานานแล้ว (cron พลาด) ไม่เตือนย้อนหลัง
  await generateTeacherNotifications(db(), at('15:10'))
  expect(await ends()).toHaveLength(1)
  await generateTeacherNotifications(db(), at('14:42'))
  expect((await ends())[0]).toMatchObject({ title: '🔔 หมดคาบที่ ประทีปทดสอบ (14:40)', body: 'สอน 2 คาบ · วันนี้สอนครบแล้ว 🎉' })

  const s = await json(await getJson('/api/teacher/notify-settings', cookie))
  expect(s.schoolEnd).toEqual({ on: true })
  await putJson('/api/teacher/notify-settings', { ...s, schoolEnd: { on: false } }, cookie)
  await generateTeacherNotifications(db(), Date.parse(`${WED2}T10:12:00+07:00`))
  expect(await ends()).toHaveLength(2)
})
