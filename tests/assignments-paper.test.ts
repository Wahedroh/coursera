import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

async function setup(dueAt: number | null) {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const b = await seedStudent(db(), classId)
  const asg = (await json(await postJson('/api/teacher/assignments', { title: 'ใบงานกระดาษ', instructions: '', attachmentKeys: [], maxScore: 10, submitMode: 'image', dueAt, classIds: [classId] }, { cookie }))).ids[0]
  return { cookie, classId, a, b, asg }
}
const cell = async (classId: string, studentId: string, asg: string, cookie: string) =>
  (await json(await getJson(`/api/teacher/classes/${classId}/gradebook`, cookie))).students.find((s: { id: string }) => s.id === studentId).cells[asg]
const exp = async (c: string) => (await json(await getJson('/api/student/progress', c))).exp

it('ครูบันทึกส่งกระดาษพร้อมคะแนน → ตรวจแล้ว ได้ EXP ตรงเวลา · นักเรียนเห็นคะแนนและว่าส่งกระดาษ', async () => {
  const { cookie, classId, a, asg } = await setup(Date.now() - 3600_000)
  const r = await putJson(`/api/teacher/assignments/${asg}/paper/${a.id}`, { score: 8, late: false, comment: 'เรียบร้อยดี' }, cookie)
  expect(r.status).toBe(200)
  expect(await cell(classId, a.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'graded', score: 8, onPaper: true }))
  const ca = await studentCookie(a.id)
  const mine = await json(await getJson(`/api/student/assignments/${asg}`, ca))
  expect(mine).toEqual(expect.objectContaining({ status: 'graded', submission: expect.objectContaining({ score: 8, onPaper: true, comment: 'เรียบร้อยดี' }) }))
  expect(await exp(ca)).toBe(20) // 8/10 ของ 25
  // แก้คะแนน: EXP ตามคะแนนใหม่ (ไม่ได้ซ้ำ)
  await putJson(`/api/teacher/assignments/${asg}/paper/${a.id}`, { score: 9, late: false, comment: '' }, cookie)
  expect((await cell(classId, a.id, asg, cookie)).score).toBe(9)
  expect(await exp(ca)).toBe(23)
})

it('ส่งกระดาษแบบยังไม่ให้คะแนน → รอตรวจ (ส่งช้า) แล้วตรวจทีหลังได้ · ยกเลิกได้ และหัก EXP คืน', async () => {
  const { cookie, classId, a, asg } = await setup(Date.now() - 3600_000)
  const { submissionId } = await json(await putJson(`/api/teacher/assignments/${asg}/paper/${a.id}`, { score: null, late: true, comment: '' }, cookie))
  expect(await cell(classId, a.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'late', score: null, onPaper: true }))
  expect((await postJson(`/api/teacher/submissions/${submissionId}/grade`, { score: 10, comment: '', annotatedKeys: [] }, { cookie })).status).toBe(200)
  const ca = await studentCookie(a.id)
  expect(await exp(ca)).toBe(13)
  expect((await del(`/api/teacher/submissions/${submissionId}/paper`, cookie)).status).toBe(200)
  expect((await cell(classId, a.id, asg, cookie)).status).toBe('missing')
  expect(await exp(ca)).toBe(0)
})

it('นักเรียนส่งในระบบแล้ว บันทึกกระดาษทับไม่ได้ และยกเลิกงานในระบบไม่ได้ · คะแนนเกิน/คนนอกห้อง ไม่ได้', async () => {
  const { cookie, a, b, asg } = await setup(null)
  const other = await seedStudent(db(), (await seedClass(db())).classId)
  const ca = await studentCookie(a.id)
  // จำลองงานที่นักเรียนส่งในระบบแล้ว
  const { submissions } = await import('../src/server/db/schema')
  await db().insert(submissions).values({ id: 'online1', assignmentId: asg, studentId: a.id, status: 'submitted', submittedAt: Date.now(), updatedAt: Date.now() })
  expect((await putJson(`/api/teacher/assignments/${asg}/paper/${a.id}`, { score: 5, late: false, comment: '' }, cookie)).status).toBe(409)
  expect((await del('/api/teacher/submissions/online1/paper', cookie)).status).toBe(409)
  expect((await putJson(`/api/teacher/assignments/${asg}/paper/${b.id}`, { score: 11, late: false, comment: '' }, cookie)).status).toBe(400)
  expect((await putJson(`/api/teacher/assignments/${asg}/paper/${other.id}`, { score: 5, late: false, comment: '' }, cookie)).status).toBe(404)
  expect((await putJson(`/api/teacher/assignments/${asg}/paper/${b.id}`, { score: 5, late: false, comment: '' }, ca)).status).toBe(401)
})

it('ครูส่งกลับให้แก้ แล้วนักเรียนส่งแก้เป็นกระดาษ → บันทึกได้', async () => {
  const { cookie, a, asg } = await setup(null)
  const { submissions } = await import('../src/server/db/schema')
  await db().insert(submissions).values({ id: 'ret1', assignmentId: asg, studentId: a.id, status: 'returned', submittedAt: Date.now(), updatedAt: Date.now() })
  const r = await json(await putJson(`/api/teacher/assignments/${asg}/paper/${a.id}`, { score: 7, late: false, comment: '' }, cookie))
  expect(r.submissionId).toBe('ret1')
})

it('ให้คะแนนรวดเดียวเฉพาะคนที่ส่งตรงเวลาและรอตรวจ: คนสาย/ตรวจแล้ว/ยังไม่ส่ง ไม่ถูกแตะ · ได้ EXP ตรงเวลา · คะแนนเกินไม่ได้', async () => {
  const { cookie, classId, a, b, asg } = await setup(Date.now() + 3600_000)
  const c = await seedStudent(db(), classId)
  const d = await seedStudent(db(), classId)
  const e = await seedStudent(db(), classId)
  const { submissions } = await import('../src/server/db/schema')
  const t = Date.now()
  await db().insert(submissions).values([
    { id: 'on1', assignmentId: asg, studentId: a.id, status: 'submitted', submittedAt: t, updatedAt: t },
    { id: 'on2', assignmentId: asg, studentId: b.id, status: 'submitted', submittedAt: t, updatedAt: t },
    { id: 'late1', assignmentId: asg, studentId: c.id, status: 'late', submittedAt: t + 7200_000, updatedAt: t },
    { id: 'gr1', assignmentId: asg, studentId: d.id, status: 'graded', score: 4, submittedAt: t, updatedAt: t },
  ])
  expect((await postJson(`/api/teacher/assignments/${asg}/grade-on-time`, { score: 11 }, { cookie })).status).toBe(400)
  const r = await json(await postJson(`/api/teacher/assignments/${asg}/grade-on-time`, { score: 10 }, { cookie }))
  expect(r).toEqual({ count: 2 })
  expect(await cell(classId, a.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'graded', score: 10 }))
  expect(await cell(classId, b.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'graded', score: 10 }))
  expect(await cell(classId, c.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'late', score: null }))
  expect(await cell(classId, d.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'graded', score: 4 }))
  expect(await cell(classId, e.id, asg, cookie)).toEqual(expect.objectContaining({ status: 'missing' }))
  expect(await exp(await studentCookie(a.id))).toBe(25)
  expect(await exp(await studentCookie(b.id))).toBe(25)
  // กดซ้ำ = ไม่มีใครเหลือ
  expect(await json(await postJson(`/api/teacher/assignments/${asg}/grade-on-time`, { score: 10 }, { cookie }))).toEqual({ count: 0 })
})
