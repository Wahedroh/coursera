import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { secretPets } from '../src/shared/eggItems'
import { getJson, json, loginTeacher, postJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

it('ครูดูรายละเอียดนักเรียนรายคน: EXP/เลเวล · ไข่ (เปิดแล้ว/ยังไม่เปิด/รอรับ) · สัตว์คู่ใจ · ที่มา EXP · ไม่สร้างไข่ให้เอง', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db(), { name: 'ห้องโปรไฟล์ ชั้น 2' })
  const s = await seedStudent(db(), classId, { firstName: 'ดาว', lastName: 'ดี' })
  for (let i = 0; i < 9; i++) await postJson('/api/teacher/points', { studentIds: [s.id], delta: 10, reason: 'ตอบคำถาม' }, { cookie })

  // ยังไม่เคยเปิดแอป → ยังไม่มีไข่ แต่รอรับ 2 ใบ
  const p0 = await json(await getJson(`/api/teacher/students/${s.id}/profile`, cookie))
  expect(p0).toMatchObject({ exp: 90, level: 2, nextLevelAt: 120, eggs: [], eggsOwed: 2, pet: null, student: { name: 'เด็กหญิงดาว ดี', className: 'ห้องโปรไฟล์ ชั้น 2', lastSeenAt: null } })
  expect(p0.expBySource).toEqual([{ source: 'manual', n: 9, exp: 90 }])
  // ครูดูไม่ทำให้เกิดไข่
  expect((await json(await getJson(`/api/teacher/students/${s.id}/profile`, cookie))).eggs).toEqual([])

  // นักเรียนเปิดแอป → ได้ไข่ 2 ใบ · เปิด 1 ใบ
  const sc = await studentCookie(s.id)
  const prog = await json(await getJson('/api/student/progress', sc))
  expect(prog.eggs).toHaveLength(2)
  const { characterId, bonus } = await json(await postJson(`/api/student/eggs/${prog.eggs[0].id}/open`, {}, { cookie: sc }))

  const p = await json(await getJson(`/api/teacher/students/${s.id}/profile`, cookie))
  expect(p.eggsOwed).toBe(0)
  expect(p.eggs).toHaveLength(2)
  expect(p.eggs.filter((e: { openedAt: number | null }) => e.openedAt)).toEqual([expect.objectContaining({ level: 1, characterId })])
  // ของแถมสุ่ม: บางครั้งได้ตัวละครลึกลับ ซึ่งนับเป็นสัตว์ที่มีด้วย (ต่อท้าย)
  expect(p.pets).toEqual([characterId, ...secretPets(bonus ? [bonus] : [])])
  expect(p.pet).toBe(characterId)
  expect(p.attendance).toMatchObject({ records: 0, pct: null })
  expect(p.assignments).toMatchObject({ due: 0, done: 0, missing: [] })
})

it('ไม่พบนักเรียน → 404 · ต้องเป็นครู', async () => {
  const cookie = await loginTeacher()
  expect((await getJson('/api/teacher/students/nope/profile', cookie)).status).toBe(404)
  const { classId } = await seedClass(db())
  const s = await seedStudent(db(), classId)
  expect((await getJson(`/api/teacher/students/${s.id}/profile`, await studentCookie(s.id))).status).toBe(401)
})
