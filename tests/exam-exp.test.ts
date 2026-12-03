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

it('backfill (migration 0045): คะแนนสอบที่เผยแพร่อยู่ในเทอมนี้ได้ EXP ย้อนหลัง · รันซ้ำไม่ซ้ำ', async () => {
  const { scoreItems, scores, terms } = await import('../src/server/db/schema')
  const { newId } = await import('../src/server/db/client')
  const { classId } = await seedClass(db())
  const s = await seedStudent(db(), classId)
  const T = Date.now() - 1000
  await db().insert(terms).values({ id: 'term1', name: 'เทอม 2/2569', startedAt: T - 100_000, season: 1, createdAt: T - 100_000 })
  const item = async (title: string, over: Record<string, unknown>, score: number | null, absent = false) => {
    const id = newId()
    await db().insert(scoreItems).values({ id, classId, title, category: 'quiz', maxScore: 10, takenOn: '2026-11-01', published: true, createdAt: T, updatedAt: T, ...over } as never)
    await db().insert(scores).values({ id: newId(), itemId: id, studentId: s.id, score, absent, updatedAt: T })
    return id
  }
  const ok = await item('ย่อย', {}, 9)
  const mid = await item('กลางภาค', { category: 'midterm' }, 6)
  await item('ยังไม่เผยแพร่', { published: false }, 10)
  await item('อื่น ๆ', { category: 'other' }, 10)
  await item('เทอมก่อน', { createdAt: T - 200_000 }, 10)
  await item('ได้น้อย', {}, 4)
  await item('ขาด', {}, null, true)
  const m = (env as unknown as { TEST_MIGRATIONS: { name: string; queries: string[] }[] }).TEST_MIGRATIONS.find((x) => x.name.startsWith('0045'))!
  for (let i = 0; i < 2; i++) for (const q of m.queries) await env.DB.prepare(q).run()
  const ev = await db().select().from(pointEvents)
  expect(ev.map((e) => [e.source, e.refId, e.delta, e.reason]).sort()).toEqual(
    [
      ['exam', `exam:${mid}:${s.id}`, 10, 'สอบ: กลางภาค'],
      ['exam', `exam:${ok}:${s.id}`, 10, 'สอบ: ย่อย'],
    ].sort(),
  )
  // ต่อจากนั้นระบบปกติดูแลต่อได้ (ไม่ซ้ำ)
  const { syncExamExp } = await import('../src/server/scores/examExp')
  await syncExamExp(db(), ok)
  expect(await db().select().from(pointEvents)).toHaveLength(2)
})

it('แก้คะแนนสอบครั้งแรก (มีสอบหลัง ๆ เปิดโบนัสพัฒนาการ 5 รายการ) ใช้ D1 ไม่เกิน 45 ครั้ง (แผนฟรีจำกัด 50/คำขอ)', async () => {
  const { scoreItems, scores } = await import('../src/server/db/schema')
  const { newId } = await import('../src/server/db/client')
  const { classId } = await seedClass(db())
  const s = await seedStudent(db(), classId)
  const T = Date.now() - 10_000
  const first = newId()
  await db().insert(scoreItems).values({ id: first, classId, title: 'ย่อย 1', category: 'quiz', maxScore: 10, takenOn: '2026-11-01', published: true, createdAt: T, updatedAt: T })
  await db().insert(scores).values({ id: newId(), itemId: first, studentId: s.id, score: 4, updatedAt: T })
  for (let i = 2; i <= 6; i++) {
    const id = newId()
    await db().insert(scoreItems).values({ id, classId, title: `ย่อย ${i}`, category: 'quiz', maxScore: 10, takenOn: `2026-11-0${i}`, published: true, improvementBonus: true, createdAt: T + i, updatedAt: T + i })
    await db().insert(scores).values({ id: newId(), itemId: id, studentId: s.id, score: 6, updatedAt: T })
  }
  let calls = 0
  const real = env.DB
  const wrapStmt = (st: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(st, {
      get(t, k) {
        const v = Reflect.get(t, k)
        if (k === 'bind') return (...a: unknown[]) => wrapStmt((v as (...x: unknown[]) => D1PreparedStatement).apply(t, a))
        if (k === 'all' || k === 'run' || k === 'raw' || k === 'first') return (...a: unknown[]) => (calls++, (v as (...x: unknown[]) => unknown).apply(t, a))
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
  const counted = new Proxy(real, {
    get(t, k) {
      const v = Reflect.get(t, k)
      if (k === 'prepare') return (q: string) => wrapStmt(t.prepare(q))
      if (k === 'batch') return (st: D1PreparedStatement[]) => (calls++, t.batch(st))
      return typeof v === 'function' ? v.bind(t) : v
    },
  })
  await saveScore(getDb({ DB: counted }), first, s.id, { score: 9, absent: false, note: '' }, Date.now())
  expect(calls).toBeLessThanOrEqual(45)
  // ผลถูกต้อง: ครั้งแรก 9/10 = +10
  expect((await db().select().from(pointEvents)).find((e) => e.refId === `exam:${first}:${s.id}`)?.delta).toBe(10)
})
