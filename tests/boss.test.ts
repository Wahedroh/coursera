import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { BOSSES, BOSS_HP_PER_STUDENT, bossOf } from '../src/shared/boss'
import { resetDb } from './helpers'

beforeEach(resetDb)
void env

describe('รายชื่อบอส', () => {
  it('6 ตัว ภาพสี่เหลี่ยมและมีสีครบทุกตัวอักษร', () => {
    expect(BOSSES.map((b) => b.id)).toEqual(['slime', 'forget', 'bat', 'robot', 'ghost', 'phone'])
    expect(BOSS_HP_PER_STUDENT).toBe(12)
    for (const b of BOSSES) {
      expect(new Set(b.rows.map((r) => r.length)).size).toBe(1)
      for (const ch of new Set(b.rows.join('').replaceAll('.', ''))) expect(b.palette[ch]).toBeTruthy()
    }
  })
  it('เลือกบอสคงที่ต่อห้อง+สัปดาห์ และหมุนเวียนหลายตัว', () => {
    const W = 7 * 86400_000
    expect(bossOf('c1', 1000).id).toBe(bossOf('c1', 1000).id)
    const seen = new Set(Array.from({ length: 20 }, (_, i) => bossOf('c1', 1000 + i * W).id))
    expect(seen.size).toBeGreaterThanOrEqual(4)
  })
})

import { getDb, newId, now } from '../src/server/db/client'
import { eggs, pointEvents, students } from '../src/server/db/schema'
import { classBoss, claimBoss, studentBosses } from '../src/server/boss/service'
import { petState } from '../src/server/pets/service'
import { weekStartBangkok } from '../src/shared/quests'
import { getJson, json, loginTeacher, postJson, seedClass, seedStudent, studentCookie } from './helpers'
import { eq } from 'drizzle-orm'

const db = () => getDb(env)
const WEEK = 7 * 86400_000
async function exp(studentId: string, delta: number, at: number, source: 'attendance' | 'assignment' | 'wheel' = 'attendance') {
  const id = newId()
  await db().insert(pointEvents).values({ id, studentId, delta, reason: 'x', source, refId: id, createdAt: at })
}
async function room(n: number) {
  const { classId } = await seedClass(db())
  const ids: string[] = []
  for (let i = 0; i < n; i++) ids.push((await seedStudent(db(), classId)).id)
  return { classId, ids }
}

describe('บอสประจำสัปดาห์', () => {
  it('hp and damage (wheel not counted)', async () => {
    const t = now()
    const w = weekStartBangkok(t)
    const { classId, ids } = await room(3)
    for (const s of ids) await exp(s, 5, w + 1000)
    await exp(ids[0], 7, w + 2000, 'wheel')
    await exp(ids[0], 99, w - 1000) // สัปดาห์ก่อน
    const b = (await classBoss(db(), classId, w, ids[0]))!
    expect(b).toMatchObject({ week: w, endsAt: w + WEEK, hp: 36, damage: 15, defeated: false, helpers: 3, notHelped: 0 })
    expect(b.mine).toEqual({ damage: 5, claimed: false, canClaim: false })
    expect(b.top).toHaveLength(3)
    expect(b.top[0].nickname).toBe('ยังไม่ตั้งชื่อเล่น')
  })

  it('defeat and claim gives bond once, only to helpers', async () => {
    const t = now()
    const w = weekStartBangkok(t)
    const { classId, ids } = await room(3)
    await db().insert(eggs).values({ id: newId(), studentId: ids[0], level: 1, characterId: 'owl-green', openedAt: 1, bonusAt: 1, createdAt: 1 })
    await exp(ids[0], 25, w + 1000, 'assignment')
    await exp(ids[1], 25, w + 1000, 'assignment')
    const b = (await classBoss(db(), classId, w, ids[2]))!
    expect(b).toMatchObject({ defeated: true, helpers: 2, notHelped: 1 })
    expect(b.mine).toEqual({ damage: 0, claimed: false, canClaim: false })
    const before = (await petState(db(), ids[0], t)).companion!.bond
    await claimBoss(db(), ids[0], classId, w, t)
    expect((await petState(db(), ids[0], t)).companion!.bond).toBe(before + 20)
    expect((await petState(db(), ids[0], t)).bossWins).toBe(1)
    await expect(claimBoss(db(), ids[0], classId, w, t)).rejects.toMatchObject({ status: 409 })
    await expect(claimBoss(db(), ids[2], classId, w, t)).rejects.toMatchObject({ status: 403 })
    expect((await classBoss(db(), classId, w, ids[0]))!.mine).toEqual({ damage: 25, claimed: true, canClaim: false })
  })

  it('last week can still be claimed, older weeks cannot', async () => {
    const t = now()
    const w = weekStartBangkok(t)
    const { classId, ids } = await room(1)
    await exp(ids[0], 20, w - WEEK + 1000)
    await exp(ids[0], 20, w - 2 * WEEK + 1000)
    const { current, previous } = await studentBosses(db(), ids[0], classId, t)
    expect(current).toMatchObject({ defeated: false, damage: 0 })
    expect(previous).toMatchObject({ week: w - WEEK, defeated: true })
    expect(previous!.mine!.canClaim).toBe(true)
    await claimBoss(db(), ids[0], classId, w - WEEK, t)
    expect((await studentBosses(db(), ids[0], classId, t)).previous).toBeNull()
    await expect(claimBoss(db(), ids[0], classId, w - 2 * WEEK, t)).rejects.toMatchObject({ status: 400 })
  })

  it('alive boss cannot be claimed', async () => {
    const t = now()
    const w = weekStartBangkok(t)
    const { classId, ids } = await room(2)
    await exp(ids[0], 5, w + 1000)
    await expect(claimBoss(db(), ids[0], classId, w, t)).rejects.toMatchObject({ status: 409 })
  })

  it('no boss without real students (test account and inactive excluded)', async () => {
    const w = weekStartBangkok(now())
    const { classId } = await seedClass(db())
    const tst = await seedStudent(db(), classId, { zipgradeId: '99999' })
    const gone = await seedStudent(db(), classId)
    await db().update(students).set({ active: false }).where(eq(students.id, gone.id))
    await exp(tst.id, 50, w + 1000)
    expect(await classBoss(db(), classId, w, null)).toBeNull()
    const real = await seedStudent(db(), classId)
    const b = (await classBoss(db(), classId, w, tst.id))!
    expect(b).toMatchObject({ hp: 12, damage: 0, helpers: 0, notHelped: 1, top: [] })
    expect(b.mine).toMatchObject({ damage: 0, canClaim: false })
    void real
  })

  it('routes: student boss + claim, teacher view hides mine', async () => {
    const t = now()
    const w = weekStartBangkok(t)
    const { classId, ids } = await room(1)
    await exp(ids[0], 20, w + 1000)
    const c = await studentCookie(ids[0])
    const r = await json(await getJson('/api/student/boss', c))
    expect(r.current).toMatchObject({ defeated: true, mine: { canClaim: true } })
    expect((await postJson('/api/student/boss/claim', { week: w }, { cookie: c })).status).toBe(200)
    expect((await postJson('/api/student/boss/claim', { week: w }, { cookie: c })).status).toBe(409)
    const tc = await loginTeacher()
    const tb = await json(await getJson(`/api/teacher/classes/${classId}/boss`, tc))
    expect(tb).toMatchObject({ hp: 12, damage: 20, defeated: true, mine: null })
  })
})
