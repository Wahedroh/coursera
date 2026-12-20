import { env } from 'cloudflare:test'
import { sql } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, newId } from '../src/server/db/client'
import { shortSchool, sortEntries, type BoardEntry, type CalendarBoard } from '../src/shared/calendarBoard'
import { getJson, json, loginTeacher, postJson, resetDb, seedClass, seedStudent } from './helpers'

beforeEach(resetDb)
// มี.ค. 2030: วันจันทร์ = 4, 11, 18, 25
const M = '2030-03'
const day = (b: CalendarBoard, d: string) => b.days.find((x) => x.date === d)!.entries

async function seed(cookie: string) {
  const db = getDb(env)
  const t = Date.now()
  const A = await seedClass(db, { schoolName: 'โรงเรียนเอ', name: 'ม.4/1' })
  const B = await seedClass(db, { schoolId: A.schoolId, name: 'ม.4/2' })
  const s = await seedStudent(db, A.classId, { firstName: 'ชื่อลับ', lastName: 'นามสกุล' })
  const s2 = await seedStudent(db, B.classId)
  expect((await postJson('/api/teacher/timetable', { classId: A.classId, weekday: 1, start: '08:30', end: '10:10' }, { cookie })).status).toBe(200)
  // สอบชื่อเดียวกันสองห้อง → รวมเป็นรายการเดียว
  for (const c of [A.classId, B.classId]) await db.run(sql`INSERT INTO calendar_events (id, class_id, kind, title, date, period, detail, created_at) VALUES (${newId()}, ${c}, 'exam', 'สอบกลางภาค', '2030-03-05', 'คาบ 1-2', '', ${t})`)
  await db.run(sql`INSERT INTO assignments (id, class_id, title, instructions, attachment_keys, due_at, max_score, submit_mode, published, created_at, updated_at)
    VALUES (${newId()}, ${A.classId}, 'ใบงานเวกเตอร์', '', '[]', ${Date.parse('2030-03-06T16:00:00+07:00')}, 10, 'both', 1, ${t}, ${t})`)
  await db.run(sql`INSERT INTO teacher_todos (id, title, date, created_at) VALUES (${newId()}, 'ปริ้นข้อสอบ', '2030-03-06', ${t})`)
  // ปิดทุกโรงเรียนวันจันทร์ที่ 11 (ต้องชดเชย)
  await db.run(sql`INSERT INTO school_closures (id, school_id, from_date, to_date, reason, note, created_at) VALUES (${newId()}, NULL, '2030-03-11', '2030-03-11', 'holiday', 'วันหยุดพิเศษ', ${t})`)
  const item = newId()
  await db.run(sql`INSERT INTO score_items (id, class_id, title, category, max_score, taken_on, created_at, updated_at) VALUES (${item}, ${A.classId}, 'สอบย่อย 1', 'quiz', 10, '2030-03-01', ${t}, ${t})`)
  const opens = Date.parse('2030-03-07T10:00:00+07:00')
  await db.run(sql`INSERT INTO makeup_exams (id, score_item_id, student_id, status, mode, opens_at, closes_at, created_at, updated_at) VALUES (${newId()}, ${item}, ${s.id}, 'approved', 'paper', ${opens}, ${opens + 3600_000}, ${t}, ${t})`)
  // ใบลา: อนุมัติ 2 วันข้ามเดือน + รออนุมัติ 1 วัน · ไม่อนุมัติ = ไม่นับ
  await db.run(sql`INSERT INTO leave_requests (id, student_id, class_id, kind, from_date, to_date, status, created_at) VALUES (${newId()}, ${s.id}, ${A.classId}, 'sick', '2030-02-28', '2030-03-01', 'approved', ${t})`)
  await db.run(sql`INSERT INTO leave_requests (id, student_id, class_id, kind, from_date, to_date, status, created_at) VALUES (${newId()}, ${s2.id}, ${B.classId}, 'leave', '2030-03-01', '2030-03-01', 'pending', ${t})`)
  await db.run(sql`INSERT INTO leave_requests (id, student_id, class_id, kind, from_date, to_date, status, created_at) VALUES (${newId()}, ${s2.id}, ${B.classId}, 'leave', '2030-03-08', '2030-03-08', 'rejected', ${t})`)
}

describe('ปฏิทินใหญ่ของครู', () => {
  it('ต้องล็อกอินครู · เดือนผิดรูปแบบ = 400', async () => {
    expect((await getJson(`/api/teacher/calendar/board?month=${M}`)).status).toBe(401)
    const cookie = await loginTeacher()
    expect((await getJson('/api/teacher/calendar/board?month=2030-13', cookie)).status).toBe(400)
  })

  it('แต่ละวันมีรายการย่อ: สอน · งดทุกที่ · สอบ (รวมห้อง) · ครบส่ง · ต้องทำ · สอบย้อนหลัง · นักเรียนลา', async () => {
    const cookie = await loginTeacher()
    await seed(cookie)
    const b = (await json(await getJson(`/api/teacher/calendar/board?month=${M}`, cookie))) as CalendarBoard
    expect(b.month).toBe(M)
    expect(b.days).toHaveLength(31)
    expect(b.days[0].date).toBe('2030-03-01')

    const mon = day(b, '2030-03-04')
    expect(mon.map((e) => e.short)).toEqual(['เอ 2คาบ'])
    expect(mon[0]).toMatchObject({ kind: 'teach', time: '08:30' })
    expect(mon[0].full).toContain('08:30–10:10')

    const off = day(b, '2030-03-11')
    expect(off).toHaveLength(1)
    expect(off[0]).toMatchObject({ kind: 'closed', short: 'งดทุกที่ · วันหยุดพิเศษ', owed: true })

    const exam = day(b, '2030-03-05').filter((e) => e.kind === 'exam')
    expect(exam).toHaveLength(1)
    expect(exam[0].short).toBe('สอบกลางภาค · ม.4/1, ม.4/2')

    const wed = day(b, '2030-03-06')
    expect(wed.map((e) => e.kind)).toEqual(['due', 'todo'])
    expect(wed[0].short).toBe('ส่ง ใบงานเวกเตอร์')
    expect(wed[0].full).toContain('16:00')
    expect(wed[1]).toMatchObject({ short: 'ปริ้นข้อสอบ', done: false })

    const mk = day(b, '2030-03-07')
    expect(mk).toHaveLength(1)
    expect(mk[0]).toMatchObject({ kind: 'makeupExam', short: 'สอบย้อนหลัง 1 คน (กระดาษ 1)', time: '10:00' })

    const lv = day(b, '2030-03-01').find((e) => e.kind === 'leave')!
    expect(lv.short).toBe('นร.ลา 2 (รอ 1)')
    expect(JSON.stringify(day(b, '2030-03-01'))).not.toContain('ชื่อลับ')
    expect(day(b, '2030-03-08').some((e) => e.kind === 'leave')).toBe(false)
    expect(day(b, '2030-03-02')).toEqual([])
  })

  it('พักตารางสอน: ไม่แสดงคาบประจำตั้งแต่วันนี้ไป', async () => {
    const cookie = await loginTeacher()
    await seed(cookie)
    await getDb(env).run(sql`INSERT INTO settings (key, value) VALUES ('timetable_paused', 'true') ON CONFLICT(key) DO UPDATE SET value = 'true'`)
    const b = (await json(await getJson(`/api/teacher/calendar/board?month=${M}`, cookie))) as CalendarBoard
    expect(b.paused).toBe(true)
    expect(day(b, '2030-03-04')).toEqual([])
  })
})

describe('ตัวช่วยปฏิทินใหญ่', () => {
  it('ชื่อโรงเรียนแบบสั้น', () => {
    expect(shortSchool('โรงเรียนประทีปศาสน์')).toBe('ประทีปศาสน์')
    expect(shortSchool('รร. คำปี')).toBe('คำปี')
    expect(shortSchool('ดารุลฟุรกอน')).toBe('ดารุลฟุรกอน')
  })
  it('เรียง: วันหยุดก่อน → รายการมีเวลาตามเวลา → อื่น ๆ', () => {
    const e = (kind: BoardEntry['kind'], time = '', done?: boolean): BoardEntry => ({ kind, short: kind, full: '', time, url: null, done })
    const xs = sortEntries([e('todo', '', true), e('due', '16:00'), e('teach', '13:00'), e('appt', '09:00'), e('holiday'), e('todo', '', false), e('exam')])
    expect(xs.map((x) => `${x.kind}${x.done ? '✓' : ''}`)).toEqual(['holiday', 'appt', 'teach', 'exam', 'due', 'todo', 'todo✓'])
  })
})
