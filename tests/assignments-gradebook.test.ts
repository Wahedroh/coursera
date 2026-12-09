import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb, newId, now } from '../src/server/db/client'
import { submissions } from '../src/server/db/schema'
import { assignmentShareText, missingText } from '../src/shared/assignments'
import { getJson, json, loginTeacher, resetDb, seedAssignment, seedClass, seedStudent } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

it('gradebook มีทุกคน×ทุกงาน และไม่รวมคนที่ปิดใช้งาน', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db(), { name: 'ห้องทดสอบ ชั้น 1' })
  const s1 = await seedStudent(db(), classId, { zipgradeId: '1', firstName: 'ก', sortOrder: 2 })
  const s2 = await seedStudent(db(), classId, { zipgradeId: '2', firstName: 'ข', sortOrder: 1 })
  await seedStudent(db(), classId, { zipgradeId: '3', active: false })
  const a1 = await seedAssignment(classId, { title: 'งาน 1', dueAt: 1 })
  const a2 = await seedAssignment(classId, { title: 'งาน 2', dueAt: 2 })
  const subId = newId()
  await db().insert(submissions).values({ id: subId, assignmentId: a1, studentId: s1.id, status: 'graded', score: 7, submittedAt: now(), updatedAt: now() })
  const gb = await json(await getJson(`/api/teacher/classes/${classId}/gradebook`, cookie))
  expect(gb.class).toEqual({ id: classId, name: 'ห้องทดสอบ ชั้น 1' })
  expect(gb.assignments.map((a: { id: string }) => a.id)).toEqual([a1, a2])
  expect(gb.students.map((s: { zipgradeId: string }) => s.zipgradeId)).toEqual(['2', '1'])
  const st1 = gb.students.find((s: { id: string }) => s.id === s1.id)
  expect(st1.cells[a1]).toEqual({ status: 'graded', score: 7, submissionId: subId, onPaper: false })
  expect(st1.cells[a2]).toEqual({ status: 'missing', score: null, submissionId: null })
  expect(gb.students.find((s: { id: string }) => s.id === s2.id).cells[a1].status).toBe('missing')
})

it('missingText ตรงรูปแบบ', () => {
  const gb = {
    class: { id: 'c', name: 'ห้อง' },
    assignments: [{ id: 'a', title: 'ใบงาน 4', dueAt: null, maxScore: 10, createdAt: 0 }],
    students: [
      { id: '1', zipgradeId: '11', title: 'เด็กหญิง', firstName: 'สมใจ', lastName: 'ใจดี', cells: { a: { status: 'missing' as const, score: null, submissionId: null } } },
      { id: '2', zipgradeId: '12', title: null, firstName: 'มานี', lastName: 'มีนา', cells: { a: { status: 'submitted' as const, score: null, submissionId: 'x' } } },
      { id: '3', zipgradeId: '13', title: 'เด็กชาย', firstName: 'ชูใจ', lastName: 'ใฝ่รู้', cells: { a: { status: 'returned' as const, score: null, submissionId: 'y' } } },
    ],
  }
  expect(missingText(gb, 'a')).toBe('ใบงาน 4 — ยังไม่ส่ง 2 คน\n1. เด็กหญิงสมใจ ใจดี (11)\n2. เด็กชายชูใจ ใฝ่รู้ (13) — ครูส่งกลับให้แก้')
})

it('assignmentShareText: ชื่องาน วันที่สั่ง กำหนดส่ง', () => {
  const assigned = Date.parse('2026-12-09T08:15:00+07:00')
  const due = Date.parse('2026-12-11T16:30:00+07:00')
  const a = { title: 'ใบงาน 4', dueAt: due, createdAt: assigned }
  expect(assignmentShareText('ม.4/1', a, 'https://x.dev')).toBe(
    '📚 งาน: ใบงาน 4\n🏫 ห้อง ม.4/1\n📅 สั่งวันที่ พุธ 9 ธ.ค. 69\n⏰ กำหนดส่ง ศุกร์ 11 ธ.ค. 69 เวลา 16:30 น.\n👉 ส่งงานในแอปผู้ช่วยครู: https://x.dev',
  )
  // ไม่มีกำหนดส่ง · ไม่ใส่ลิงก์
  expect(assignmentShareText('ม.4/1', { ...a, dueAt: null })).toBe('📚 งาน: ใบงาน 4\n🏫 ห้อง ม.4/1\n📅 สั่งวันที่ พุธ 9 ธ.ค. 69\n⏰ ไม่มีกำหนดส่ง')
  // ตั้งเวลาเผยแพร่ไว้ → วันที่สั่ง = วันที่จะเผยแพร่
  expect(assignmentShareText('ม.4/1', { ...a, publishAt: due, dueAt: null })).toContain('📅 สั่งวันที่ ศุกร์ 11 ธ.ค. 69')
})

it('gradebook ส่ง createdAt ของงานมาด้วย', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db(), {})
  await seedAssignment(classId, { title: 'งาน 1' })
  const gb = await json(await getJson(`/api/teacher/classes/${classId}/gradebook`, cookie))
  expect(typeof gb.assignments[0].createdAt).toBe('number')
})
