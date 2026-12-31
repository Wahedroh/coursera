import { env, SELF } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildLayout, canShuffleChoices, examDurationMs, parseKeyText, questionKey, readiness, resolveLayout, type PracticeQuestion } from '../src/shared/practice'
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

  it('ป้ายข้อสอบจำลอง/ข้อสอบจริง: ไฟล์ใหม่ = จำลอง · เปลี่ยน/ล้างได้ · แก้ข้อสอบแล้วป้ายไม่หาย · ลำดับไม่เปลี่ยน', async () => {
    const x = await setup()
    const paper = { title: 'ไฟล์', pageKeys: ['quiz/abc123.png'], letters: 'th', choiceCount: 4, answers: [0, 1], fills: [] }
    const { id } = await json(await postJson('/api/teacher/practice/papers', paper, { cookie: x.cookie }))
    const kinds = async () => (await json(await getJson('/api/teacher/practice', x.cookie))).map((s: { id: string; kind: string | null }) => [s.id, s.kind])
    const before = await kinds()
    expect(Object.fromEntries(before)).toEqual({ [id]: 'mock', [x.quizId]: null })
    const mark = (q: string, kind: unknown, c = x.cookie) => putJson(`/api/teacher/practice/${q}/kind`, { kind }, c)
    expect((await mark(id, 'real')).status).toBe(200)
    expect((await mark(x.quizId, 'mock')).status).toBe(200)
    const after = await kinds()
    expect(after.map((r: string[]) => r[0])).toEqual(before.map((r: string[]) => r[0]))
    expect(Object.fromEntries(after)).toEqual({ [id]: 'real', [x.quizId]: 'mock' })
    expect((await putJson(`/api/teacher/practice/papers/${id}`, { ...paper, title: 'ไฟล์ แก้แล้ว' }, x.cookie)).status).toBe(200)
    expect(Object.fromEntries(await kinds())[id]).toBe('real')
    expect((await mark(id, null)).status).toBe(200)
    expect(Object.fromEntries(await kinds())[id]).toBeNull()
    expect((await mark(id, 'อื่นๆ')).status).toBe(400)
    expect((await mark('nope', 'real')).status).toBe(404)
    expect((await mark(id, 'real', x.c1)).status).toBe(401)
  })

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

describe('ข้อเติมคำตอบ (อัตนัย)', () => {
  beforeEach(resetDb)
  const FILL = [
    { q: 'พลังงานจลน์', choices: [], answer: -1, fill: { answer: '9', unit: 'J', plain: true } },
    { q: 'ข้อปรนัย', choices: ['ถูก', 'ผิด'], answer: 0 },
    { q: 'หา u+v', choices: [], answer: -1, fill: { answer: '(3, 4)' } },
  ]
  async function setup(questions: unknown = FILL) {
    const cookie = await loginTeacher()
    const { classId } = await seedClass(db())
    const kids = await Promise.all([1, 2, 3].map(() => seedStudent(db(), classId)))
    const cs = await Promise.all(kids.map((k) => studentCookie(k.id)))
    const res = await postJson('/api/teacher/card-quizzes', { title: 'อัตนัย', questions }, { cookie })
    const quizId = res.status === 200 ? ((await json(res)).id as string) : ''
    if (quizId) await putJson(`/api/teacher/practice/${quizId}/classes/${classId}`, { opensAt: null }, cookie)
    const start = async (c: string, mode: 'step' | 'exam') => (await json(await postJson(`/api/student/practice/sets/${quizId}/start`, { mode }, { cookie: c }))).id as string
    const put = (c: string, id: string, index: number, v: number | string) => putJson(`/api/student/practice/attempts/${id}/answer`, typeof v === 'number' ? { index, choice: v } : { index, text: v }, c)
    const get = async (c: string, id: string) => json(await getJson(`/api/student/practice/attempts/${id}`, c))
    const finish = async (c: string, id: string) => json(await postJson(`/api/student/practice/attempts/${id}/finish`, {}, { cookie: c }))
    return { cookie, classId, cs, quizId, start, put, get, finish, status: res.status }
  }

  it('ลายนิ้วมือข้อปรนัยเดิมไม่เปลี่ยน (รอบที่นักเรียนทำค้างไว้ไม่หลุด) · เปลี่ยนเฉลยข้อเติม = เปลี่ยน', () => {
    let h = 0x811c9dc5
    for (const ch of JSON.stringify([Q[0].q, '', Q[0].choices, 0])) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0
    expect(questionKey(Q[0])).toBe(h.toString(36))
    const f: PracticeQuestion = { q: 'x', choices: [], answer: -1, fill: { answer: '9' } }
    expect(questionKey(f)).not.toBe(questionKey({ ...f, fill: { answer: '8' } }))
  })

  it('บันทึกชุด: เฉลยที่ระบบอ่านไม่ออกไม่รับ · ข้อเติมที่เสียไม่กลายเป็นข้อปรนัย', async () => {
    const base = { q: 'x', choices: [], answer: -1 }
    for (const bad of [
      { ...base, fill: { answer: 'แรง' } },
      { ...base, fill: { answer: '' } },
      { ...base, fill: { answer: '2^5', plain: true } },
      { ...base, fill: { answer: '9', tol: -1 } },
      { ...base },
      { q: 'x', choices: ['ก', 'ข'], answer: 0, fill: { answer: 'แรง' } },
    ])
      expect((await setup([bad])).status, JSON.stringify(bad)).toBe(400)
  })

  it('ฝึกทีละข้อ: ตรวจด้วยค่า · อ่านไม่ออก/ยังไม่คิดเป็นตัวเลขให้แก้ได้ ไม่นับว่าผิด · ไม่เห็นเฉลยก่อนจบ', async () => {
    const x = await setup()
    const [c] = x.cs
    const id = await x.start(c, 'step')
    let a = await x.get(c, id)
    expect(a.questions[0]).toEqual({ q: 'พลังงานจลน์', choices: [], fill: { unit: 'J', plain: true } })
    expect((await json(await x.put(c, id, 0, '9+'))).error.code).toBe('unreadable')
    expect((await json(await x.put(c, id, 0, ''))).error.code).toBe('unreadable')
    expect((await json(await x.put(c, id, 0, '3^2'))).error.code).toBe('not_plain')
    expect((await x.put(c, id, 0, 1)).status).toBe(400)
    expect((await x.put(c, id, 1, '1')).status).toBe(400)
    expect((await x.get(c, id)).answers).toEqual([null, null, null])
    expect(await json(await x.put(c, id, 0, '9.0'))).toEqual({ correct: true, choice: '9.0' })
    expect(await json(await x.put(c, id, 0, '8'))).toEqual({ correct: true, choice: '9.0' }) // ยึดคำตอบแรก
    await x.put(c, id, 1, 0)
    expect((await json(await x.put(c, id, 2, '(4,3)'))).correct).toBe(false)
    a = await x.finish(c, id)
    expect(a).toMatchObject({ correct: 2, answers: ['9.0', 0, '(4,3)'], marks: [true, true, false], solutions: ['9', 0, '(3, 4)'], exp: 5 })
    const redo = (await json(await postJson(`/api/student/practice/attempts/${id}/redo`, {}, { cookie: c }))).id
    expect(await json(await x.put(c, redo, 0, '3,4'))).toEqual({ correct: true, choice: '3,4' })
  })

  it('เหมือนสอบจริง: แก้/ลบคำตอบได้ ไม่บอกผล · ที่อ่านไม่ออกนับว่าผิด', async () => {
    const x = await setup()
    const [c] = x.cs
    const id = await x.start(c, 'exam')
    const at = (await x.get(c, id)).questions.map((q: { q: string }) => q.q) as string[]
    const [ke, vec, mc] = [at.indexOf('พลังงานจลน์'), at.indexOf('หา u+v'), at.indexOf('ข้อปรนัย')]
    expect(await json(await x.put(c, id, ke, '9'))).toEqual({ correct: null, choice: '9' })
    expect(await json(await x.put(c, id, ke, ''))).toEqual({ correct: null, choice: null })
    expect((await x.get(c, id)).answers[ke]).toBeNull()
    await x.put(c, id, ke, '9')
    await x.put(c, id, vec, '(3,')
    await x.put(c, id, mc, 0)
    const a = await x.finish(c, id)
    expect(a.complete).toBe(true)
    expect([a.marks[ke], a.marks[vec]]).toEqual([true, false])
  })

  it('ครูเห็นคำตอบผิดที่พบบ่อย (ค่าเท่ากันนับรวม) · เกมการ์ดข้ามข้อเติมคำตอบ', async () => {
    const x = await setup()
    for (const [i, v] of ['18', '36/2', '3'].entries()) {
      const id = await x.start(x.cs[i], 'step')
      await x.put(x.cs[i], id, 0, v)
      await x.put(x.cs[i], id, 1, 0)
      await x.put(x.cs[i], id, 2, '(3,4)')
      await x.finish(x.cs[i], id)
    }
    const d = await json(await getJson(`/api/teacher/practice/${x.quizId}`, x.cookie))
    expect(d.items[0]).toMatchObject({ answered: 3, wrong: 3, fill: { answer: '9', unit: 'J', common: [{ n: 2 }, { text: '3', n: 1 }] } })
    expect(d.items[1].fill).toBeUndefined()
    expect(d.items[2].fill.common).toEqual([])
    expect(await json(await getJson('/api/teacher/card-quizzes', x.cookie))).toMatchObject([{ count: 3, fill: 2 }])
    const g = await json(await postJson('/api/teacher/card-games', { quizId: x.quizId, classId: x.classId }, { cookie: x.cookie }))
    expect((await json(await getJson(`/api/teacher/card-games/${g.id}`, x.cookie))).questions.map((q: { q: string }) => q.q)).toEqual(['ข้อปรนัย'])
    const { id: only } = await json(await postJson('/api/teacher/card-quizzes', { title: 'เติมล้วน', questions: [FILL[0]] }, { cookie: x.cookie }))
    expect((await json(await postJson('/api/teacher/card-games', { quizId: only, classId: x.classId }, { cookie: x.cookie }))).error.code).toBe('no_card_questions')
  })
})

describe('ข้อสอบเป็นไฟล์ + ความพร้อมสอบจริง', () => {
  beforeEach(resetDb)
  const PAGE = 'quiz/page1.png'
  const PAPER = { title: 'ข้อสอบเก่า', pageKeys: [PAGE], letters: 'th', choiceCount: 4, answers: [0, 1, 2, 3] }
  async function setup(extra: object = {}) {
    const cookie = await loginTeacher()
    const { classId } = await seedClass(db())
    const kids = await Promise.all([1, 2].map(() => seedStudent(db(), classId)))
    const cs = await Promise.all(kids.map((k) => studentCookie(k.id)))
    const { id } = await json(await postJson('/api/teacher/practice/papers', { ...PAPER, ...extra }, { cookie }))
    await putJson(`/api/teacher/practice/${id}/classes/${classId}`, { opensAt: null }, cookie)
    const start = async (c: string) => (await json(await postJson(`/api/student/practice/sets/${id}/start`, { mode: 'step' }, { cookie: c }))).id as string
    const put = (c: string, a: string, index: number, choice: number) => putJson(`/api/student/practice/attempts/${a}/answer`, { index, choice }, c)
    const get = async (c: string, a: string) => json(await getJson(`/api/student/practice/attempts/${a}`, c))
    const finish = (c: string, a: string) => postJson(`/api/student/practice/attempts/${a}/finish`, {}, { cookie: c })
    const run = async (c: string, picks: number[]) => {
      const a = await start(c)
      for (const [i, p] of picks.entries()) await put(c, a, i, p)
      return { a, r: await json(await finish(c, a)) }
    }
    return { cookie, classId, kids, cs, id, start, put, get, finish, run }
  }

  it('อ่านเฉลยที่วางทั้งชุด · ระดับความพร้อม', () => {
    expect(parseKeyText('กขคง')).toEqual([0, 1, 2, 3])
    expect(parseKeyText('เฉลย ข้อ 1. ก ข้อ 2. ข\n3) ค')).toEqual([0, 1, 2])
    expect(parseKeyText('1-A 2-b 3-E')).toEqual([0, 1, 4])
    expect(parseKeyText('ก x ข')).toBeNull()
    expect(parseKeyText('1 2 3')).toBeNull()
    expect([[8, 10], [79, 100], [5, 10], [49, 100], [0, 4], [0, 0]].map(([correct, total]) => readiness({ correct, total }).level)).toEqual([0, 1, 1, 2, 2, 2])
  })

  it('ต้องมีหน้าข้อสอบและเฉลยครบทุกข้อ · ไม่ขึ้นในเกมการ์ด และแก้ผ่านเกมการ์ดไม่ได้', async () => {
    const x = await setup()
    for (const bad of [{ pageKeys: [] }, { answers: [0, -1] }, { answers: [] }, { answers: [4] }, { fills: [{ answer: '' }] }, { fills: [{ answer: '2x' }] }, { answers: Array(100).fill(0), fills: [{ answer: '1' }] }, { pageKeys: ['sub/a/b.png'] }]) expect((await postJson('/api/teacher/practice/papers', { ...PAPER, ...bad }, { cookie: x.cookie })).status, JSON.stringify(bad)).toBe(400)
    expect(await json(await getJson('/api/teacher/card-quizzes', x.cookie))).toEqual([])
    expect((await getJson(`/api/teacher/card-quizzes/${x.id}`, x.cookie)).status).toBe(404)
    expect((await postJson('/api/teacher/card-games', { quizId: x.id, classId: x.classId }, { cookie: x.cookie })).status).toBe(404)
    expect((await getJson(`/api/teacher/practice/papers/${x.id}`, x.cs[0])).status).toBe(401)
    expect(await json(await getJson(`/api/teacher/practice/papers/${x.id}`, x.cookie))).toEqual({ id: x.id, ...PAPER, fills: [] })
  })

  it('นักเรียน: ไม่สลับข้อ ไม่เห็นเฉลยก่อนส่ง · ต้องตอบครบ · ส่งแล้วเห็นคะแนน+เฉลยทันที · ครั้งที่สองเทียบกับครั้งแรก', async () => {
    const x = await setup()
    const [c] = x.cs
    await env.BUCKET.put(PAGE, new Uint8Array([1]), { httpMetadata: { contentType: 'image/png' } })
    const img = (who: string) => SELF.fetch(`http://x/api/files/${PAGE}`, { headers: { cookie: who } }).then((r) => r.arrayBuffer().then(() => r.status))
    expect(await json(await getJson('/api/student/practice', c))).toMatchObject([{ paper: { pages: 1 }, examMinutes: 0, count: 4 }])
    expect(await img(c)).toBe(404)
    const a = await x.start(c)
    expect([await img(c), await img(x.cs[1])]).toEqual([200, 404])
    expect(await json(await x.put(c, a, 0, 0))).toEqual({ correct: null, choice: 0 })
    expect(await x.get(c, a)).toMatchObject({ mode: 'exam', solutions: null, marks: [null, null, null, null], remainingMs: null, history: null, paper: { letters: 'th', choiceCount: 4 } })
    expect((await json(await x.finish(c, a))).error.code).toBe('not_complete')
    expect((await x.put(c, a, 1, 4)).status).toBe(400)
    for (const [i, p] of [1, 2, 0].entries()) await x.put(c, a, i + 1, p)
    expect(await json(await x.finish(c, a))).toMatchObject({ correct: 3, marks: [true, true, true, false], solutions: [0, 1, 2, 3], exp: 5, history: { tryNo: 1, first: { correct: 3, total: 4 } } })
    expect((await postJson(`/api/student/practice/attempts/${a}/redo`, {}, { cookie: c })).status).toBe(409)
    expect((await x.run(c, [0, 1, 2, 3])).r).toMatchObject({ correct: 4, exp: 0, history: { tryNo: 2, first: { correct: 3, total: 4 } } })
  })

  it('จับเวลา: หมดเวลาแล้วส่งทั้งที่ยังไม่ครบได้ และเห็นเฉลย', async () => {
    const x = await setup({ minutes: 30 })
    const [c] = x.cs
    const a = await x.start(c)
    expect((await x.get(c, a)).remainingMs).toBeGreaterThan(29 * 60_000)
    await x.put(c, a, 0, 0)
    expect((await x.finish(c, a)).status).toBe(409)
    await db().update(practiceAttempts).set({ endsAt: Date.now() })
    expect(await json(await x.finish(c, a))).toMatchObject({ correct: 1, complete: false, solutions: [0, 1, 2, 3], exp: 0 })
  })

  it('ครู: ความพร้อมเฉลี่ยจากครั้งแรก ข้อที่ผิดพร้อมคำตอบที่เลือก · แก้เฉลยแล้วตรวจใหม่ให้ รอบที่ทำค้างไม่หลุด', async () => {
    const x = await setup()
    const one = await x.run(x.cs[0], [0, 1, 2, 0]) // 75%
    await x.run(x.cs[0], [0, 1, 2, 3])
    await x.run(x.cs[1], [1, 1, 1, 0]) // 25%
    const doing = await x.start(x.cs[1])
    await x.put(x.cs[1], doing, 2, 2)
    const detail = async () => json(await getJson(`/api/teacher/practice/${x.id}`, x.cookie))
    let d = await detail()
    expect(d).toMatchObject({ paper: true, ready: { avg: 50, levels: [0, 1, 1] } })
    expect(d.items[3]).toMatchObject({ q: '', answered: 2, wrong: 2, fill: { answer: 'ง', common: [{ text: 'ก', n: 2 }] } })
    // เฉลยข้อ 4 พิมพ์ผิด ที่จริงคือ ก
    expect(await json(await putJson(`/api/teacher/practice/papers/${x.id}`, { ...PAPER, answers: [0, 1, 2, 0] }, x.cookie))).toEqual({ regraded: 3 })
    d = await detail()
    expect(d.ready).toEqual({ avg: 75, levels: [1, 1, 0] })
    expect(await x.get(x.cs[0], one.a)).toMatchObject({ correct: 4, marks: [true, true, true, true], solutions: [0, 1, 2, 0] })
    expect((await x.get(x.cs[1], doing)).answers).toEqual([null, null, 2, null])
    expect((await del(`/api/teacher/practice/papers/${x.id}`, x.cookie)).status).toBe(409)
  })

  it('ข้ออัตนัยต่อท้ายปรนัย: ตอบด้วยคำตอบสุดท้าย ตรวจตามค่า · เพิ่มข้อปรนัยทีหลัง คำตอบอัตนัยไม่เลื่อน', async () => {
    const fills = [{ answer: '1/2', unit: 'J' }, { answer: '(3, 4)' }]
    const x = await setup({ answers: [0, 1], fills })
    const [c] = x.cs
    const type = (a: string, index: number, text: string) => putJson(`/api/student/practice/attempts/${a}/answer`, { index, text }, c)
    const a = await x.start(c)
    const seen = await x.get(c, a)
    expect(seen.questions.map((q: { q: string; choices: string[] }) => [q.q, q.choices.length])).toEqual([['ข้อ 1', 4], ['ข้อ 2', 4], ['ข้อ 3', 0], ['ข้อ 4', 0]])
    expect(seen.questions[2].fill).toEqual({ unit: 'J' })
    expect(JSON.stringify(seen)).not.toContain('1/2')
    expect([(await x.put(c, a, 2, 0)).status, (await type(a, 0, '1')).status]).toEqual([400, 400])
    await x.put(c, a, 0, 0)
    await x.put(c, a, 1, 0)
    await type(a, 2, '0.5')
    expect((await x.finish(c, a)).status).toBe(409)
    await type(a, 3, '(4, 3)')
    expect(await json(await x.finish(c, a))).toMatchObject({ correct: 2, marks: [true, false, true, false], solutions: [0, 1, '1/2', '(3, 4)'], history: { tryNo: 1 } })
    const d = await json(await getJson(`/api/teacher/practice/${x.id}`, x.cookie))
    expect(d.items[3].fill).toMatchObject({ answer: '(3, 4)', common: [{ text: '(4, 3)', n: 1 }] })
    expect(await json(await getJson(`/api/teacher/practice/papers/${x.id}`, x.cookie))).toMatchObject({ answers: [0, 1], fills })

    const doing = await x.start(c)
    await type(doing, 3, '(3, 4)')
    // ครูเพิ่มปรนัยเป็น 3 ข้อ และแก้เฉลยอัตนัยข้อสุดท้าย
    expect(await json(await putJson(`/api/teacher/practice/papers/${x.id}`, { ...PAPER, answers: [0, 1, 2], fills: [fills[0], { answer: '(4, 3)' }] }, x.cookie))).toEqual({ regraded: 1 })
    expect(await x.get(c, a)).toMatchObject({ correct: 3, answers: [0, 0, null, '0.5', '(4, 3)'], marks: [true, false, null, true, true] })
    expect((await x.get(c, doing)).answers).toEqual([null, null, null, null, '(3, 4)'])
  })

  it('ข้อสอบที่มีแต่อัตนัยก็ได้', async () => {
    const x = await setup({ answers: [], fills: [{ answer: '9.8', unit: 'm/s^2' }] })
    const a = await x.start(x.cs[0])
    await putJson(`/api/student/practice/attempts/${a}/answer`, { index: 0, text: '9.8' }, x.cs[0])
    expect(await json(await x.finish(x.cs[0], a))).toMatchObject({ correct: 1, complete: true, exp: 5 })
  })
})
