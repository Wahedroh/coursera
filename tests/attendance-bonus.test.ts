import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

it('คะแนนพิเศษ (คะแนนเก็บ) คนที่มาวันนั้น: มา/สายได้เต็ม · ขาดได้ 0 · อัปเดตตามเช็กชื่อ · ยกเลิกลบรายการ', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => seedStudent(db(), classId)))
  const day = await json(await postJson(`/api/teacher/classes/${classId}/attendance`, { date: '2026-11-20' }, { cookie }))
  const dayId = day.day.id
  await putJson(`/api/teacher/attendance/${dayId}/records/${b.id}`, { status: 'late' }, cookie)
  await putJson(`/api/teacher/attendance/${dayId}/records/${c.id}`, { status: 'absent' }, cookie)

  expect(await json(await getJson(`/api/teacher/attendance/${dayId}/bonus`, cookie))).toEqual({ itemId: null, points: 0, includeLate: true, count: 0 })
  expect((await putJson(`/api/teacher/attendance/${dayId}/bonus`, { points: 0 }, cookie)).status).toBe(400)
  const r = await json(await putJson(`/api/teacher/attendance/${dayId}/bonus`, { points: 2, includeLate: false }, cookie))
  expect(r.count).toBe(1)
  const sheet = async () => json(await getJson(`/api/teacher/score-items/${r.itemId}`, cookie))
  let s = await sheet()
  expect(s.item).toMatchObject({ title: 'คะแนนพิเศษ มาเรียน 20 พ.ย.', category: 'other', maxScore: 2, takenOn: '2026-11-20', published: true, makeupDays: 0 })
  const by = (x: { students: { id: string; score: number | null }[] }) => Object.fromEntries(x.students.map((st) => [st.id, st.score]))
  expect(by(s)).toEqual({ [a.id]: 2, [b.id]: 0, [c.id]: 0 })

  // นับคนมาสายด้วย + ครูแก้เช็กชื่อ c เป็นมา → อัปเดต (รายการเดิม ไม่สร้างใหม่)
  await putJson(`/api/teacher/attendance/${dayId}/records/${c.id}`, { status: 'present' }, cookie)
  const r2 = await json(await putJson(`/api/teacher/attendance/${dayId}/bonus`, { points: 3, includeLate: true }, cookie))
  expect(r2).toEqual({ itemId: r.itemId, count: 3 })
  s = await sheet()
  expect(s.item.maxScore).toBe(3)
  expect(by(s)).toEqual({ [a.id]: 3, [b.id]: 3, [c.id]: 3 })
  expect(await json(await getJson(`/api/teacher/attendance/${dayId}/bonus`, cookie))).toEqual({ itemId: r.itemId, points: 3, includeLate: true, count: 3 })

  await del(`/api/teacher/attendance/${dayId}/bonus`, cookie)
  expect((await getJson(`/api/teacher/score-items/${r.itemId}`, cookie)).status).toBe(404)
  expect((await json(await getJson(`/api/teacher/attendance/${dayId}/bonus`, cookie))).itemId).toBeNull()
})
