import { env } from 'cloudflare:test'
import { like } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { startGame } from '../src/server/cardgame/service'
import { getDb } from '../src/server/db/client'
import { attendanceDays, pointEvents, scoreItems } from '../src/server/db/schema'
import { answerFromAngle, cardPayload, DEVICE_GAME_WINDOW_MS, parseCard } from '../src/shared/cardgame'
import { todayBangkok } from '../src/shared/attendance'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie, TINY_JPEG, uploadFile } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
const QUIZ = {
  title: 'กฎของนิวตัน',
  questions: [
    { q: 'แรงลัพธ์ศูนย์ วัตถุจะ?', choices: ['คงสภาพ', 'เร่ง', 'ช้าลง', 'วน'], answer: 0 },
    { q: 'F = ?', choices: ['ma', 'mv'], answer: 0 },
    { q: 'หน่วยของแรง', choices: ['จูล', 'นิวตัน', 'วัตต์'], answer: 1 },
  ],
}

describe('การ์ดและการหมุน', () => {
  it('payload และการอ่าน', () => {
    expect(cardPayload('34101')).toBe('CC:34101')
    expect(parseCard('CC:34101')).toBe('34101')
    expect(parseCard('https://evil.example')).toBeNull()
    expect(parseCard('CC:')).toBeNull()
  })
  it('มุมขอบบน QR → คำตอบ: ตั้งตรง A · ขอบขวาขึ้น B · กลับหัว C · ขอบซ้ายขึ้น D · เอียงเล็กน้อยยังอ่านถูก', () => {
    expect([0, -90, 180, 90].map(answerFromAngle)).toEqual([0, 1, 2, 3])
    expect([30, -30, -60, -120, 170, -170, 60, 120, 270, -270].map(answerFromAngle)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 1, 3])
  })
})

async function setup() {
  const teacher = await loginTeacher()
  const { classId } = await seedClass(db(), { name: 'ม.5/1' })
  const st = [
    await seedStudent(db(), classId, { firstName: 'ฟ้าใส', zipgradeId: '34101', sortOrder: 1 }),
    await seedStudent(db(), classId, { firstName: 'ภูมิ', zipgradeId: '34102', sortOrder: 2 }),
    await seedStudent(db(), classId, { firstName: 'ขาด', zipgradeId: '34103', sortOrder: 3 }),
  ]
  const other = await seedClass(db(), { name: 'ม.5/2' })
  await seedStudent(db(), other.classId, { zipgradeId: '99999' })
  const { id: quizId } = await json(await postJson('/api/teacher/card-quizzes', QUIZ, { cookie: teacher }))
  return { teacher, classId, st, quizId }
}

describe('ชุดคำถาม', () => {
  it('สร้าง/แก้/ลบ · ตรวจรูปแบบ · ลบชุดที่เคยเล่นไม่ได้', async () => {
    const { teacher, classId, quizId } = await setup()
    expect(await json(await getJson('/api/teacher/card-quizzes', teacher))).toMatchObject([{ id: quizId, title: 'กฎของนิวตัน', count: 3 }])
    expect((await putJson(`/api/teacher/card-quizzes/${quizId}`, { ...QUIZ, title: 'นิวตัน (แก้)' }, teacher)).status).toBe(200)
    expect((await postJson('/api/teacher/card-quizzes', { title: 'ว่าง', questions: [] }, { cookie: teacher })).status).toBe(400)
    expect((await postJson('/api/teacher/card-quizzes', { title: 'ผิด', questions: [{ q: 'x', choices: ['a', 'b'], answer: 3 }] }, { cookie: teacher })).status).toBe(400)
    await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher })
    expect((await del(`/api/teacher/card-quizzes/${quizId}`, teacher)).status).toBe(409)
    const { id: q2 } = await json(await postJson('/api/teacher/card-quizzes', QUIZ, { cookie: teacher }))
    expect((await del(`/api/teacher/card-quizzes/${q2}`, teacher)).status).toBe(200)
    expect((await getJson('/api/teacher/card-quizzes', await studentCookie((await seedStudent(db(), classId)).id))).status).toBe(401)
  })

  it('การ์ดของห้องสำหรับพิมพ์: เลขที่เรียงตามลำดับในห้อง', async () => {
    const { teacher, classId } = await setup()
    const c = await json(await getJson(`/api/teacher/classes/${classId}/cards`, teacher))
    expect(c.students.map((s: { no: number; zipgradeId: string }) => [s.no, s.zipgradeId])).toEqual([
      [1, '34101'],
      [2, '34102'],
      [3, '34103'],
    ])
  })
})

describe('เล่นเกม', () => {
  it('สแกน → เฉลย (ล็อก) → ข้อถัดไป → จบเกม: EXP · คะแนนเก็บ · เช็กชื่อ', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย (ข้ามนับถอยหลัง)
    const scan = (qIndex: number, scans: { zipgradeId: string; answer: number }[]) => postJson(`/api/teacher/card-games/${id}/scans`, { qIndex, scans }, { cookie: teacher })

    // ข้อ 1: ฟ้าใสสแกนผิดก่อนแล้วเปลี่ยนเป็นถูก · การ์ดห้องอื่นข้ามไป
    expect(await json(await scan(0, [{ zipgradeId: '34101', answer: 1 }, { zipgradeId: '99999', answer: 0 }]))).toEqual({ accepted: 1, unknown: ['99999'], locked: false })
    await scan(0, [{ zipgradeId: '34101', answer: 0 }, { zipgradeId: '34102', answer: 2 }])
    let s = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s).toMatchObject({ current: 0, revealed: false, ended: false, quizTitle: 'กฎของนิวตัน' })
    expect(s.answers).toEqual({ [st[0].id]: 0, [st[1].id]: 2 })
    await postJson(`/api/teacher/card-games/${id}/reveal`, {}, { cookie: teacher })
    expect(await json(await scan(0, [{ zipgradeId: '34102', answer: 0 }]))).toMatchObject({ accepted: 0, locked: true })

    // ข้อ 2 (มี 2 ตัวเลือก): ด้าน C/D ไม่นับ
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 1 }, { cookie: teacher })
    expect(await json(await scan(1, [{ zipgradeId: '34101', answer: 0 }, { zipgradeId: '34102', answer: 3 }]))).toMatchObject({ accepted: 1 })
    // สแกนข้อเก่าที่ไม่ใช่ข้อปัจจุบัน = ไม่รับ
    expect(await json(await scan(0, [{ zipgradeId: '34102', answer: 0 }]))).toMatchObject({ locked: true })
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 2 }, { cookie: teacher })
    await scan(2, [{ zipgradeId: '34101', answer: 1 }, { zipgradeId: '34102', answer: 1 }])
    s = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s.roster.map((r: { no: number; name: string }) => [r.no, r.name.split(' ')[0]])).toEqual([
      [1, 'ฟ้าใส'],
      [2, 'ภูมิ'],
      [3, 'ขาด'],
    ])
    expect((await postJson(`/api/teacher/card-games/${id}/goto`, { index: 3 }, { cookie: teacher })).status).toBe(400)

    const r = await json(await postJson(`/api/teacher/card-games/${id}/end`, { saveScore: true, attendance: true }, { cookie: teacher }))
    expect(r.total).toBe(3)
    expect(r.players.map((p: { name: string; correct: number; answered: number; exp: number }) => [p.name.split(' ')[0], p.correct, p.answered, p.exp])).toEqual([
      ['ฟ้าใส', 3, 3, 6],
      ['ภูมิ', 1, 2, 4],
      ['ขาด', 0, 0, 0],
    ])
    expect(r.perQuestion[0]).toEqual({ counts: [1, 0, 1, 0], correct: 1, answered: 2 })
    expect(r.saved.scoreItemId).toBeTruthy()
    expect((await postJson(`/api/teacher/card-games/${id}/end`, {}, { cookie: teacher })).status).toBe(409)
    expect((await scan(2, [{ zipgradeId: '34103', answer: 1 }])).status).toBe(409)

    // EXP ครั้งเดียว
    expect((await json(await getJson('/api/student/exp', await studentCookie(st[0].id)))).exp).toBe(6 + 5) // + มาเรียน 5
    expect((await json(await getJson('/api/student/exp', await studentCookie(st[2].id)))).exp).toBe(0)
    // คะแนนเก็บ
    const sheet = await json(await getJson(`/api/teacher/score-items/${r.saved.scoreItemId}`, teacher))
    expect(sheet.item).toMatchObject({ title: 'เกมการ์ด: กฎของนิวตัน', maxScore: 3, category: 'other' })
    const byId = Object.fromEntries(sheet.students.map((x: { id: string; score: number | null; absent: boolean }) => [x.id, [x.score, x.absent]]))
    expect(byId[st[0].id]).toEqual([3, false])
    expect(byId[st[2].id]).toEqual([null, true])
    // เกมการ์ดไม่ใช่ข้อสอบ: ไม่เปิดสอบย้อนหลัง · ไม่โผล่ในรายการสอบย้อนหลัง · เก่าแค่ไหนก็ไม่ถูกให้ 0
    expect(sheet.item.makeupDays).toBe(0)
    await putJson(`/api/teacher/score-items/${r.saved.scoreItemId}/published`, { published: true }, teacher)
    await env.DB.prepare("UPDATE score_items SET taken_on = '2020-01-01' WHERE id = ?").bind(r.saved.scoreItemId).run()
    const mk = await json(await getJson('/api/teacher/makeup-exams', teacher))
    expect(mk.absent.filter((a: { item: { id: string } }) => a.item.id === r.saved.scoreItemId)).toEqual([])
    expect(await json(await getJson('/api/student/makeups', await studentCookie(st[2].id)))).toEqual([])
    const after = await json(await getJson(`/api/teacher/score-items/${r.saved.scoreItemId}`, teacher))
    expect(after.students.find((x: { id: string }) => x.id === st[2].id)).toMatchObject({ score: null, absent: true })
    // เช็กชื่อ: เล่น = มา · ไม่เล่น = ขาด (วันใหม่)
    const day = await json(await getJson(`/api/teacher/classes/${classId}/attendance?date=${todayBangkok()}`, teacher))
    expect(Object.fromEntries(day.records.map((x: { studentId: string; status: string }) => [x.studentId, x.status]))).toEqual({ [st[0].id]: 'present', [st[1].id]: 'present', [st[2].id]: 'absent' })
  })

  it('เช็กชื่อในวันที่ครูเช็กไว้แล้ว: ไม่แตะคนที่ไม่ได้เล่น · คนที่เล่นเป็นมา', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const { day } = await json(await postJson(`/api/teacher/classes/${classId}/attendance`, { date: todayBangkok() }, { cookie: teacher }))
    await putJson(`/api/teacher/attendance/${day.id}/records/${st[0].id}`, { status: 'absent' }, teacher)
    await putJson(`/api/teacher/attendance/${day.id}/records/${st[2].id}`, { status: 'sick' }, teacher)
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย (ข้ามนับถอยหลัง)
    await postJson(`/api/teacher/card-games/${id}/scans`, { qIndex: 0, scans: [{ zipgradeId: '34101', answer: 0 }] }, { cookie: teacher })
    await postJson(`/api/teacher/card-games/${id}/end`, { attendance: true }, { cookie: teacher })
    const d = await json(await getJson(`/api/teacher/classes/${classId}/attendance?date=${todayBangkok()}`, teacher))
    expect(Object.fromEntries(d.records.map((x: { studentId: string; status: string }) => [x.studentId, x.status]))).toEqual({ [st[0].id]: 'present', [st[1].id]: 'present', [st[2].id]: 'sick' })
  })
})

describe('รูปโจทย์', () => {
  it('ครูอัปโหลดรูปโจทย์ได้ (นักเรียนไม่ได้) · โจทย์เป็นรูปอย่างเดียว ตัวเลือกว่างได้ · รูปไม่ถูกลบเป็นไฟล์ค้าง', async () => {
    const { teacher, classId } = await setup()
    const sc = await studentCookie((await seedStudent(db(), classId)).id)
    expect((await uploadFile('kind=quiz', TINY_JPEG, 'image/jpeg', sc)).status).toBe(401)
    const { key } = await json(await uploadFile('kind=quiz', TINY_JPEG, 'image/jpeg', teacher))
    expect(key).toMatch(/^quiz\/.+\.jpg$/)
    const res = await postJson('/api/teacher/card-quizzes', { title: 'จากหนังสือ', questions: [{ q: '', image: key, choices: ['', '', '', ''], answer: 2 }] }, { cookie: teacher })
    expect(res.status).toBe(200)
    const { id } = await json(res)
    expect((await json(await getJson(`/api/teacher/card-quizzes/${id}`, teacher))).questions[0]).toMatchObject({ image: key, answer: 2 })
    // ไม่มีทั้งข้อความและรูป / ไม่มีรูปแต่ตัวเลือกว่าง / key แปลกปลอม
    const bad = (q: unknown) => postJson('/api/teacher/card-quizzes', { title: 'x', questions: [q] }, { cookie: teacher })
    expect((await bad({ q: '', choices: ['ก', 'ข'], answer: 0 })).status).toBe(400)
    expect((await bad({ q: 'ข้อ', choices: ['', ''], answer: 0 })).status).toBe(400)
    expect((await bad({ q: 'ข้อ', image: 'sub/x/y.jpg', choices: ['ก', 'ข'], answer: 0 })).status).toBe(400)
    // ลบไฟล์ค้าง: รูปโจทย์ที่ใช้อยู่ยังอยู่
    const { purgeOrphans } = await import('../src/server/storage/service')
    await purgeOrphans(db(), env.BUCKET, Date.now() + 3 * 86400_000)
    expect(await env.BUCKET.get(key)).not.toBeNull()
    expect((await getJson(`/api/files/${key}`, teacher)).status).toBe(200)
  })
})

describe('ลบเกม', () => {
  it('ลบเกมที่เล่นแล้ว: คำตอบ EXP และคะแนนเก็บหายไป · ชุดคำถามลบได้อีกครั้ง', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย (ข้ามนับถอยหลัง)
    await postJson(`/api/teacher/card-games/${id}/scans`, { qIndex: 0, scans: [{ zipgradeId: '34101', answer: 0 }] }, { cookie: teacher })
    const r = await json(await postJson(`/api/teacher/card-games/${id}/end`, { saveScore: true }, { cookie: teacher }))
    const sc = await studentCookie(st[0].id)
    expect((await json(await getJson('/api/student/exp', sc))).exp).toBe(4)
    expect(await json(await del(`/api/teacher/card-games/${id}`, teacher))).toEqual({ removedExp: 1, removedScoreItem: true })
    expect((await json(await getJson('/api/student/exp', sc))).exp).toBe(0)
    expect((await getJson(`/api/teacher/score-items/${r.saved.scoreItemId}`, teacher)).status).toBe(404)
    expect((await getJson(`/api/teacher/card-games/${id}`, teacher)).status).toBe(404)
    expect(await json(await getJson('/api/teacher/card-games', teacher))).toEqual([])
    expect((await del(`/api/teacher/card-games/${id}`, teacher)).status).toBe(404)
    expect((await del(`/api/teacher/card-quizzes/${quizId}`, teacher)).status).toBe(200)
  })
})

describe('ตั้งเวลารายข้อ', () => {
  it('นับถอยหลังจากเริ่มข้อ · หมดเวลา (+2 วินาที) ไม่รับคำตอบ · ข้อไม่ตั้งเวลา = ไม่จำกัด · ข้อถัดไปเริ่มนับใหม่', async () => {
    const { recordScans, gameState } = await import('../src/server/cardgame/service')
    const teacher = await loginTeacher()
    const { classId } = await seedClass(db())
    await seedStudent(db(), classId, { zipgradeId: '501' })
    const quiz = { title: 'จับเวลา', questions: [{ q: 'ข้อ 1', choices: ['ก', 'ข'], answer: 0, seconds: 20 }, { q: 'ข้อ 2', choices: ['ก', 'ข'], answer: 1 }] }
    expect((await postJson('/api/teacher/card-quizzes', { ...quiz, questions: [{ ...quiz.questions[0], seconds: 999 }] }, { cookie: teacher })).status).toBe(400)
    const { id: quizId } = await json(await postJson('/api/teacher/card-quizzes', quiz, { cookie: teacher }))
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย (ข้ามนับถอยหลัง)
    const s0 = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s0.remainingMs).toBeGreaterThan(18_000)
    expect(s0.remainingMs).toBeLessThanOrEqual(20_000)
    const t0 = Date.now()
    expect((await gameState(db(), id, t0 + 21_000)).remainingMs).toBe(0)
    expect(await recordScans(db(), id, 0, [{ zipgradeId: '501', answer: 0 }], t0 + 21_000)).toMatchObject({ accepted: 1 }) // ยังอยู่ในเวลาเผื่อ
    expect(await recordScans(db(), id, 0, [{ zipgradeId: '501', answer: 1 }], t0 + 25_000)).toMatchObject({ accepted: 0, locked: true })
    expect((await gameState(db(), id)).answers).toEqual({ [Object.keys((await gameState(db(), id)).answers)[0]]: 0 })
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 1 }, { cookie: teacher })
    expect((await json(await getJson(`/api/teacher/card-games/${id}`, teacher))).remainingMs).toBeNull()
    expect(await recordScans(db(), id, 1, [{ zipgradeId: '501', answer: 1 }], t0 + 10 * 60_000)).toMatchObject({ accepted: 1 })
  })
})

describe('ตอบในเครื่องตัวเอง (iPad/มือถือ)', () => {
  it('เริ่มเกมใหม่: เกมที่ลืมกดจบของห้องเดียวกันจบเอง · ได้ EXP ข้อที่ตอบแล้ว ไม่บันทึกคะแนนเก็บ/เช็กชื่อ · ไม่แตะห้องอื่นและเกมค้างเก่ากว่า 3 ชม.', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const fa = await studentCookie(st[0].id)
    const other = (await seedClass(db(), { name: 'ห้องอื่น' })).classId
    const start = async (c: string) => (await json(await postJson('/api/teacher/card-games', { quizId, classId: c }, { cookie: teacher }))).id as string
    const ended = async (id: string) => (await json(await getJson(`/api/teacher/card-games/${id}`, teacher))).ended as boolean

    const ancient = await startGame(db(), quizId, classId, Date.now() - DEVICE_GAME_WINDOW_MS - 60_000)
    const elsewhere = await start(other)
    const old = await start(classId)
    await postJson(`/api/teacher/card-games/${old}/goto`, { index: 0 }, { cookie: teacher })
    await postJson(`/api/teacher/card-games/${old}/scans`, { qIndex: 0, scans: [{ zipgradeId: '34101', answer: 0 }] }, { cookie: teacher })

    const fresh = await start(classId)
    expect(await ended(old)).toBe(true)
    expect(await ended(fresh)).toBe(false)
    expect(await ended(elsewhere)).toBe(false)
    expect(await ended(ancient)).toBe(false)
    expect(await json(await getJson('/api/student/card-games/active', fa))).toMatchObject({ id: fresh })

    const ev = await db().select().from(pointEvents).where(like(pointEvents.refId, 'card:%'))
    expect(ev.map((e) => e.refId)).toEqual([`card:${old}:${st[0].id}`])
    expect(ev[0].delta).toBeGreaterThan(0)
    expect(await db().select().from(scoreItems)).toHaveLength(0)
    expect(await db().select().from(attendanceDays)).toHaveLength(0)

    // จบเกมใหม่แล้ว ไม่มีป้ายของเกมเก่าโผล่กลับมา
    await postJson(`/api/teacher/card-games/${fresh}/end`, { saveScore: false, attendance: false }, { cookie: teacher })
    expect(await json(await getJson('/api/student/card-games/active', fa))).toBeNull()
  })

  it('เห็นเกมของห้องตัวเอง · ไม่เห็นเฉลยก่อนครูกด · เปลี่ยนคำตอบได้ · การ์ดไม่ทับคำตอบในเครื่อง · รวมผลกับการ์ด', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const [fa, phum] = [await studentCookie(st[0].id), await studentCookie(st[1].id)]
    const outsider = await studentCookie((await seedStudent(db(), (await seedClass(db(), { name: 'ห้องอื่น' })).classId)).id)
    expect(await json(await getJson('/api/student/card-games/active', fa))).toBeNull()
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย (ข้ามนับถอยหลัง)
    expect(await json(await getJson('/api/student/card-games/active', fa))).toEqual({ id, quizTitle: 'กฎของนิวตัน' })
    expect(await json(await getJson('/api/student/card-games/active', outsider))).toBeNull()
    expect((await getJson(`/api/student/card-games/${id}`, outsider)).status).toBe(404)

    // ยังไม่อ่านกฎ: ไม่เห็นโจทย์ ตอบไม่ได้ → ติ๊กยอมรับแล้วเล่นได้
    const ready = (c: string) => postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: c })
    expect(await json(await getJson(`/api/student/card-games/${id}`, fa))).toMatchObject({ ready: false, readyCount: 0, question: { q: '', choices: [] } })
    const nr = await putJson(`/api/student/card-games/${id}/answer`, { qIndex: 0, answer: 0 }, fa)
    expect(nr.status).toBe(403)
    expect((await json(nr)).error.code).toBe('not_ready')
    expect(await json(await ready(fa))).toEqual({ ready: true })
    expect((await ready(outsider)).status).toBe(404)

    const v = await json(await getJson(`/api/student/card-games/${id}`, fa))
    expect(v).toMatchObject({ ready: true, readyCount: 1 })
    expect(v).toMatchObject({ current: 0, total: 3, revealed: false, correct: null, mine: null, ended: false, question: { choices: ['คงสภาพ', 'เร่ง', 'ช้าลง', 'วน'] } })
    expect(JSON.stringify(v)).not.toContain('"answer"')

    const answer = (c: string, qIndex: number, a: number) => putJson(`/api/student/card-games/${id}/answer`, { qIndex, answer: a }, c)
    expect((await answer(fa, 0, 1)).status).toBe(200)
    expect((await answer(fa, 0, 0)).status).toBe(200) // เปลี่ยนใจ
    expect((await answer(fa, 1, 0)).status).toBe(409) // ไม่ใช่ข้อปัจจุบัน
    expect((await answer(outsider, 0, 0)).status).toBe(404)
    // ครูสแกนการ์ดของฟ้าใส (ตอบ D) → ไม่ทับ · ภูมิตอบด้วยการ์ด
    await postJson(`/api/teacher/card-games/${id}/scans`, { qIndex: 0, scans: [{ zipgradeId: '34101', answer: 3 }, { zipgradeId: '34102', answer: 2 }] }, { cookie: teacher })
    const s = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s.answers).toEqual({ [st[0].id]: 0, [st[1].id]: 2 })
    expect(s.devices).toEqual([st[0].id])
    // ภูมิเปิดเครื่องทีหลัง (อ่านกฎก่อน) → คำตอบในเครื่องแทนการ์ด
    await ready(phum)
    expect((await answer(phum, 0, 0)).status).toBe(200)
    expect((await json(await getJson(`/api/teacher/card-games/${id}`, teacher))).devices.sort()).toEqual([st[0].id, st[1].id].sort())

    await postJson(`/api/teacher/card-games/${id}/reveal`, {}, { cookie: teacher })
    expect((await answer(fa, 0, 2)).status).toBe(409)
    expect(await json(await getJson(`/api/student/card-games/${id}`, fa))).toMatchObject({ revealed: true, correct: 0, mine: 0 })

    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 1 }, { cookie: teacher })
    expect(await json(await getJson(`/api/student/card-games/${id}`, fa))).toMatchObject({ current: 1, revealed: false, correct: null, mine: null })
    expect((await answer(fa, 1, 3)).status).toBe(400) // ข้อนี้มี 2 ตัวเลือก
    await answer(fa, 1, 1)

    const r = await json(await postJson(`/api/teacher/card-games/${id}/end`, { saveScore: false, attendance: false }, { cookie: teacher }))
    expect(r.players.find((p: { id: string }) => p.id === st[0].id)).toMatchObject({ correct: 1, answered: 2 })
    expect(await json(await getJson(`/api/student/card-games/${id}`, fa))).toMatchObject({ ended: true, summary: { correct: 1, answered: 2, exp: 4 } })
    expect(await json(await getJson('/api/student/card-games/active', fa))).toBeNull()
    expect((await answer(fa, 1, 0)).status).toBe(409)
    expect((await ready(fa)).status).toBe(409) // จบแล้ว
  })

  it('รูปโจทย์ข้อปัจจุบัน: นักเรียนในห้องเปิดได้ · ห้องอื่นเปิดไม่ได้ · หมดเวลาแล้วไม่รับ', async () => {
    const { teacher, classId, st } = await setup()
    const { key } = await json(await uploadFile('kind=quiz', TINY_JPEG, 'image/jpeg', teacher))
    const { id: quizId } = await json(await postJson('/api/teacher/card-quizzes', { title: 'รูป', questions: [{ q: '', image: key, choices: ['', ''], answer: 1, seconds: 10 }] }, { cookie: teacher }))
    const fa = await studentCookie(st[0].id)
    const outsider = await studentCookie((await seedStudent(db(), (await seedClass(db(), { name: 'ห้องอื่น' })).classId)).id)
    expect((await getJson(`/api/files/${key}`, fa)).status).toBe(404)
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย (ข้ามนับถอยหลัง)
    expect((await getJson(`/api/files/${key}`, fa)).status).toBe(200)
    expect((await getJson(`/api/files/${key}`, outsider)).status).toBe(404)
    const { answerOnDevice, markReady } = await import('../src/server/cardgame/service')
    const me = { studentId: st[0].id, classId }
    await markReady(db(), id, me, Date.now())
    await expect(answerOnDevice(db(), id, me, 0, 1, Date.now() + 13_000)).rejects.toMatchObject({ status: 409 })
    expect(await answerOnDevice(db(), id, me, 0, 1, Date.now() + 5_000)).toEqual({ ok: true })
  })
})

describe('ห้องรอ → ครูกดเริ่มเกม → นับถอยหลัง', () => {
  it('สร้างเกม = ห้องรอ: ไม่นับเวลา ไม่รับคำตอบ · นักเรียนติ๊กกฎแล้วจอครูเห็นตัวละคร · ครูกดเริ่ม → นับ 10 วินาที (กดซ้ำไม่รีเซ็ต) · ครบเวลา/กด "เริ่มเลย" แล้วเล่นได้', async () => {
    const teacher = await loginTeacher()
    const { classId } = await seedClass(db())
    const s = await seedStudent(db(), classId, { zipgradeId: '601' })
    const s2 = await seedStudent(db(), classId, { zipgradeId: '602' })
    const [sc, sc2] = [await studentCookie(s.id), await studentCookie(s2.id)]
    const { studentAvatars } = await import('../src/server/db/schema')
    await db().insert(studentAvatars).values({ studentId: s.id, nickname: 'นักบิน', config: { gender: 'f', skin: 2 }, updatedAt: 1 })
    const { recordScans, gameState } = await import('../src/server/cardgame/service')
    const { id: quizId } = await json(await postJson('/api/teacher/card-quizzes', { title: 'นับถอยหลัง', questions: [{ q: 'ข้อ 1', choices: ['ก', 'ข'], answer: 0, seconds: 20 }] }, { cookie: teacher }))
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    const ready = (c: string) => postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: c })

    // ห้องรอ
    const lob = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(lob).toMatchObject({ lobby: true, startsInMs: 0, remainingMs: null, ready: [] })
    expect(await json(await getJson('/api/student/card-games/active', sc))).toMatchObject({ id })
    expect(await json(await getJson(`/api/student/card-games/${id}`, sc))).toMatchObject({ lobby: true, ready: false, remainingMs: null, question: { q: '', choices: [] } })
    await ready(sc)
    await ready(sc) // ซ้ำได้
    expect(await json(await getJson(`/api/student/card-games/${id}`, sc))).toMatchObject({ lobby: true, ready: true, readyCount: 1, question: { q: '' } })
    expect((await putJson(`/api/student/card-games/${id}/answer`, { qIndex: 0, answer: 0 }, sc)).status).toBe(409)
    expect(await recordScans(db(), id, 0, [{ zipgradeId: '601', answer: 0 }], Date.now() + 60_000)).toMatchObject({ locked: true })
    const r = (await json(await getJson(`/api/teacher/card-games/${id}`, teacher))).ready
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ id: s.id, avatar: { gender: 'f', skin: 2 } })
    // ออกจากหน้าในห้องรอไม่นับ
    expect(await json(await postJson(`/api/student/card-games/${id}/leave`, {}, { cookie: sc }))).toEqual({ left: false })

    // ครูกด "เริ่มเกม" → นับถอยหลัง 10 วินาที
    expect((await postJson(`/api/teacher/card-games/${id}/begin`, {}, { cookie: teacher })).status).toBe(200)
    const t0 = Date.now()
    const st = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(st.lobby).toBe(false)
    expect(st.startsInMs).toBeGreaterThan(8_000)
    expect(st.startsInMs).toBeLessThanOrEqual(10_000)
    expect(st.remainingMs).toBe(20_000)
    await new Promise((r) => setTimeout(r, 20))
    await postJson(`/api/teacher/card-games/${id}/begin`, {}, { cookie: teacher }) // กดซ้ำไม่รีเซ็ต
    expect((await json(await getJson(`/api/teacher/card-games/${id}`, teacher))).startsInMs).toBeLessThan(st.startsInMs)
    const sv = await json(await getJson(`/api/student/card-games/${id}`, sc))
    expect(sv).toMatchObject({ lobby: false, startsInMs: expect.any(Number), question: { q: '', choices: [] } })
    expect((await putJson(`/api/student/card-games/${id}/answer`, { qIndex: 0, answer: 0 }, sc)).status).toBe(409)
    expect(await recordScans(db(), id, 0, [{ zipgradeId: '601', answer: 0 }], t0 + 1_000)).toMatchObject({ locked: true })
    // ครบ 10 วินาที → เริ่มเอง: เวลาข้อแรกเต็ม 20 วินาที
    expect((await gameState(db(), id, t0 + 10_500)).startsInMs).toBe(0)
    expect(await recordScans(db(), id, 0, [{ zipgradeId: '601', answer: 1 }], t0 + 11_000)).toMatchObject({ accepted: 1 })
    expect((await gameState(db(), id, t0 + 11_000)).remainingMs).toBeGreaterThan(18_000)
    // เกมใหม่ → ครูกด "เริ่มเลย" จากห้องรอได้เลย · คนที่ยังไม่อ่านกฎยังไม่เห็นโจทย์
    const { id: g2 } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    await postJson(`/api/teacher/card-games/${g2}/goto`, { index: 0 }, { cookie: teacher })
    expect((await json(await getJson(`/api/student/card-games/${g2}`, sc2))).question.q).toBe('')
    await postJson(`/api/student/card-games/${g2}/ready`, {}, { cookie: sc2 })
    expect((await json(await getJson(`/api/student/card-games/${g2}`, sc2))).question.q).toBe('ข้อ 1')
    expect((await putJson(`/api/student/card-games/${g2}/answer`, { qIndex: 0, answer: 0 }, sc2)).status).toBe(200)
    // ลบเกม: ลบรายชื่อคนที่พร้อมด้วย
    expect((await del(`/api/teacher/card-games/${g2}`, teacher)).status).toBe(200)
  })
})

describe('ห้องรอ: ครูสแกนการ์ด', () => {
  it('คนใช้การ์ดนับว่าพร้อม · ไม่ทับคนที่พร้อมในเครื่อง · ยังต้องอ่านกฎถ้าจะเล่นในเครื่อง และไม่นับว่าออกจากเกม · เริ่มแล้วไม่รับ', async () => {
    const teacher = await loginTeacher()
    const { classId } = await seedClass(db())
    const [a, b, c] = [await seedStudent(db(), classId, { zipgradeId: '701' }), await seedStudent(db(), classId, { zipgradeId: 'k702' }), await seedStudent(db(), classId, { zipgradeId: '703' })]
    const [ac, bc] = [await studentCookie(a.id), await studentCookie(b.id)]
    const { id: quizId } = await json(await postJson('/api/teacher/card-quizzes', { title: 'การ์ดในห้องรอ', questions: [{ q: 'ข้อ 1', choices: ['ก', 'ข'], answer: 0 }] }, { cookie: teacher }))
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    const scan = (zipgradeIds: string[], cookie = teacher) => postJson(`/api/teacher/card-games/${id}/lobby-cards`, { zipgradeIds }, { cookie })
    const state = async () => json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    const view = async (k: string) => json(await getJson(`/api/student/card-games/${id}`, k))

    expect((await scan(['701'], ac)).status).toBe(401)
    await postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: ac })
    // สแกน 3 ใบ (ซ้ำ 1 · ไม่ใช่ห้องนี้ 1) → พร้อม 2 คน · คนที่พร้อมในเครื่องยังเป็น device
    expect(await json(await scan(['701', 'K702', 'k702', '999']))).toEqual({ accepted: 2, unknown: ['999'], locked: false })
    await scan(['K702'])
    const s = await state()
    expect(s.ready).toHaveLength(2)
    expect(Object.fromEntries(s.ready.map((r: { id: string; via: string }) => [r.id, r.via]))).toEqual({ [a.id]: 'device', [b.id]: 'card' })
    expect(s.answers).toEqual({}) // ยังไม่ใช่คำตอบ
    expect(await view(ac)).toMatchObject({ ready: true, readyCount: 2 })
    expect(await view(bc)).toMatchObject({ ready: false, readyCount: 2 })

    // เริ่มเกม → สแกนเข้าห้องรอไม่ได้แล้ว
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher })
    expect(await json(await scan(['703']))).toMatchObject({ accepted: 0, locked: true })
    expect((await state()).ready.map((r: { id: string }) => r.id)).not.toContain(c.id)
    // คนใช้การ์ดเปิดแอปดูเฉย ๆ: ไม่เห็นโจทย์ ปิดหน้าไม่นับว่าออก · ชูการ์ดตอบได้ปกติ
    expect((await view(bc)).question.q).toBe('')
    expect((await json(await putJson(`/api/student/card-games/${id}/answer`, { qIndex: 0, answer: 0 }, bc))).error.code).toBe('not_ready')
    expect(await json(await postJson(`/api/student/card-games/${id}/leave`, {}, { cookie: bc }))).toEqual({ left: false })
    expect(await json(await postJson(`/api/teacher/card-games/${id}/scans`, { qIndex: 0, scans: [{ zipgradeId: 'K702', answer: 1 }] }, { cookie: teacher }))).toMatchObject({ accepted: 1 })
    // เปลี่ยนใจเล่นในเครื่อง: อ่านกฎแล้วเห็นโจทย์
    await postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: bc })
    expect(await view(bc)).toMatchObject({ ready: true, readyCount: 2, question: { q: 'ข้อ 1' } })
  })
})

describe('ออกจากหน้าเกมระหว่างเล่น = จบเกมของคนนั้น', () => {
  it('ออกระหว่างนับถอยหลัง/หลังจบเกมไม่นับ · ออกกลางเกม: ตอบต่อไม่ได้ สแกนการ์ดไม่รับ ไม่เห็นโจทย์ · คำตอบก่อนออกยังนับ · ครูเห็นว่าใครออก', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const [fa, phum] = [await studentCookie(st[0].id), await studentCookie(st[1].id)]
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    const leave = (c: string) => postJson(`/api/student/card-games/${id}/leave`, {}, { cookie: c })
    const answer = (c: string, qIndex: number, a: number) => putJson(`/api/student/card-games/${id}/answer`, { qIndex, answer: a }, c)

    // ห้องรอ: ออกได้ไม่เป็นไร
    expect(await json(await leave(fa))).toEqual({ left: false })
    await postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: fa })
    await postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: phum })
    await postJson(`/api/teacher/card-games/${id}/begin`, {}, { cookie: teacher })
    // นับถอยหลัง: ออกได้ไม่เป็นไร
    expect(await json(await leave(fa))).toEqual({ left: false })
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher }) // เริ่มเลย
    // ยังไม่อ่านกฎ (ยังไม่ได้เล่น): ออกไม่นับ
    expect(await json(await postJson(`/api/student/card-games/${id}/leave`, {}, { cookie: await studentCookie(st[2].id) }))).toEqual({ left: false })
    expect((await json(await getJson(`/api/student/card-games/${id}`, fa))).left).toBe(false)
    expect((await answer(fa, 0, 0)).status).toBe(200)

    // ออกกลางเกม (ข้อ 1)
    expect(await json(await leave(fa))).toEqual({ left: true })
    expect(await json(await leave(fa))).toEqual({ left: true }) // ซ้ำได้
    const v = await json(await getJson(`/api/student/card-games/${id}`, fa))
    expect(v).toMatchObject({ left: true, question: { q: '', choices: [] } })
    const r1 = await answer(fa, 0, 1)
    expect(r1.status).toBe(403)
    expect((await json(r1)).error.code).toBe('left_game')
    // ครูเห็นว่าใครออก · สแกนการ์ดของคนที่ออกไม่รับ
    await postJson(`/api/teacher/card-games/${id}/scans`, { qIndex: 0, scans: [{ zipgradeId: '34101', answer: 3 }, { zipgradeId: '34102', answer: 0 }] }, { cookie: teacher })
    const s = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s.left).toEqual([st[0].id])
    expect(s.answers).toEqual({ [st[0].id]: 0, [st[1].id]: 0 })

    // ข้อถัดไป: ยังตอบไม่ได้ · ภูมิตอบได้ตามปกติ
    await postJson(`/api/teacher/card-games/${id}/reveal`, {}, { cookie: teacher })
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 1 }, { cookie: teacher })
    expect((await answer(fa, 1, 0)).status).toBe(403)
    expect((await json(await getJson(`/api/student/card-games/${id}`, fa))).question.q).toBe('')
    expect((await answer(phum, 1, 0)).status).toBe(200)

    // จบเกม: คำตอบก่อนออกยังนับ · สรุปผลบอกว่าออกกลางเกม
    const r = await json(await postJson(`/api/teacher/card-games/${id}/end`, { saveScore: false, attendance: false }, { cookie: teacher }))
    expect(r.players.find((p: { id: string }) => p.id === st[0].id)).toMatchObject({ correct: 1, answered: 1, left: true })
    expect(r.players.find((p: { id: string }) => p.id === st[1].id)).toMatchObject({ left: false })
    expect(await json(await getJson(`/api/student/card-games/${id}`, fa))).toMatchObject({ ended: true, left: true, summary: { correct: 1, answered: 1 } })
    // จบแล้ว ออกไม่นับเพิ่ม
    expect(await json(await leave(phum))).toEqual({ left: false })
  })
})

describe('อุทธรณ์เผลอออกจากเกม', () => {
  it('ออกแล้วขอกลับ → ครูเห็นคำขอ · อนุมัติ = ตอบต่อได้ ไม่นับว่าออก · ไม่อนุมัติ = ยังจบเกม ขอซ้ำไม่ได้', async () => {
    const { teacher, classId, st, quizId } = await setup()
    const [fa, phum] = [await studentCookie(st[0].id), await studentCookie(st[1].id)]
    const { id } = await json(await postJson('/api/teacher/card-games', { quizId, classId }, { cookie: teacher }))
    for (const c of [fa, phum]) await postJson(`/api/student/card-games/${id}/ready`, {}, { cookie: c })
    await postJson(`/api/teacher/card-games/${id}/goto`, { index: 0 }, { cookie: teacher })
    const appeal = (c: string, reason = '') => postJson(`/api/student/card-games/${id}/appeal`, { reason }, { cookie: c })
    const decide = (studentId: string, allow: boolean) => postJson(`/api/teacher/card-games/${id}/appeals`, { studentId, allow }, { cookie: teacher })
    const view = async (c: string) => json(await getJson(`/api/student/card-games/${id}`, c))

    expect((await appeal(fa)).status).toBe(409) // ยังไม่ได้ออก
    for (const c of [fa, phum]) await postJson(`/api/student/card-games/${id}/leave`, {}, { cookie: c })
    expect(await view(fa)).toMatchObject({ left: true, appeal: 'none' })
    expect((await appeal(fa, 'สายโทรเข้า')).status).toBe(200)
    expect((await appeal(fa)).status).toBe(409) // ขอซ้ำไม่ได้
    await appeal(phum)
    expect(await view(fa)).toMatchObject({ left: true, appeal: 'pending' })
    const s = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s.appeals.map((a: { studentId: string; reason: string }) => [a.studentId, a.reason])).toEqual([
      [st[0].id, 'สายโทรเข้า'],
      [st[1].id, ''],
    ])

    // อนุมัติฟ้าใส → กลับมาเล่นได้
    expect((await decide(st[0].id, true)).status).toBe(200)
    expect(await view(fa)).toMatchObject({ left: false, appeal: 'none', question: { q: 'แรงลัพธ์ศูนย์ วัตถุจะ?' } })
    expect((await putJson(`/api/student/card-games/${id}/answer`, { qIndex: 0, answer: 0 }, fa)).status).toBe(200)
    // ไม่อนุมัติภูมิ → ยังตอบไม่ได้ · ขอใหม่ไม่ได้
    expect((await decide(st[1].id, false)).status).toBe(200)
    expect(await view(phum)).toMatchObject({ left: true, appeal: 'rejected' })
    expect((await appeal(phum)).status).toBe(409)
    expect((await putJson(`/api/student/card-games/${id}/answer`, { qIndex: 0, answer: 0 }, phum)).status).toBe(403)
    const s2 = await json(await getJson(`/api/teacher/card-games/${id}`, teacher))
    expect(s2.appeals).toEqual([])
    expect(s2.left).toEqual([st[1].id])
    expect((await decide(st[1].id, true)).status).toBe(200) // ครูเปลี่ยนใจได้
    expect((await view(phum)).left).toBe(false)
    expect((await decide(st[2].id, true)).status).toBe(404)

    const r = await json(await postJson(`/api/teacher/card-games/${id}/end`, { saveScore: false, attendance: false }, { cookie: teacher }))
    expect(r.players.find((p: { id: string }) => p.id === st[0].id)).toMatchObject({ answered: 1, left: false })
  })
})
