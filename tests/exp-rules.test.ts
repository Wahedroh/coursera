import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { rollCharacter } from '../src/server/points/service'
import { CHARACTERS } from '../src/shared/characters'
import { assignmentExp, examExp, EXP_SOURCE_LABEL, VIDEO_WATCH_RATIO } from '../src/shared/points'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('rollCharacter ไม่ซ้ำจนครบ', () => {
  it('สุ่ม 16 ครั้งได้ครบ 16 ตัวไม่ซ้ำ ไม่ว่าเลขสุ่มเป็นอะไร · ครบแล้วสุ่มได้ทุกตัว', () => {
    for (const seed of [0, 0.5, 0.999]) {
      const owned = new Set<string>()
      for (let i = 0; i < 16; i++) owned.add(rollCharacter(() => (seed + i * 0.137) % 1, owned))
      expect(owned.size).toBe(16)
    }
    const all = new Set(CHARACTERS.map((c) => c.id))
    expect(all.has(rollCharacter(Math.random, all))).toBe(true)
  })
  it('เหลือแต่ตัวตำนาน → ได้ตัวตำนานแน่นอน', () => {
    const owned = new Set(CHARACTERS.filter((c) => c.rarity !== 'legendary').map((c) => c.id))
    expect(rollCharacter(() => 0, owned)).toBe('dragon-gold')
  })
})

it('เปิดไข่ครบ 16 ใบ ได้ตัวละครครบ 16 ตัว (16 เลเวล = 640 EXP)', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  for (let i = 0; i < 64; i++) await postJson('/api/teacher/points', { studentIds: [a.id], delta: 10, reason: 'ตอบคำถาม' }, { cookie })
  const p = await json(await getJson('/api/student/progress', ca))
  expect(p).toMatchObject({ exp: 640, level: 16 })
  const got = []
  for (const e of p.eggs) got.push((await json(await postJson(`/api/student/eggs/${e.id}/open`, {}, { cookie: ca }))).characterId)
  expect(new Set(got).size).toBe(16)
})

it('EXP ของงานตั้งอัตโนมัติ 25 · ครูกำหนดเองได้ (ส่งสายได้ครึ่ง)', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  const base = { instructions: '', attachmentKeys: [], maxScore: 10, submitMode: 'text', classIds: [classId] }
  const auto = (await json(await postJson('/api/teacher/assignments', { ...base, title: 'อัตโนมัติ', dueAt: null }, { cookie }))).ids[0]
  expect((await json(await getJson(`/api/teacher/assignments/${auto}`, cookie))).expReward).toBe(25)
  const big = (await json(await postJson('/api/teacher/assignments', { ...base, title: 'โครงงาน', dueAt: Date.now() - 1000, expReward: 50 }, { cookie }))).ids[0]
  await putJson(`/api/student/assignments/${big}/submission`, { text: 'ส่ง', imageKeys: [], clientRequestId: 'x' }, ca)
  const gb = await json(await getJson(`/api/teacher/classes/${classId}/gradebook`, cookie))
  const sub = gb.students[0].cells[big].submissionId
  await postJson(`/api/teacher/submissions/${sub}/grade`, { score: 9, comment: '', annotatedKeys: [] }, { cookie })
  // สาย · 9/10 → 50 × 0.9 × ½ = 22.5 → 23
  expect((await json(await getJson('/api/student/exp', ca))).exp).toBe(23)
  expect((await postJson('/api/teacher/assignments', { ...base, title: 'เกิน', dueAt: null, expReward: 500 }, { cookie })).status).toBe(400)
})

it('ทบทวนคลิปถึง 90% ได้ +5 EXP คลิปละครั้ง · ดูไม่ถึงไม่ได้ · ห้องอื่นไม่ได้', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const other = (await seedClass(db())).classId
  const a = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  const cb = await studentCookie((await seedStudent(db(), other)).id)
  const { ids } = await json(await postJson('/api/teacher/videos', { title: 'ทบทวนบท 1', description: '', url: 'https://youtu.be/dQw4w9WgXcQ', classIds: [classId] }, { cookie }))
  const v = ids[0]
  expect((await json(await getJson('/api/student/videos', ca)))[0].rewarded).toBe(false)
  expect((await postJson(`/api/student/videos/${v}/watched`, { watchedSeconds: 85, durationSeconds: 100 }, { cookie: ca })).status).toBe(400)
  expect(await json(await postJson(`/api/student/videos/${v}/watched`, { watchedSeconds: 90, durationSeconds: 100 }, { cookie: ca }))).toEqual({ awarded: true, exp: 5 })
  expect(await json(await postJson(`/api/student/videos/${v}/watched`, { watchedSeconds: 100, durationSeconds: 100 }, { cookie: ca }))).toEqual({ awarded: false, exp: 5 })
  expect((await json(await getJson('/api/student/exp', ca))).exp).toBe(5)
  expect((await json(await getJson(`/api/student/videos/${v}`, ca))).rewarded).toBe(true)
  expect((await postJson(`/api/student/videos/${v}/watched`, { watchedSeconds: 100, durationSeconds: 100 }, { cookie: cb })).status).toBe(404)
  const hist = (await json(await getJson('/api/student/progress', ca))).history
  expect(hist[0]).toMatchObject({ delta: 5, reason: 'ทบทวนคลิป: ทบทวนบท 1' })
})

describe('EXP ตามความตั้งใจ', () => {
  it('งาน: EXP ตามสัดส่วนคะแนน ขั้นต่ำ 20% · สายได้ครึ่ง', () => {
    expect(assignmentExp(25, 10, 10, false)).toBe(25)
    expect(assignmentExp(25, 6, 10, false)).toBe(15)
    expect(assignmentExp(25, 0, 10, false)).toBe(5)
    expect(assignmentExp(25, 10, 10, true)).toBe(13)
    expect(assignmentExp(25, 0, 10, true)).toBe(3)
    expect(assignmentExp(25, 3, 0, false)).toBe(25)
  })
  it('สอบ: สอบย่อย 10/5 · กลาง/ปลายภาค 20/10 · หมวดอื่น 0', () => {
    expect(examExp('quiz', 8, 10)).toBe(10)
    expect(examExp('quiz', 7.9, 10)).toBe(5)
    expect(examExp('quiz', 5, 10)).toBe(5)
    expect(examExp('quiz', 4.9, 10)).toBe(0)
    expect(examExp('final', 16, 20)).toBe(20)
    expect(examExp('midterm', 10, 20)).toBe(10)
    expect(examExp('other', 10, 10)).toBe(0)
    expect(examExp('quiz', null, 10)).toBe(0)
    expect(examExp('quiz', 5, 0)).toBe(0)
  })
  it('คลิปต้องดู 90% · มีที่มา EXP "สอบ"', () => {
    expect(VIDEO_WATCH_RATIO).toBe(0.9)
    expect(EXP_SOURCE_LABEL.exam).toBe('สอบ')
  })
})

it('งาน: EXP ตามคะแนน · ตรวจใหม่/สลับตรงเวลา EXP ปรับตาม · ส่งกระดาษ 0 คะแนนได้ขั้นต่ำ', async () => {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const b = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  const cb = await studentCookie(b.id)
  const base = { instructions: '', attachmentKeys: [], maxScore: 10, submitMode: 'text', classIds: [classId], expReward: 25 }
  const id = (await json(await postJson('/api/teacher/assignments', { ...base, title: 'สาย', dueAt: Date.now() - 1000 }, { cookie }))).ids[0]
  await putJson(`/api/student/assignments/${id}/submission`, { text: 'ส่ง', imageKeys: [], clientRequestId: 'x' }, ca)
  const gb = await json(await getJson(`/api/teacher/classes/${classId}/gradebook`, cookie))
  const sub = gb.students.find((x: { cells: Record<string, { submissionId?: string }> }) => x.cells[id]?.submissionId).cells[id].submissionId
  const exp = async (c: string) => (await json(await getJson('/api/student/exp', c))).exp
  await postJson(`/api/teacher/submissions/${sub}/grade`, { score: 6, comment: '', annotatedKeys: [] }, { cookie })
  expect(await exp(ca)).toBe(8) // 25 × 0.6 × ½ = 7.5
  await postJson(`/api/teacher/submissions/${sub}/grade`, { score: 10, comment: '', annotatedKeys: [] }, { cookie })
  expect(await exp(ca)).toBe(13)
  expect((await putJson(`/api/teacher/submissions/${sub}/on-time`, { onTime: true }, cookie)).status).toBe(200)
  expect(await exp(ca)).toBe(25)
  await putJson(`/api/teacher/assignments/${id}/paper/${b.id}`, { score: 0, late: false, comment: '' }, cookie)
  expect(await exp(cb)).toBe(5)
  await putJson(`/api/teacher/assignments/${id}/paper/${b.id}`, { score: 10, late: false, comment: '' }, cookie)
  expect(await exp(cb)).toBe(25)
})

it('งานที่ส่งตรงเวลา ครูส่งกลับให้แก้ แล้วส่งแก้หลังกำหนด → ยังนับตรงเวลา (EXP ไม่ลด)', async () => {
  const { assignments } = await import('../src/server/db/schema')
  const { eq } = await import('drizzle-orm')
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  const base = { instructions: '', attachmentKeys: [], maxScore: 10, submitMode: 'text', classIds: [classId], expReward: 25 }
  const id = (await json(await postJson('/api/teacher/assignments', { ...base, title: 'แก้งาน', dueAt: Date.now() + 86400_000 }, { cookie }))).ids[0]
  await putJson(`/api/student/assignments/${id}/submission`, { text: 'ส่ง', imageKeys: [], clientRequestId: 'r1' }, ca)
  const gb = await json(await getJson(`/api/teacher/classes/${classId}/gradebook`, cookie))
  const sub = gb.students.find((x: { cells: Record<string, { submissionId?: string }> }) => x.cells[id]?.submissionId).cells[id].submissionId
  await postJson(`/api/teacher/submissions/${sub}/grade`, { score: 10, comment: '', annotatedKeys: [] }, { cookie })
  expect((await json(await getJson('/api/student/exp', ca))).exp).toBe(25)
  expect((await postJson(`/api/teacher/submissions/${sub}/return`, { comment: 'แก้ข้อ 2' }, { cookie })).status).toBe(200)
  const { submissions } = await import('../src/server/db/schema')
  const [first] = await db().select().from(submissions).where(eq(submissions.id, sub))
  // กำหนดส่ง = หลังส่งรอบแรกนิดเดียว → ตอนส่งแก้เลยกำหนดแล้ว
  await db().update(assignments).set({ dueAt: first.submittedAt + 1 }).where(eq(assignments.id, id))
  await new Promise((r) => setTimeout(r, 5))
  await putJson(`/api/student/assignments/${id}/submission`, { text: 'ส่งแก้', imageKeys: [], clientRequestId: 'r2' }, ca)
  await postJson(`/api/teacher/submissions/${sub}/grade`, { score: 10, comment: '', annotatedKeys: [] }, { cookie })
  expect((await json(await getJson('/api/student/exp', ca))).exp).toBe(25)
})
