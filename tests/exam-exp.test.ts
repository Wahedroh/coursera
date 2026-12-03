import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { pointEvents } from '../src/server/db/schema'
import { saveScore } from '../src/server/scores/service'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

const ITEM = { title: 'สอบย่อย 1', category: 'quiz', maxScore: 10, takenOn: '2026-11-20' }

async function setup() {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const b = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  const cb = await studentCookie(b.id)
  const { ids } = await json(await postJson('/api/teacher/score-items', { ...ITEM, classIds: [classId] }, { cookie }))
  const id: string = ids[0]
  const score = (studentId: string, s: number | null, absent = false) =>
    putJson(`/api/teacher/score-items/${id}/scores/${studentId}`, { score: s, absent, note: '' }, cookie)
  const publish = (published: boolean) => putJson(`/api/teacher/score-items/${id}/published`, { published }, cookie)
  const exp = async (c: string) => (await json(await getJson('/api/student/exp', c))).exp as number
  return { cookie, classId, a, b, ca, cb, id, score, publish, exp }
}

it('สอบ: ได้ EXP เมื่อเผยแพร่ · ตามคะแนน · แก้คะแนน/ปิดเผยแพร่ EXP ปรับตาม', async () => {
  const { a, b, ca, cb, score, publish, exp } = await setup()
  await score(a.id, 8)
  await score(b.id, 6)
  expect([await exp(ca), await exp(cb)]).toEqual([0, 0])
  expect((await publish(true)).status).toBe(200)
  expect([await exp(ca), await exp(cb)]).toEqual([10, 5])
  await score(b.id, 4)
  expect(await exp(cb)).toBe(0)
  await score(b.id, 9)
  expect(await exp(cb)).toBe(10)
  await score(a.id, null, true)
  expect(await exp(ca)).toBe(0)
  await publish(false)
  expect(await exp(cb)).toBe(0)
  await publish(true)
  await publish(true)
  expect(await exp(cb)).toBe(10)
  const bd = await json(await getJson('/api/student/exp/breakdown', cb))
  expect(bd.bySource).toEqual([expect.objectContaining({ source: 'exam', exp: 10, count: 1 })])
})

it('สอบ: เปลี่ยนหมวด กลาง/ปลายภาค ได้ 20 · หมวดอื่นไม่ได้ · ลบรายการ EXP หาย', async () => {
  const { cookie, a, ca, id, score, publish, exp } = await setup()
  await score(a.id, 9)
  await publish(true)
  expect(await exp(ca)).toBe(10)
  expect((await putJson(`/api/teacher/score-items/${id}`, { ...ITEM, category: 'midterm' }, cookie)).status).toBe(200)
  expect(await exp(ca)).toBe(20)
  await putJson(`/api/teacher/score-items/${id}`, { ...ITEM, category: 'other' }, cookie)
  expect(await exp(ca)).toBe(0)
  await putJson(`/api/teacher/score-items/${id}`, { ...ITEM, category: 'final' }, cookie)
  expect(await exp(ca)).toBe(20)
  expect((await del(`/api/teacher/score-items/${id}`, cookie)).status).toBe(200)
  expect(await exp(ca)).toBe(0)
  expect(await db().select().from(pointEvents)).toEqual([])
})

it('สอบ: นำเข้า ZipGrade และสอบย้อนหลัง (saveScore) ได้ EXP', async () => {
  const { cookie, a, b, ca, cb, id, publish, exp } = await setup()
  await publish(true)
  const r = await postJson(`/api/teacher/score-items/${id}/import`, { rows: [{ zipgradeId: a.zipgradeId, score: 7 }], overwrite: false, absentMissing: false }, { cookie })
  expect(r.status).toBe(200)
  expect(await exp(ca)).toBe(5)
  await saveScore(db(), id, b.id, { score: 8, absent: false, note: 'สอบย้อนหลัง' }, Date.now())
  expect(await exp(cb)).toBe(10)
})
