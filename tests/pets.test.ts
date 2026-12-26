import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb, newId, now } from '../src/server/db/client'
import { eggs, pointEvents } from '../src/server/db/schema'
import { openEgg, saveAvatar } from '../src/server/points/service'
import { petState } from '../src/server/pets/service'
import { DEFAULT_AVATAR } from '../src/shared/avatar'
import { getJson, json, postJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

const T = 1_000_000_000
async function egg(studentId: string, characterId: string, openedAt: number, level = 1) {
  await db().insert(eggs).values({ id: newId(), studentId, level, characterId, openedAt, bonusAt: openedAt, createdAt: openedAt })
}
async function exp(studentId: string, delta: number, at: number, source: 'attendance' | 'assignment' | 'manual' | 'wheel' = 'attendance') {
  const id = newId()
  await db().insert(pointEvents).values({ id, studentId, delta, reason: 'x', source, refId: id, createdAt: at })
  return id
}
async function student() {
  const { classId } = await seedClass(db())
  return (await seedStudent(db(), classId)).id
}

it('first sync counts EXP since term start', async () => {
  const s = await student()
  await egg(s, 'owl-green', T)
  await exp(s, 100, T + 1)
  await exp(s, 30, T + 2, 'assignment')
  const st = await petState(db(), s, T + 10)
  expect(st.companion).toMatchObject({ characterId: 'owl-green', bond: 130, stage: 2, nextAt: 360, seenStage: 1 })
  expect(st.stages).toEqual({ 'owl-green': 2 })
})

it('switching companion keeps old bond', async () => {
  const s = await student()
  await egg(s, 'owl-green', T)
  await egg(s, 'cat-gray', T - 5, 2)
  await exp(s, 130, T + 1)
  await petState(db(), s, T + 10)
  await saveAvatar(db(), s, 'เล่น', { ...DEFAULT_AVATAR, pet: 'cat-gray' }, T + 20)
  await exp(s, 50, T + 30)
  const st = await petState(db(), s, T + 40)
  expect(st.companion).toMatchObject({ characterId: 'cat-gray', bond: 50, stage: 1 })
  expect(st.stages).toEqual({ 'owl-green': 2, 'cat-gray': 1 })
})

it('teacher correction lowers bond, not stage', async () => {
  const s = await student()
  await egg(s, 'owl-green', T)
  await exp(s, 100, T + 1)
  const late = await exp(s, 30, T + 2, 'assignment')
  expect((await petState(db(), s, T + 10)).companion?.stage).toBe(2)
  await db().delete(pointEvents).where(eq(pointEvents.id, late))
  const st = await petState(db(), s, T + 20)
  expect(st.companion).toMatchObject({ bond: 100, stage: 2, nextAt: 360 })
})

it('egg open switches companion span when no pet was chosen', async () => {
  const s = await student()
  await egg(s, 'owl-green', now() - 100_000)
  await exp(s, 40, now() - 50_000)
  await petState(db(), s, now() - 40_000)
  const fresh = newId()
  await db().insert(eggs).values({ id: fresh, studentId: s, level: 2, createdAt: now() - 30_000 })
  const { characterId } = await openEgg(db(), s, fresh, () => 0.5)
  await exp(s, 10, now() + 5_000)
  const st = await petState(db(), s, now() + 10_000)
  // ไข่ไม่ออกตัวที่มีแล้ว (จนกว่าจะครบชุด) → ได้ตัวใหม่เสมอ
  expect(characterId).not.toBe('owl-green')
  expect(st.companion).toMatchObject({ characterId, bond: 10 })
  await saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'owl-green' }, now() + 20_000)
  expect((await petState(db(), s, now() + 30_000)).companion).toMatchObject({ characterId: 'owl-green', bond: 40 })
})

it('no companion: EXP during that span goes to nobody', async () => {
  const s = await student()
  await egg(s, 'owl-green', T)
  await saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'none' }, T + 1)
  await exp(s, 200, T + 5)
  expect((await petState(db(), s, T + 10)).companion).toBeNull()
  await saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'owl-green' }, T + 20)
  await exp(s, 7, T + 30)
  expect((await petState(db(), s, T + 40)).companion).toMatchObject({ characterId: 'owl-green', bond: 7 })
})

it('negative deltas are ignored and wheel counts for bond', async () => {
  const s = await student()
  await egg(s, 'owl-green', T)
  await exp(s, 20, T + 1)
  await exp(s, -5, T + 2, 'manual')
  await exp(s, 7, T + 3, 'wheel')
  expect((await petState(db(), s, T + 10)).companion?.bond).toBe(27)
})

it('duplicates add 50 bond per extra copy', async () => {
  const s = await student()
  await egg(s, 'owl-green', T, 1)
  await egg(s, 'owl-green', T + 1, 2)
  await egg(s, 'owl-green', T + 2, 3)
  expect((await petState(db(), s, T + 10)).companion?.bond).toBe(100)
})

it('บอสเลิกใช้แล้ว แต่ความผูกพันที่เคยได้จากบอสยังนับ (ครั้งละ 20)', async () => {
  const { bossClaims } = await import('../src/server/db/schema')
  const { classId } = await seedClass(db())
  const s = (await seedStudent(db(), classId)).id
  await egg(s, 'owl-green', T)
  await exp(s, 90, T + 1)
  for (const w of [1, 2]) await db().insert(bossClaims).values({ id: newId(), studentId: s, classId, weekStart: w, characterId: 'owl-green', claimedAt: T + 2 })
  expect((await petState(db(), s, T + 10)).companion).toMatchObject({ bond: 130, stage: 2 })
})

it('student without pets has no companion', async () => {
  const s = await student()
  await exp(s, 300, T + 1)
  const st = await petState(db(), s, T + 10)
  expect(st).toMatchObject({ companion: null, stages: {}, isTest: false })
})

it('routes: GET pet and POST seen', async () => {
  const s = await student()
  await egg(s, 'owl-green', now() - 10_000)
  await exp(s, 130, now() - 5_000)
  const c = await studentCookie(s)
  let st = await json(await getJson('/api/student/pet', c))
  expect(st.companion).toMatchObject({ stage: 2, seenStage: 1 })
  expect((await postJson('/api/student/pet/seen', { characterId: 'owl-green' }, { cookie: c })).status).toBe(200)
  st = await json(await getJson('/api/student/pet', c))
  expect(st.companion.seenStage).toBe(2)
  expect((await postJson('/api/student/pet/seen', { characterId: 'cat-gray' }, { cookie: c })).status).toBe(404)
})

it('teacher profile shows companion stage and bond', async () => {
  const { studentProfile } = await import('../src/server/studentProfile/service')
  const s = await student()
  await egg(s, 'owl-green', T)
  await exp(s, 400, T + 1)
  const p = await studentProfile(db(), s, T + 10)
  expect(p).toMatchObject({ pet: 'owl-green', petStage: 3, petBond: 400 })
})

it('concurrent syncs never create two open spans (bond not doubled)', async () => {
  const { syncCompanion } = await import('../src/server/pets/service')
  const { petSpans } = await import('../src/server/db/schema')
  const { and, isNull } = await import('drizzle-orm')
  const s = await student()
  await egg(s, 'owl-green', T)
  await exp(s, 130, T + 1)
  await Promise.all([syncCompanion(db(), s, T + 5), syncCompanion(db(), s, T + 5), petState(db(), s, T + 5)])
  await saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'none' }, T + 6)
  await Promise.all([saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'owl-green' }, T + 7), syncCompanion(db(), s, T + 7)])
  const open = await db().select().from(petSpans).where(and(eq(petSpans.studentId, s), isNull(petSpans.toAt)))
  expect(open).toHaveLength(1)
  expect((await petState(db(), s, T + 10)).companion?.bond).toBe(130)
})

it('ตัวละครลึกลับที่ได้เป็นของแถม เลือกเป็นคู่หูได้ · ไม่แย่งที่คู่หูเดิม · สะสมความผูกพันได้', async () => {
  const s = await student()
  const cookie = await studentCookie(s)
  await egg(s, 'owl-green', T)
  await db().insert(eggs).values({ id: newId(), studentId: s, level: 2, characterId: 'cat-gray', openedAt: T + 5, bonusItem: 'secret:secret-angel-cat', bonusAt: T + 5, createdAt: T })
  // ยังไม่ได้เลือก = สัตว์ที่ฟักล่าสุดเหมือนเดิม
  expect((await petState(db(), s, T + 10)).companion?.characterId).toBe('cat-gray')
  expect((await json(await getJson('/api/student/avatar', cookie))).pets).toEqual(['cat-gray', 'owl-green', 'secret-angel-cat'])

  await saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'secret-angel-cat' }, T + 20)
  await exp(s, 130, T + 30)
  const st = await petState(db(), s, T + 40)
  expect(st.companion).toMatchObject({ characterId: 'secret-angel-cat', bond: 130, stage: 2, seenStage: 1 })
  expect((await postJson('/api/student/pet/seen', { characterId: 'secret-angel-cat' }, { cookie })).status).toBe(200)
  // ตัวลึกลับที่ยังไม่ได้ เลือกไม่ได้
  await expect(saveAvatar(db(), s, '', { ...DEFAULT_AVATAR, pet: 'secret-crystal-owl' }, T + 50)).rejects.toMatchObject({ status: 400 })
})
