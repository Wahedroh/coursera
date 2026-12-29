import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { todayBangkok } from '../src/shared/attendance'
import { autoPoints, examSetInputSchema, totalMakeup, type WrittenQuestion } from '../src/shared/makeupExam'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie, TINY_JPEG } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
const DEV = 'device-aaaaaaaa'
const FILL: WrittenQuestion = { q: 'หาแรงลัพธ์', points: 2, work: false, fill: { answer: '5', unit: 'N' } }
const BOTH: WrittenQuestion = { q: 'หางาน แสดงวิธีทำ', points: 4, work: true, fill: { answer: '\\frac{1}{2}' } }
const WORK: WrittenQuestion = { q: 'พิสูจน์', points: 4, work: true }

describe('คิดคะแนน', () => {
  it('ปรนัย + อัตนัย เทียบเป็นคะแนนเต็มของรายการสอบ แล้วคิดเพดาน', () => {
    const base = { choices: 10, choicePoints: 1, written: [BOTH, WORK, FILL], maxScore: 20, capPct: 100 }
    // ชุดเต็ม 20 = รายการสอบเต็ม 20 → ไม่ต้องเทียบ
    expect(totalMakeup({ ...base, correct: 8, given: [2.5, 4, 0] })).toEqual({ got: 14.5, full: 20, raw: 14.5, capped: 14.5 })
    expect(totalMakeup({ ...base, correct: 10, given: [4, 4, 2], maxScore: 10, capPct: 80 })).toEqual({ got: 20, full: 20, raw: 10, capped: 8 })
    // ไม่มีปรนัย · ไม่มีอัตนัย (คะแนนต่อข้อไม่มีผล)
    expect(totalMakeup({ ...base, choices: 0, correct: 0, given: [4, 0, 1] }).raw).toBe(10)
    expect(totalMakeup({ ...base, choicePoints: 3, written: [], correct: 5, given: [] }).raw).toBe(10)
  })
  it('ระบบให้คะแนนเองเฉพาะข้อที่มีแต่คำตอบสุดท้าย', () => {
    expect(autoPoints(FILL, '5')).toBe(2)
    expect(autoPoints(FILL, '5 N')).toBe(2)
    expect(autoPoints(FILL, '6')).toBe(0)
    expect(autoPoints(FILL, '')).toBe(0)
    expect(autoPoints(BOTH, '0.5')).toBeNull()
  })
  it('ชุดข้อสอบ: ข้ออัตนัยต้องมีคำตอบสุดท้ายหรือรูปวิธีทำ · ชุดว่างไม่ได้ · ชุดเดิมที่ไม่มีอัตนัยยังใช้ได้', () => {
    const set = (x: object) => examSetInputSchema.safeParse({ kind: 'pages', title: 'ก', pageKeys: ['exam/a.jpg'], choiceCount: 4, answers: [], ...x }).success
    expect(set({ answers: [0, 1] })).toBe(true)
    expect(set({})).toBe(false)
    expect(set({ written: [{ points: 2, work: true }] })).toBe(true)
    expect(set({ written: [{ points: 2, work: false }] })).toBe(false)
    expect(set({ written: [{ points: 2, work: false, fill: { answer: 'อ่านไม่ออก' } }] })).toBe(false)
    // พิมพ์ในระบบ: ต้องมีโจทย์
    expect(examSetInputSchema.safeParse({ kind: 'typed', title: 'ก', questions: [], written: [{ points: 2, work: true }] }).success).toBe(false)
  })
})

async function api(method: string, path: string, cookie: string, body?: unknown, headers: Record<string, string> = {}) {
  const { SELF } = await import('cloudflare:test')
  const raw = body instanceof Uint8Array || body instanceof ArrayBuffer
  return SELF.fetch(`http://x${path}`, { method, headers: { 'content-type': raw ? 'image/jpeg' : 'application/json', cookie, 'x-exam-device': DEV, ...headers }, body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body) })
}
async function start(set: object, maxScore = 20, capPct = 100) {
  const teacher = await loginTeacher()
  const { classId } = await seedClass(db(), { name: 'ห้องอัตนัย ชั้น 4' })
  const s = await seedStudent(db(), classId, { zipgradeId: '33' })
  const other = await seedStudent(db(), classId)
  const { ids } = await json(await postJson('/api/teacher/score-items', { title: 'สอบกลางภาค', category: 'quiz', maxScore, takenOn: todayBangkok(), makeupDays: 14, classIds: [classId] }, { cookie: teacher }))
  await putJson(`/api/teacher/score-items/${ids[0]}/published`, { published: true }, teacher)
  const made = await postJson('/api/teacher/exam-sets', { title: 'ชุดอัตนัย', ...set }, { cookie: teacher })
  expect(made.status).toBe(201)
  const { id: setId } = await json(made)
  const { id, code } = await json(await postJson('/api/teacher/makeup-exams', { scoreItemId: ids[0], studentId: s.id, mode: 'online', opensAt: Date.now() - 60_000, closesAt: Date.now() + 3600_000, durationMin: 30, capPct, examSetId: setId, shuffle: true, proctor: false }, { cookie: teacher }))
  const sc = await studentCookie(s.id)
  const before = (await json(await getJson('/api/student/makeups', sc)))[0].request
  const paper = await json(await postJson(`/api/student/makeups/${id}/start`, { code, deviceId: DEV }, { cookie: sc }))
  return { teacher, sc, oc: await studentCookie(other.id), id, setId, itemId: ids[0], paper, before, studentId: s.id }
}
const detail = async (x: { id: string; teacher: string }) => json(await getJson(`/api/teacher/makeup-exams/${x.id}`, x.teacher))

it('ปรนัย + อัตนัย: ไม่ส่งเฉลยให้นักเรียน · พิมพ์คำตอบ · ส่ง/ลบรูปวิธีทำ · ครูให้คะแนนรายข้อ', async () => {
  const x = await start({ kind: 'pages', pageKeys: ['exam/a.jpg'], choiceCount: 4, answers: [0, 1], choicePoints: 5, written: [FILL, BOTH, WORK] })
  expect(x.before.work).toBe(2)
  expect(x.paper.count).toBe(2)
  expect(x.paper.written).toEqual([
    { q: 'หาแรงลัพธ์', points: 2, work: false, fill: { unit: 'N' } },
    { q: 'หางาน แสดงวิธีทำ', points: 4, work: true, fill: {} },
    { q: 'พิสูจน์', points: 4, work: true },
  ])
  expect(JSON.stringify(x.paper)).not.toContain('frac')

  expect((await api('PUT', `/api/student/makeups/${x.id}/answers`, x.sc, { answers: [0, 2], texts: ['5'] })).status).toBe(400)
  expect((await api('PUT', `/api/student/makeups/${x.id}/answers`, x.sc, { answers: [0, 2], texts: ['5', '0.5', ''] })).status).toBe(200)
  // ส่งแต่ปรนัย (หน้าเว็บรุ่นเก่า) ต้องไม่ล้างคำตอบอัตนัย
  expect((await api('PUT', `/api/student/makeups/${x.id}/answers`, x.sc, { answers: [0, 2] })).status).toBe(200)

  const up = (q: number, cookie = x.sc, headers = {}) => api('POST', `/api/student/makeups/${x.id}/work?q=${q}`, cookie, TINY_JPEG, headers)
  expect((await up(0)).status).toBe(400) // ข้อที่มีแต่คำตอบสุดท้าย
  expect((await up(9)).status).toBe(400)
  expect((await up(1, x.oc)).status).toBe(404)
  expect((await up(1, x.sc, { 'x-exam-device': 'device-bbbbbbbb' })).status).toBe(403)
  const { key: k1 } = await json(await up(1))
  const { key: k2 } = await json(await up(1))
  await up(1)
  await up(1)
  expect((await up(1)).status).toBe(409) // เกิน 4 รูป
  expect((await api('DELETE', `/api/student/makeups/${x.id}/work?key=${encodeURIComponent(k2)}`, x.sc)).status).toBe(200)
  await up(2)
  const again = await json(await api('GET', `/api/student/makeups/${x.id}/exam`, x.sc))
  expect(again.texts).toEqual(['5', '0.5', ''])
  expect(again.work.map((w: string[]) => w.length)).toEqual([0, 3, 1])
  expect(again.work[1]).toContain(k1)
  // เปิดรูปได้เฉพาะเจ้าของกับครู · รูปที่ลบแล้วไม่มี
  expect((await getJson(`/api/files/${k1}`, x.sc)).status).toBe(200)
  expect((await getJson(`/api/files/${k1}`, x.teacher)).status).toBe(200)
  expect((await getJson(`/api/files/${k1}`, x.oc)).status).toBe(404)
  expect((await getJson(`/api/files/${k2}`, x.teacher)).status).toBe(404)

  expect((await api('POST', `/api/student/makeups/${x.id}/submit`, x.sc, {})).status).toBe(200)
  expect((await up(2)).status).toBe(409)
  const d = await detail(x)
  // ยังไม่ให้คะแนนวิธีทำ = ไม่มีคะแนนอัตโนมัติ
  expect(d.autoScore).toBeNull()
  expect(d.written.map((w: { photos: string[] }) => ({ ...w, photos: w.photos.length }))).toEqual([
    { text: '5', right: true, photos: 0, points: 2 },
    { text: '0.5', right: true, photos: 3, points: null },
    { text: '', right: null, photos: 1, points: null },
  ])
  const grade = (body: object) => putJson(`/api/teacher/makeup-exams/${x.id}/grade`, { note: '', ...body }, x.teacher)
  expect((await grade({ score: 12, points: [2, 5, 1] })).status).toBe(400) // เกินคะแนนเต็มของข้อ
  expect((await grade({ score: 12, points: [2, 3] })).status).toBe(400)
  expect((await grade({ score: 12, points: [2, 3.5, 1.5] })).status).toBe(200)
  const after = await detail(x)
  expect(after.written.map((w: { points: number }) => w.points)).toEqual([2, 3.5, 1.5])
  expect(after.finalScore).toBe(12)

  // ลบรายการสอบ: แถวรูปวิธีทำหายไปด้วย
  const { SELF } = await import('cloudflare:test')
  expect((await SELF.fetch(`http://x/api/teacher/score-items/${x.itemId}`, { method: 'DELETE', headers: { cookie: x.teacher } })).status).toBe(200)
  expect((await env.DB.prepare('SELECT count(*) AS n FROM makeup_work').first<{ n: number }>())!.n).toBe(0)
})

it('ปรนัยมีเฉลย + อัตนัยแบบคำตอบสุดท้ายล้วน: ระบบรวมคะแนนให้ทันทีที่ส่ง (คิดเพดานแล้ว)', async () => {
  const x = await start({ kind: 'typed', questions: [{ q: '1+1', choices: ['1', '2'], answer: 1 }], choicePoints: 2, written: [FILL] }, 10, 80)
  const right = x.paper.questions[0].choices.indexOf('2')
  await api('PUT', `/api/student/makeups/${x.id}/answers`, x.sc, { answers: [right], texts: ['4'] })
  await api('POST', `/api/student/makeups/${x.id}/submit`, x.sc, {})
  expect((await detail(x)).autoScore).toBe(5) // 2 จาก 4 คะแนน → 5/10
  await putJson(`/api/teacher/makeup-exams/${x.id}/grade`, { score: 5, note: '', points: [0] }, x.teacher)
})

it('ZipGrade + อัตนัย: ครูกรอกจำนวนข้อที่ถูก · อัตนัยล้วนไม่มีปรนัยก็สอบได้', async () => {
  const x = await start({ kind: 'pages', pageKeys: ['exam/a.jpg'], choiceCount: 4, answers: [-1, -1, -1], written: [FILL] })
  await api('PUT', `/api/student/makeups/${x.id}/answers`, x.sc, { answers: [0, 1, 2], texts: ['5'] })
  await api('POST', `/api/student/makeups/${x.id}/submit`, x.sc, {})
  const d = await detail(x)
  expect(d.autoScore).toBeNull()
  expect(d.graded).toBeNull()
  const grade = (choiceCorrect: number) => putJson(`/api/teacher/makeup-exams/${x.id}/grade`, { score: 8, note: '', points: [2], choiceCorrect }, x.teacher)
  expect((await grade(4)).status).toBe(400)
  expect((await grade(2)).status).toBe(200)
  expect((await detail(x)).choiceCorrect).toBe(2)
})

it('อัตนัยล้วน (คำตอบสุดท้าย): เริ่มสอบได้ และระบบตรวจให้', async () => {
  const x = await start({ kind: 'pages', pageKeys: ['exam/a.jpg'], choiceCount: 4, answers: [], written: [FILL, FILL] })
  expect(x.paper.answers).toEqual([])
  await api('PUT', `/api/student/makeups/${x.id}/answers`, x.sc, { answers: [], texts: ['5', '1'] })
  await api('POST', `/api/student/makeups/${x.id}/submit`, x.sc, {})
  expect((await detail(x)).autoScore).toBe(10)
  const list = await json(await getJson('/api/teacher/exam-sets', x.teacher))
  expect(list[0]).toMatchObject({ count: 0, written: 2 })
})
