import { env } from 'cloudflare:test'
import { sql } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { todayBangkok } from '../src/shared/attendance'
import { icsEscape, icsFold } from '../src/server/calfeed/service'
import { getDb, newId } from '../src/server/db/client'
import { del, getJson, json, loginTeacher, postJson, resetDb, seedClass, seedStudent } from './helpers'

beforeEach(resetDb)
const DAY = 86400_000
const path = (url: string) => new URL(url).pathname

/** ห้องหนึ่งที่มีคาบทุกวันจันทร์ · สอบ · งาน · สิ่งที่ต้องทำ · สอบย้อนหลังของนักเรียนชื่อลับ */
async function seed(cookie: string) {
  const db = getDb(env)
  const t = Date.now()
  const tomorrow = todayBangkok(t + DAY)
  const A = await seedClass(db, { schoolName: 'โรงเรียนเอ', name: 'โรงเรียนเอ ชั้น 4' })
  const s = await seedStudent(db, A.classId, { firstName: 'ชื่อลับมาก', lastName: 'นามสกุลลับ' })
  expect((await postJson('/api/teacher/timetable', { classId: A.classId, weekday: 1, start: '08:30', end: '10:10' }, { cookie })).status).toBe(200)
  await db.run(sql`INSERT INTO calendar_events (id, class_id, kind, title, date, period, detail, created_at) VALUES (${newId()}, ${A.classId}, 'exam', 'สอบกลางภาค', ${tomorrow}, 'คาบ 1-2', '', ${t})`)
  await db.run(sql`INSERT INTO assignments (id, class_id, title, instructions, attachment_keys, due_at, max_score, submit_mode, published, created_at, updated_at)
    VALUES (${newId()}, ${A.classId}, 'ใบงานเวกเตอร์', '', '[]', ${Date.parse(`${tomorrow}T16:00:00+07:00`)}, 10, 'both', 1, ${t}, ${t})`)
  await db.run(sql`INSERT INTO teacher_todos (id, title, date, created_at) VALUES (${newId()}, 'ปริ้นข้อสอบ, ชุด A', ${tomorrow}, ${t})`)
  const item = newId()
  await db.run(sql`INSERT INTO score_items (id, class_id, title, category, max_score, taken_on, created_at, updated_at) VALUES (${item}, ${A.classId}, 'สอบย่อย 1', 'quiz', 10, ${todayBangkok(t)}, ${t}, ${t})`)
  const opens = Date.parse(`${tomorrow}T10:00:00+07:00`)
  await db.run(sql`INSERT INTO makeup_exams (id, score_item_id, student_id, status, mode, opens_at, closes_at, created_at, updated_at) VALUES (${newId()}, ${item}, ${s.id}, 'approved', 'online', ${opens}, ${opens + 3600_000}, ${t}, ${t})`)
}

describe('ลิงก์ปฏิทินของครู', () => {
  it('ต้องล็อกอินครูถึงสร้างได้ · ยังไม่มีลิงก์ = active false', async () => {
    expect((await postJson('/api/teacher/calendar-feed', {})).status).toBe(401)
    const cookie = await loginTeacher()
    expect(await json(await getJson('/api/teacher/calendar-feed', cookie))).toEqual({ active: false, createdAt: null })
  })

  it('สร้างลิงก์ → ดึงไฟล์ .ics ได้ มีคาบสอน สอบ กำหนดส่ง สิ่งที่ต้องทำ · ไม่มีชื่อนักเรียน', async () => {
    const cookie = await loginTeacher()
    await seed(cookie)
    // สอนชดออนไลน์ 2 ลิงก์: ลิงก์แรกเป็น URL ของนัด · ทุกลิงก์อยู่ในรายละเอียด
    const { classId } = await seedClass(getDb(env), { schoolName: 'โรงเรียนบี', name: 'โรงเรียนบี ชั้น 6' })
    await postJson('/api/teacher/makeups', { closureId: null, classIds: [classId], date: todayBangkok(Date.now() + DAY), start: '19:00', end: '20:00', mode: 'online', meetUrls: ['https://meet.google.com/abc', 'https://meet.google.com/def'] }, { cookie })
    const r = await json(await postJson('/api/teacher/calendar-feed', {}, { cookie }))
    expect(r.url).toMatch(/^http:\/\/x\/api\/ical\/[A-Za-z0-9_-]{40,}\.ics$/)
    expect(r.webcal).toBe(r.url.replace('http:', 'webcal:'))
    expect((await json(await getJson('/api/teacher/calendar-feed', cookie))).active).toBe(true)

    const res = await getJson(path(r.url))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/calendar')
    const body = await res.text()
    const flat = body.replace(/\r\n /g, '')
    expect(body.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(flat).toContain('X-WR-CALNAME:ผู้ช่วยครู')
    expect(flat).toMatch(/SUMMARY:สอน โรงเรียนเอ · 2 คาบ/)
    expect(flat).toContain('SUMMARY:สอบ: สอบกลางภาค · โรงเรียนเอ ชั้น 4')
    expect(flat).toContain('SUMMARY:ครบกำหนดส่ง: ใบงานเวกเตอร์ · โรงเรียนเอ ชั้น 4')
    expect(flat).toContain('SUMMARY:☐ ปริ้นข้อสอบ\\, ชุด A')
    expect(flat).toContain('SUMMARY:สอบย้อนหลัง สอบย่อย 1 (1 คน) · โรงเรียนเอ ชั้น 4')
    expect(flat).toMatch(/URL[^\r]*:https:\/\/meet\.google\.com\/abc\r/)
    expect(flat).toContain('โรงเรียนบี ชั้น 6\\nhttps://meet.google.com/abc\\nhttps://meet.google.com/def')
    expect(flat).not.toContain('ชื่อลับมาก')
    expect(flat).not.toContain('นามสกุลลับ')
    // คาบวันจันทร์ 08:30 เวลาไทย = 01:30 UTC
    expect(flat).toMatch(/DTSTART:\d{8}T013000Z\r\nDTEND:\d{8}T031000Z\r\nSUMMARY:สอน โรงเรียนเอ/)
    for (const line of body.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(body.match(/BEGIN:VEVENT/g)?.length).toBe(body.match(/END:VEVENT/g)?.length)
  })

  it('สร้างลิงก์ใหม่ → ลิงก์เดิมใช้ไม่ได้ · ปิดลิงก์ → ใช้ไม่ได้ทั้งหมด · token มั่ว = 404', async () => {
    const cookie = await loginTeacher()
    const a = await json(await postJson('/api/teacher/calendar-feed', {}, { cookie }))
    const b = await json(await postJson('/api/teacher/calendar-feed', {}, { cookie }))
    expect(a.url).not.toBe(b.url)
    expect((await getJson(path(a.url))).status).toBe(404)
    expect((await getJson(path(b.url))).status).toBe(200)
    expect((await getJson('/api/ical/not-a-real-token-at-all-xxxxxxxx.ics')).status).toBe(404)
    expect((await getJson(path(b.url).replace('.ics', ''))).status).toBe(404)
    expect((await del('/api/teacher/calendar-feed', cookie)).status).toBe(200)
    expect((await getJson(path(b.url))).status).toBe(404)
    expect((await json(await getJson('/api/teacher/calendar-feed', cookie))).active).toBe(false)
  })
})

describe('รูปแบบ iCalendar', () => {
  it('escape อักขระพิเศษ', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
  })
  it('พับบรรทัดยาวเกิน 75 ไบต์ไม่ตัดกลางตัวอักษรไทย', () => {
    const line = 'SUMMARY:' + 'สอนโรงเรียน'.repeat(20)
    const folded = icsFold(line)
    const parts = folded.split('\r\n')
    expect(parts.length).toBeGreaterThan(1)
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75)
    expect(folded.replace(/\r\n /g, '')).toBe(line)
  })
})
