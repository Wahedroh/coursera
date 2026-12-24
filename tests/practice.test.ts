import { env, SELF } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildLayout, canShuffleChoices, examDurationMs, questionKey, resolveLayout, type PracticeQuestion } from '../src/shared/practice'
import { getDb } from '../src/server/db/client'
import { practiceAttempts } from '../src/server/db/schema'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
const IMG = 'quiz/abc123.png'
const Q: PracticeQuestion[] = [
  { q: 'ข้อหนึ่ง', choices: ['ถูก', 'ผิด', 'ผิดสอง'], answer: 0, seconds: 30 },
  { q: 'ข้อสอง', choices: ['ผิด', 'ถูก'], answer: 1 },
  { q: '', image: IMG, choices: ['', '', '', ''], answer: 2 },
]

describe('จัดข้อสอบจำลอง', () => {
  it('สลับข้อ/ตัวเลือกเฉพาะที่สลับได้ · โจทย์รูปและ "ถูกทุกข้อ" ไม่สลับตัวเลือก', () => {
    expect(canShuffleChoices(Q[0])).toBe(true)
    expect(canShuffleChoices(Q[2])).toBe(false)
    expect(canShuffleChoices({ q: 'x', choices: ['1', '2', 'ถูกทุกข้อ'], answer: 2 })).toBe(false)
    expect(canShuffleChoices({ q: 'x', choices: ['1', '2', 'ข้อ ก และ ข'], answer: 2 })).toBe(false)
    expect(canShuffleChoices({ q: 'x', choices: ['ข้อความหนึ่ง', 'ข้อความสอง'], answer: 0 })).toBe(true)
    let n = 0
    const rand = () => (n = (n + 0.37) % 1)
    const l = buildLayout(Q, true, rand)
    expect(l.map((x) => x.i).sort()).toEqual([0, 1, 2])
    expect(l.find((x) => x.i === 2)!.c).toEqual([0, 1, 2, 3])
    for (const x of l) expect([...x.c].sort()).toEqual(Q[x.i].choices.map((_, i) => i))
    expect(buildLayout(Q, false, rand, [1]).map((x) => x.i)).toEqual([1])
    expect(examDurationMs(Q)).toBe((30 + 90 + 90) * 1000)
  })
  it('ครูแก้ชุด: ข้อที่ย้ายที่ยังหาเจอ · ข้อที่แก้เนื้อหาหาไม่เจอ · แก้แค่เวลาไม่นับว่าเปลี่ยน', () => {
    const l = buildLayout(Q, false, Math.random)
    const edited = [{ ...Q[1], seconds: 60 }, Q[0], { ...Q[2], answer: 3 }]
    expect(resolveLayout(l, edited).map((x) => x?.i ?? null)).toEqual([1, 0, null])
    expect(questionKey(Q[1])).toBe(questionKey({ ...Q[1], seconds: 5 }))
  })
})

describe('สนามลองทำ', () => {
  beforeEach(resetDb)
  async function setup() {
    const cookie = await loginTeacher()
    const { classId } = await seedClass(db())
    const other = await seedClass(db())
    const s1 = await seedStudent(db(), classId)
    const s2 = await seedStudent(db(), classId)
    const out = await seedStudent(db(), other.classId)
    const [c1, c2, cOut] = await Promise.all([studentCookie(s1.id), studentCookie(s2.id), studentCookie(out.id)])
    const { id: quizId } = await json(await postJson('/api/teacher/card-quizzes', { title: 'เวกเตอร์', questions: Q }, { cookie }))
    const open = (opensAt: number | null = null, cls = classId) => putJson(`/api/teacher/practice/${quizId}/classes/${cls}`, { opensAt }, cookie)
    const start = async (c: string, mode: 'step' | 'exam') => (await json(await postJson(`/api/student/practice/sets/${quizId}/start`, { mode }, { cookie: c }))).id as string
    const answer = (c: string, id: string, index: number, choice: number) => putJson(`/api/student/practice/attempts/${id}/answer`, { index, choice }, c)
    const finish = (c: string, id: string) => postJson(`/api/student/practice/attempts/${id}/finish`, {}, { cookie: c })
    const exp = async (c: string) => (await json(await getJson('/api/student/exp', c))).exp as number
    return { cookie, classId, other, s1, s2, c1, c2, cOut, quizId, open, start, answer, finish, exp }
  }

  it('เปิดรายห้อง/ตั้งวันเปิด/ปิด · ห้องอื่นไม่เห็น', async () => {
    const x = await setup()
    const list = async (c: string) => json(await getJson('/api/student/practice', c))
    expect(await list(x.c1)).toEqual([])
    expect((await postJson(`/api/student/practice/sets/${x.quizId}/start`, { mode: 'step' }, { cookie: x.c1 })).status).toBe(404)
    await x.open(Date.now() + 86_400_000)
    expect(await list(x.c1)).toEqual([])
    expect((await postJson(`/api/student/practice/sets/${x.quizId}/start`, { mode: 'step' }, { cookie: x.c1 })).status).toBe(404)
    expect((await x.open()).status).toBe(200)
    const [set] = await list(x.c1)
    expect(set).toMatchObject({ id: x.quizId, title: 'เวกเตอร์', count: 3, examMinutes: 4, tries: 0, first: null, best: null, unfinished: null })
    expect(JSON.stringify(set)).not.toContain('answer":')
    expect(await list(x.cOut)).toEqual([])
    expect((await getJson(`/api/teacher/practice/${x.quizId}`, x.c1)).status).toBe(401)
    expect((await x.open(null, 'nope')).status).toBe(404)
    await del(`/api/teacher/practice/${x.quizId}/classes/${x.classId}`, x.cookie)
    expect(await list(x.c1)).toEqual([])
  })

  it('ฝึกทีละข้อ: รู้ผลทันทีแต่ไม่เห็นเฉลย · ตอบได้ครั้งเดียว · ทำต่อได้ · ครบชุดเห็นเฉลย +5 EXP ครั้งเดียว · ทำเฉพาะข้อที่ผิด', async () => {
    const x = await setup()
    await x.open()
    const id = await x.start(x.c1, 'step')
    expect(await json(await x.answer(x.c1, id, 0, 0))).toEqual({ correct: true, choice: 0 })
    expect(await json(await x.answer(x.c1, id, 1, 0))).toEqual({ correct: false, choice: 0 })
    expect(await json(await x.answer(x.c1, id, 1, 1))).toEqual({ correct: false, choice: 0 }) // แก้คำตอบไม่ได้
    expect((await x.answer(x.c1, id, 1, 3)).status).toBe(400)
    expect((await x.answer(x.c2, id, 2, 0)).status).toBe(404)
    expect((await x.finish(x.c1, id)).status).toBe(409)
    let a = await json(await getJson(`/api/student/practice/attempts/${id}`, x.c1))
    expect(a).toMatchObject({ mode: 'step', answers: [0, 0, null], marks: [true, false, null], solutions: null, finished: false, remainingMs: null })
    expect(await x.start(x.c1, 'step')).toBe(id) // ทำต่อรอบเดิม
    await x.answer(x.c1, id, 2, 1)
    a = await json(await x.finish(x.c1, id))
    expect(a).toMatchObject({ finished: true, complete: true, correct: 1, marks: [true, false, false], solutions: [0, 1, 2], exp: 5 })
    expect(await x.exp(x.c1)).toBe(5)
    expect((await json(await x.finish(x.c1, id))).exp).toBe(0)

    // ทำเฉพาะข้อที่ผิด → เหลือ 2 ข้อ · ไม่นับเป็นครั้งแรก/ดีที่สุด · ไม่ได้ EXP
    const redo = (await json(await postJson(`/api/student/practice/attempts/${id}/redo`, {}, { cookie: x.c1 }))).id
    a = await json(await getJson(`/api/student/practice/attempts/${redo}`, x.c1))
    expect(a.questions.map((q: { q: string }) => q.q)).toEqual(['ข้อสอง', ''])
    await x.answer(x.c1, redo, 0, 1)
    await x.answer(x.c1, redo, 1, 2)
    expect(await json(await x.finish(x.c1, redo))).toMatchObject({ correct: 2, exp: 0 })
    expect((await postJson(`/api/student/practice/attempts/${redo}/redo`, {}, { cookie: x.c1 })).status).toBe(409)

    // ทำทั้งชุดอีกครั้ง → ดีที่สุดเปลี่ยน ครั้งแรกคงเดิม · EXP ไม่เพิ่ม
    const again = await x.start(x.c1, 'step')
    for (const [i, c] of [0, 1, 2].entries()) await x.answer(x.c1, again, i, c)
    await x.finish(x.c1, again)
    const [set] = await json(await getJson('/api/student/practice', x.c1))
    expect(set).toMatchObject({ tries: 2, first: { correct: 1, total: 3 }, best: { correct: 3, total: 3 }, unfinished: null })
    expect(await x.exp(x.c1)).toBe(5)
  })

  it('เหมือนสอบจริง: ไม่บอกถูกผิดก่อนส่ง · เปลี่ยนคำตอบได้ · ส่งไม่ครบไม่เห็นเฉลย ไม่ได้ EXP · หมดเวลาตอบไม่ได้', async () => {
    const x = await setup()
    await x.open()
    const id = await x.start(x.c1, 'exam')
    const right = async (aid: string) => {
      const a = await json(await getJson(`/api/student/practice/attempts/${aid}`, x.c1))
      return a.questions.map((q: { q: string; choices: string[] }) => (q.q === '' ? 2 : q.choices.indexOf('ถูก')))
    }
    let key = await right(id)
    const r = await x.answer(x.c1, id, 0, (key[0] + 1) % 2)
    expect((await json(r)).correct).toBeNull()
    await Promise.all([x.answer(x.c1, id, 0, key[0]), x.answer(x.c1, id, 1, key[1])]) // ตอบเร็ว ๆ พร้อมกันไม่ทับกัน
    let a = await json(await getJson(`/api/student/practice/attempts/${id}`, x.c1))
    expect(a.answers.slice(0, 2)).toEqual([key[0], key[1]])
    expect(a.marks).toEqual([null, null, null])
    expect(a.remainingMs).toBeGreaterThan(200_000)
    a = await json(await x.finish(x.c1, id))
    expect(a).toMatchObject({ finished: true, complete: false, correct: 2, marks: [true, true, null], solutions: null, exp: 0 })
    expect(await x.exp(x.c1)).toBe(0)
    expect((await x.answer(x.c1, id, 2, 0)).status).toBe(409)

    // หมดเวลา
    const id2 = await x.start(x.c1, 'exam')
    key = await right(id2)
    await x.answer(x.c1, id2, 0, key[0])
    await db().update(practiceAttempts).set({ endsAt: Date.now() - 60_000 })
    expect((await json(await x.answer(x.c1, id2, 1, key[1]))).error.code).toBe('time_up')
    const id3 = await x.start(x.c1, 'step') // รอบที่หมดเวลาถูกส่งให้เอง แล้วเริ่มรอบใหม่
    expect(id3).not.toBe(id2)
    const [set] = await json(await getJson('/api/student/practice', x.c1))
    expect(set).toMatchObject({ tries: 2, best: { correct: 2, total: 3 }, unfinished: { id: id3, mode: 'step', answered: 0 } })
  })

  it('ครูเห็นจำนวนคนลอง ผลรายคน และข้อที่ผิดจากการทำครั้งแรกเท่านั้น', async () => {
    const x = await setup()
    await x.open()
    const run = async (c: string, picks: number[]) => {
      const id = await x.start(c, 'step')
      for (const [i, p] of picks.entries()) await x.answer(c, id, i, p)
      await x.finish(c, id)
    }
    await run(x.c1, [0, 0, 0])
    await run(x.c1, [0, 1, 2])
    await run(x.c2, [0, 0, 2])
    const d = await json(await getJson(`/api/teacher/practice/${x.quizId}`, x.cookie))
    expect(d.sample).toBe(2)
    expect(d.items.map((i: { answered: number; wrong: number }) => [i.answered, i.wrong])).toEqual([[2, 0], [2, 2], [2, 1]])
    expect(d.classes.find((c: { id: string }) => c.id === x.classId)).toMatchObject({ students: 2, tried: 2 })
    expect(d.classes.find((c: { id: string }) => c.id === x.other.classId)).toMatchObject({ tried: 0, opensAt: null })
    expect((await json(await getJson(`/api/teacher/practice/${x.quizId}?classId=${x.other.classId}`, x.cookie))).sample).toBe(0)
    const rows = await json(await getJson(`/api/teacher/practice/${x.quizId}/classes/${x.classId}`, x.cookie))
    expect(rows.find((r: { id: string }) => r.id === x.s1.id)).toMatchObject({ tries: 2, first: { correct: 1, total: 3 }, best: { correct: 3, total: 3 } })
    expect(await json(await getJson('/api/teacher/practice', x.cookie))).toMatchObject([{ id: x.quizId, openClasses: 1, tried: 2 }])
    // มีคนทำแล้วลบชุดไม่ได้ · ลบนักเรียนถาวรได้
    expect((await del(`/api/teacher/card-quizzes/${x.quizId}`, x.cookie)).status).toBe(409)
    expect((await del(`/api/teacher/students/${x.s1.id}`, x.cookie)).status).toBe(200)
    expect((await del(`/api/teacher/students/${x.s2.id}`, x.cookie)).status).toBe(200)
    expect((await del(`/api/teacher/card-quizzes/${x.quizId}`, x.cookie)).status).toBe(200)
  })

  it('ครูแก้โจทย์ระหว่างทำ → ให้เริ่มใหม่ · ผลที่ส่งแล้วยังเปิดดูได้ · รูปโจทย์เปิดได้เฉพาะคนที่เริ่มทำ', async () => {
    const x = await setup()
    await x.open()
    await env.BUCKET.put(IMG, new Uint8Array([1]), { httpMetadata: { contentType: 'image/png' } })
    const img = (c: string) => SELF.fetch(`http://x/api/files/${IMG}`, { headers: { cookie: c } }).then((r) => r.arrayBuffer().then(() => r.status))
    expect(await img(x.c1)).toBe(404)
    const done = await x.start(x.c1, 'step')
    expect(await img(x.c1)).toBe(200)
    expect(await img(x.c2)).toBe(404)
    for (const [i, c] of [0, 1, 2].entries()) await x.answer(x.c1, done, i, c)
    await x.finish(x.c1, done)
    const doing = await x.start(x.c1, 'step')
    await putJson(`/api/teacher/card-quizzes/${x.quizId}`, { title: 'เวกเตอร์', questions: [{ ...Q[0], q: 'แก้โจทย์' }, Q[1], Q[2]] }, x.cookie)
    expect((await json(await getJson(`/api/student/practice/attempts/${doing}`, x.c1))).error.code).toBe('quiz_changed')
    const old = await json(await getJson(`/api/student/practice/attempts/${done}`, x.c1))
    expect(old.questions[0]).toBeNull()
    expect(old).toMatchObject({ correct: 3, solutions: [null, 1, 2] })
    expect(await x.start(x.c1, 'step')).not.toBe(doing)
  })
})
