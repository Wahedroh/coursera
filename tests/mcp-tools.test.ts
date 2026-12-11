import { env } from 'cloudflare:test'
import { sql } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { todayBangkok } from '../src/shared/attendance'
import { getDb, newId } from '../src/server/db/client'
import { mcpHandler } from '../src/server/mcp/handler'
import { passwordStamp } from '../src/server/mcp/props'
import { resetDb, seedClass, seedStudent } from './helpers'

beforeEach(resetDb)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

const SECRETS = ['ลับมากหนึ่ง', 'นามสกุลลับ', '987654', 'ชื่อเล่นลับ', 'ข้อความแชทลับ']

async function tool(name: string, args: Record<string, unknown> = {}): Promise<{ raw: string; out: Any; isError: boolean }> {
  const ctx = { props: { kind: 'teacher', pw: await passwordStamp(env) }, waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext
  const res = await mcpHandler.fetch(
    new Request('https://x/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }),
    env,
    ctx,
  )
  const raw = await res.text()
  const r = JSON.parse(raw) as Any
  return { raw, out: r.result.structuredContent, isError: !!r.result.isError }
}

const DAY = 86400_000

/** โรงเรียน 2 แห่ง · ห้อง A มีนักเรียน 3 คน (คนแรกชื่อ "ลับ") พร้อมงาน ขาด แชท สอบย้อนหลัง ใบลา แจ้งเตือน */
async function seed() {
  const db = getDb(env)
  const t = Date.now()
  const today = todayBangkok(t)
  const tomorrow = todayBangkok(t + DAY)
  const A = await seedClass(db, { schoolName: 'โรงเรียนเอ', name: 'โรงเรียนเอ ชั้น 4' })
  const B = await seedClass(db, { schoolName: 'โรงเรียนบี', name: 'โรงเรียนบี ชั้น 5' })
  const s1 = await seedStudent(db, A.classId, { firstName: 'ลับมากหนึ่ง', lastName: 'นามสกุลลับ', zipgradeId: '987654' })
  const s2 = await seedStudent(db, A.classId)
  await seedStudent(db, A.classId)
  await seedStudent(db, B.classId)
  await db.run(sql`INSERT INTO student_avatars (student_id, nickname, config, updated_at) VALUES (${s1.id}, 'ชื่อเล่นลับ', '{}', ${t})`)

  const asg = newId()
  await db.run(sql`INSERT INTO assignments (id, class_id, title, instructions, attachment_keys, due_at, max_score, submit_mode, published, created_at, updated_at)
    VALUES (${asg}, ${A.classId}, 'ใบงาน 1', '', '[]', ${t + 2 * DAY}, 10, 'both', 1, ${t - 1000}, ${t})`)
  await db.run(sql`INSERT INTO submissions (id, assignment_id, student_id, status, submitted_at, updated_at) VALUES (${newId()}, ${asg}, ${s1.id}, 'submitted', ${t}, ${t})`)
  await db.run(sql`INSERT INTO submissions (id, assignment_id, student_id, status, submitted_at, score, updated_at) VALUES (${newId()}, ${asg}, ${s2.id}, 'graded', ${t}, 8, ${t})`)

  const day = newId()
  await db.run(sql`INSERT INTO attendance_days (id, class_id, date, created_at) VALUES (${day}, ${A.classId}, ${today}, ${t})`)
  await db.run(sql`INSERT INTO attendance_records (id, day_id, student_id, status, source, updated_at) VALUES (${newId()}, ${day}, ${s1.id}, 'absent', 'teacher', ${t})`)

  const item = newId()
  await db.run(sql`INSERT INTO score_items (id, class_id, title, category, max_score, taken_on, created_at, updated_at) VALUES (${item}, ${A.classId}, 'สอบย่อย 1', 'quiz', 10, ${today}, ${t}, ${t})`)
  const opens = Date.parse(`${tomorrow}T10:00:00+07:00`)
  await db.run(sql`INSERT INTO makeup_exams (id, score_item_id, student_id, status, mode, opens_at, closes_at, created_at, updated_at) VALUES (${newId()}, ${item}, ${s1.id}, 'approved', 'online', ${opens}, ${opens + 3600_000}, ${t}, ${t})`)
  await db.run(sql`INSERT INTO makeup_exams (id, score_item_id, student_id, status, created_at, updated_at) VALUES (${newId()}, ${item}, ${s2.id}, 'pending', ${t}, ${t})`)
  await db.run(sql`INSERT INTO leave_requests (id, student_id, class_id, kind, from_date, to_date, created_at) VALUES (${newId()}, ${s1.id}, ${A.classId}, 'sick', ${today}, ${today}, ${t})`)

  const msg = newId()
  await db.run(sql`INSERT INTO chat_messages (id, class_id, student_id, body, created_at, updated_at) VALUES (${msg}, ${A.classId}, ${s1.id}, 'ข้อความแชทลับ', ${t}, ${t})`)
  await db.run(sql`INSERT INTO chat_reports (id, message_id, student_id, created_at) VALUES (${newId()}, ${msg}, ${s2.id}, ${t})`)

  for (const [kind, title] of [['to-grade', 'ลับมากหนึ่ง ส่งงานแล้ว'], ['to-grade', 'ลับมากหนึ่ง ส่งงานแก้แล้ว'], ['chat-report', 'รายงานข้อความแชทลับ']])
    await db.run(sql`INSERT INTO teacher_notifications (id, kind, title, body, url, count, created_at) VALUES (${newId()}, ${kind}, ${title}, 'ลับมากหนึ่ง', '/teacher', 1, ${t})`)
  await db.run(sql`INSERT INTO teacher_todos (id, title, date, created_at) VALUES (${newId()}, 'ปริ้นข้อสอบ', ${tomorrow}, ${t})`)
  return { A, B, today, tomorrow }
}

const ALL: [string, Record<string, unknown>][] = [
  ['list_classes', {}],
  ['today', {}],
  ['week_schedule', { days: 14 }],
  ['assignments_status', {}],
  ['pending_requests', {}],
  ['notifications_summary', { days: 7 }],
  ['weekly_summary', {}],
]

it('ทุกเครื่องมือ: ไม่มีชื่อ/รหัส/ชื่อเล่นนักเรียน หรือข้อความแชท หลุดออกไป', async () => {
  await seed()
  for (const [name, args] of ALL) {
    const r = await tool(name, args)
    expect(r.isError, name).toBe(false)
    for (const s of SECRETS) expect(r.raw, `${name} leaked ${s}`).not.toContain(s)
  }
})

it('list_classes: โรงเรียน → ห้อง → จำนวนนักเรียน', async () => {
  const { A } = await seed()
  const { out } = await tool('list_classes')
  const a = out.schools.find((s: Any) => s.name === 'โรงเรียนเอ')
  expect(a.classes).toEqual([{ id: A.classId, name: 'โรงเรียนเอ ชั้น 4', students: 3 }])
  expect(out.schools).toHaveLength(2)
})

it('today: รอตรวจ ขาดเรียน (นับคน) งานใกล้ครบกำหนด', async () => {
  const { today } = await seed()
  const { out } = await tool('today')
  expect(out.date).toBe(today)
  expect(out.toGrade).toEqual([{ title: 'ใบงาน 1', className: 'โรงเรียนเอ ชั้น 4', waiting: 1 }])
  expect(out.absent).toEqual([{ className: 'โรงเรียนเอ ชั้น 4', count: 1 }])
  expect(out.dueSoon).toHaveLength(1)
  expect(out.dueSoon[0]).toMatchObject({ title: 'ใบงาน 1', missing: 1 })
  expect(out.dueSoon[0].dueAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
})

it('week_schedule: สอบย้อนหลังรวมเป็นจำนวนคน ไม่บอกชื่อ', async () => {
  const { tomorrow } = await seed()
  const { out } = await tool('week_schedule', { days: 3 })
  expect(out.days).toHaveLength(3)
  const d = out.days.find((x: Any) => x.date === tomorrow)
  expect(d.events).toContainEqual({ kind: 'makeup', title: 'สอบย้อนหลัง สอบย่อย 1', time: '10:00', className: 'โรงเรียนเอ ชั้น 4', count: 1 })
  expect(d.events).toContainEqual(expect.objectContaining({ kind: 'todo', title: 'ปริ้นข้อสอบ' }))
})

it('assignments_status: นับตามสถานะ · เลือกห้องได้', async () => {
  const { A, B } = await seed()
  const { out } = await tool('assignments_status')
  const a = out.classes.find((c: Any) => c.className === 'โรงเรียนเอ ชั้น 4')
  expect(a.assignments).toEqual([expect.objectContaining({ title: 'ใบงาน 1', published: true, submitted: 1, late: 0, graded: 1, returned: 0, missing: 1 })])
  const only = await tool('assignments_status', { classId: B.classId })
  expect(only.out.classes.map((c: Any) => c.className)).toEqual(['โรงเรียนบี ชั้น 5'])
  expect(A.classId).not.toBe(B.classId)
})

it('pending_requests: สอบย้อนหลังรออนุมัติ ใบลา รายงานแชท', async () => {
  await seed()
  const { out } = await tool('pending_requests')
  expect(out).toMatchObject({ makeupRequests: 1, leaveRequests: 1, chatReports7d: 1 })
  expect(out.byClass).toContainEqual({ className: 'โรงเรียนเอ ชั้น 4', makeupRequests: 1, leaveRequests: 1, chatReports7d: 1 })
})

it('notifications_summary: นับตามประเภท ไม่อ่านหัวข้อ', async () => {
  await seed()
  const { out } = await tool('notifications_summary', { days: 1 })
  expect(out.unread).toBe(3)
  expect(out.byKind).toContainEqual({ kind: 'to-grade', label: expect.any(String), count: 2 })
  expect(out.byKind).toContainEqual({ kind: 'chat-report', label: expect.any(String), count: 1 })
})

it('weekly_summary: ข้อความสรุปรายสัปดาห์', async () => {
  await seed()
  const { out } = await tool('weekly_summary')
  expect(out.from <= out.to).toBe(true)
  expect(typeof out.text).toBe('string')
  expect(out.text).toMatch(/รวม/)
})

it('input ผิด → isError', async () => {
  expect((await tool('week_schedule', { days: 99 })).isError).toBe(true)
  expect((await tool('weekly_summary', { weekOffset: 3 })).isError).toBe(true)
})
