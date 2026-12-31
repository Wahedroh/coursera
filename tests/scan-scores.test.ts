import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { classify, type GroupRead } from '../src/shared/omr/read'
import { layoutOf } from '../src/shared/omr/layout'
import { toAnswers } from '../src/client/lib/sheetAnswers'
import { canBubble, earnedAt, itemScore, parseKeyText, rawOf, scanKeySchema, slotOf, stateOf, todoOf, totalOf, workValues, type ScanBook, type ScanKey, type SheetInput } from '../src/shared/scanScore'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent } from './helpers'

// ปรนัย 4 (ข้อ 3 ไม่นับ) · อัตนัย 2 · แสดงวิธีทำ 2 (เต็ม 2.5 และ 3)
const KEY: ScanKey = { parts: { mc: 4, num: 2, work: 2 }, mc: ['A', 'BD', '', 'ABCDE'], num: [{ answer: '0.5' }, { answer: '9.8', tol: 0.1 }], work: [2.5, 3], mcPoints: 1, numPoints: 2 }
const FULL = ['A', 'D', '', '', '1/2', '9.7', '5', '3']

describe('คิดคะแนนจากกระดาษ', () => {
  it('คะแนนเต็มไม่นับข้อที่ไม่มีเฉลย · เลขข้อเรียงต่อกันข้ามส่วน', () => {
    expect(totalOf(KEY)).toBe(12.5)
    expect([4, 5, 6, 7, 8].map((q) => slotOf(KEY.parts, q))).toEqual([{ kind: 'mc', i: 3 }, { kind: 'num', i: 0 }, { kind: 'num', i: 1 }, { kind: 'work', i: 0 }, { kind: 'work', i: 1 }])
  })
  it('ถูกได้หลายคำตอบ · ให้คะแนนทุกคน (เว้นว่างก็ได้) · เศษส่วน=ทศนิยม · คลาดเคลื่อนได้ตามที่ตั้ง', () => {
    expect(rawOf(KEY, FULL)).toBe(12.5)
    expect([1, 2, 3, 4, 5, 6].map((q) => earnedAt(KEY, ['B', 'C', 'A', '', '0.6', '9.6', '', ''], q))).toEqual([0, 0, null, 1, 0, 0])
    expect(earnedAt(KEY, ['', '', '', '', '', '', '', ''], 5)).toBe(0)
  })
  it('วงคะแนนครู: เต็ม 2.5 วงละ 0.5 · เต็ม 3 วงละ 1 · เต็ม 10 วงละ 2', () => {
    expect(workValues(2.5)).toEqual([0, 0.5, 1, 1.5, 2, 2.5])
    expect(workValues(3)).toEqual([0, 1, 2, 3])
    expect(workValues(10)).toEqual([0, 2, 4, 6, 8, 10])
    expect(earnedAt(KEY, ['', '', '', '', '', '', '3', ''], 7)).toBe(1.5)
  })
  it('เทียบสัดส่วนเป็นคะแนนเต็มของรายการ ปัด 2 ตำแหน่ง', () => {
    expect(itemScore(KEY, FULL, 20)).toBe(20)
    expect(itemScore({ ...KEY, parts: { mc: 3, num: 0, work: 0 }, mc: ['A', 'A', 'A'], num: [], work: [] }, ['A', 'B', 'B'], 10)).toBe(3.33)
  })
  it('ช่องคะแนนครูที่ยังไม่ฝน/ฝนเกินเต็ม ต้องให้ครูดู ไม่นับเป็น 0 เอง · ข้อที่ไม่นับไม่ถามครู', () => {
    const s = { answers: ['A', 'B', '', 'A', '', '', '', '4'], asks: [{ q: 3, why: 'double' as const, read: 'AB' }, { q: 6, why: 'format' as const, read: '9.' }] }
    expect(todoOf(KEY, s).map((t) => [t.q, t.why])).toEqual([[6, 'format'], [7, 'unmarked'], [8, 'over']])
    expect(stateOf(KEY, 20, { score: null, absent: false }, s).kind).toBe('todo')
    expect(stateOf(KEY, 20, { score: 20, absent: false }, { answers: FULL, asks: [] })).toEqual({ kind: 'done', paper: 20 })
    expect(stateOf(KEY, 20, { score: 12, absent: false }, { answers: FULL, asks: [] })).toEqual({ kind: 'differs', paper: 20 })
  })
  it('เฉลยที่ฝนบนกระดาษไม่ได้ จำนวนข้อไม่ตรง หรือไม่มีคะแนนเลย บันทึกไม่ได้', () => {
    expect(['-12.5', '.5', '1/2', '99999'].every(canBubble)).toBe(true)
    expect(['123456', '10 J', '1/0', '1-2', ''].some(canBubble)).toBe(false)
    expect(scanKeySchema.safeParse(KEY).success).toBe(true)
    expect(scanKeySchema.safeParse({ ...KEY, mc: ['A'] }).success).toBe(false)
    expect(scanKeySchema.safeParse({ ...KEY, mc: ['DB', '', '', ''] }).success).toBe(false)
    expect(scanKeySchema.safeParse({ parts: { mc: 1, num: 0, work: 0 }, mc: [''], num: [], work: [], mcPoints: 1, numPoints: 1 }).success).toBe(false)
  })
  it('พิมพ์เฉลยรวดเดียว: อังกฤษ ไทย ตัวเลข', () => {
    expect(parseKeyText('ab CDE')).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(parseKeyText('ก ข,ค ง จ')).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(parseKeyText('1 5')).toEqual(['A', 'E'])
    expect(parseKeyText('ABX')).toBeNull()
  })
  it('ผลอ่านวง: ไม่แน่ใจ = เว้นไว้และบอกสิ่งที่เห็น · ไม่ฝนเลยทั้งแผ่น = ถามครู', () => {
    const { groups } = layoutOf({ mc: 2, num: 1, work: 0 })!
    const blank = (n: number): GroupRead => ({ status: 'blank', pick: null, fill: Array(n).fill(0), seen: [] })
    const read = groups.map((g) => blank(g.labels.length))
    expect(toAnswers(read, groups)).toEqual({ answers: ['', '', ''], asks: [{ q: 0, why: 'empty', read: '' }] })
    read[0] = { status: 'review', pick: 0, why: 'double', fill: [1, 0, 0.8, 0, 0], seen: [0, 2] }
    read[1] = { status: 'ok', pick: 4, fill: [0, 0, 0, 0, 1], seen: [4] }
    const ink = groups.map((g, i) => g.labels.map((l) => (i === 2 && l === '-' ? 0.6 : i === 3 && l === '7' ? 0.6 : 0.1)))
    const dark = classify({ mean: ink, peak: ink, rim: ink.map((r) => r.map(() => 0)) }, groups)
    read[2] = dark[2]
    read[3] = dark[3]
    expect(toAnswers(read, groups)).toEqual({ answers: ['', 'E', '-7'], asks: [{ q: 1, why: 'double', read: 'AC' }] })
  })
})

describe('ลงสมุดคะแนน', () => {
  beforeEach(resetDb)
  async function setup() {
    const db = getDb(env)
    const cookie = await loginTeacher()
    const { classId } = await seedClass(db)
    const a = await seedStudent(db, classId, { zipgradeId: '101' })
    const b = await seedStudent(db, classId, { zipgradeId: '102' })
    const { ids } = await json(await postJson('/api/teacher/score-items', { title: 'สอบ', category: 'quiz', maxScore: 25, takenOn: '2026-10-20', classIds: [classId] }, { cookie }))
    const url = `/api/teacher/score-items/${ids[0]}`
    const book = async (): Promise<ScanBook> => json(await getJson(`${url}/scan`, cookie))
    const scoreOf = async (id: string) => (await book()).students.find((s) => s.id === id)!
    const send = (id: string, s: Partial<SheetInput>) => putJson(`${url}/scan/sheets/${id}`, { answers: FULL, asks: [], ...s }, cookie)
    return { cookie, classId, a, b, url, itemId: ids[0] as string, book, scoreOf, send }
  }

  it('สแกน → ลงคะแนนเอง · สแกนซ้ำแทนของเดิม · แก้เฉลยคิดใหม่ให้ · คะแนนที่ครูแก้เองไม่ถูกทับ', async () => {
    const x = await setup()
    expect((await x.send(x.a.id, {})).status).toBe(404)
    expect((await putJson(`${x.url}/scan/key`, KEY, x.cookie)).status).toBe(200)
    expect((await json(await x.send(x.a.id, {}))).student).toEqual({ score: 25, absent: false })
    const worse = ['B', ...FULL.slice(1)]
    expect((await json(await x.send(x.a.id, { answers: worse }))).student.score).toBe(23)
    expect((await json(await x.send(x.b.id, { answers: worse }))).student.score).toBe(23)
    // ครูแก้คะแนน b เอง
    await putJson(`${x.url}/scores/${x.b.id}`, { score: 24, absent: false, note: 'ให้เพิ่ม' }, x.cookie)
    await putJson(`${x.url}/scan/key`, { ...KEY, mc: ['AB', 'BD', '', 'ABCDE'] }, x.cookie)
    expect((await x.scoreOf(x.a.id)).score).toBe(25)
    expect((await x.scoreOf(x.b.id)).score).toBe(24)
    // เปลี่ยนคะแนนเต็ม → เทียบสัดส่วนใหม่เฉพาะที่มาจากกระดาษ
    const r = await json(await putJson(x.url, { title: 'สอบ', category: 'quiz', maxScore: 50, takenOn: '2026-10-20', makeupDays: 14 }, x.cookie))
    expect(r.rescored).toBe(1)
    expect((await x.scoreOf(x.a.id)).score).toBe(50)
    expect((await x.scoreOf(x.b.id)).score).toBe(24)
    // ยืนยันแทนที่ → ลงคะแนนจากกระดาษ หมายเหตุครูคงเดิม
    expect((await json(await x.send(x.b.id, { answers: worse }))).student.score).toBe(24)
    expect((await json(await x.send(x.b.id, { answers: worse, overwrite: true }))).student.score).toBe(50)
    const sheet = await json(await getJson(x.url, x.cookie))
    expect(sheet.students.find((s: { id: string }) => s.id === x.b.id).note).toBe('ให้เพิ่ม')
  })

  it('มีข้อที่ครูต้องดู → เก็บคำตอบไว้ ยังไม่ลงคะแนน · ขาดสอบ/มีคะแนนกรอกเอง → ไม่ทับ', async () => {
    const x = await setup()
    await putJson(`${x.url}/scan/key`, KEY, x.cookie)
    const ask = [{ q: 1, why: 'double', read: 'AB' }] as const
    expect((await json(await x.send(x.a.id, { answers: ['', ...FULL.slice(1)], asks: [...ask] }))).student.score).toBeNull()
    expect((await x.book()).sheets).toEqual([{ studentId: x.a.id, answers: ['', ...FULL.slice(1)], asks: ask, applied: null }])
    expect((await json(await x.send(x.a.id, {}))).student.score).toBe(25)
    await putJson(`${x.url}/scores/${x.b.id}`, { score: null, absent: true, note: '' }, x.cookie)
    expect((await json(await x.send(x.b.id, {}))).student).toEqual({ score: null, absent: true })
    expect((await json(await x.send(x.b.id, { overwrite: true }))).student).toEqual({ score: 25, absent: false })
  })

  it('คำตอบไม่ตรงแบบกระดาษ คนนอกห้อง และเปลี่ยนจำนวนข้อหลังสแกน ถูกปฏิเสธ', async () => {
    const x = await setup()
    await putJson(`${x.url}/scan/key`, KEY, x.cookie)
    expect((await x.send(x.a.id, { answers: ['A'] })).status).toBe(400)
    expect((await x.send(x.a.id, { answers: ['9', ...FULL.slice(1)] })).status).toBe(400)
    expect((await x.send('nobody', {})).status).toBe(404)
    const small = { ...KEY, parts: { mc: 4, num: 0, work: 0 }, num: [], work: [] }
    expect((await putJson(`${x.url}/scan/key`, small, x.cookie)).status).toBe(200)
    await x.send(x.a.id, { answers: ['A', 'B', '', ''] })
    expect((await putJson(`${x.url}/scan/key`, KEY, x.cookie)).status).toBe(409)
  })

  it('คัดลอกรายการไปห้องอื่น เฉลยตามไป · ลบรายการแล้วเฉลยกับกระดาษหายด้วย · ต้องเป็นครู', async () => {
    const x = await setup()
    await putJson(`${x.url}/scan/key`, KEY, x.cookie)
    await x.send(x.a.id, {})
    const other = await seedClass(getDb(env), { name: 'ห้องสอง' })
    await postJson('/api/teacher/copy', { type: 'score-item', ids: [x.itemId], classIds: [other.classId] }, { cookie: x.cookie })
    const made = await json(await getJson(`/api/teacher/classes/${other.classId}/score-items`, x.cookie))
    const copy: ScanBook = await json(await getJson(`/api/teacher/score-items/${made[0].id}/scan`, x.cookie))
    expect(copy.key).toEqual(KEY)
    expect(copy.sheets).toEqual([])
    expect(copy.others.map((o) => o.id)).toEqual([x.itemId])
    expect((await getJson(`${x.url}/scan`)).status).toBe(401)
    expect((await SELF_DELETE(x.url, x.cookie)).status).toBe(200)
    const left = await env.DB.prepare('SELECT (SELECT count(*) FROM scan_sheets) AS s, (SELECT count(*) FROM scan_keys) AS k').first()
    expect(left).toEqual({ s: 0, k: 1 })
  })

  async function SELF_DELETE(path: string, cookie: string) {
    const { SELF } = await import('cloudflare:test')
    return SELF.fetch(`http://x${path}`, { method: 'DELETE', headers: { cookie } })
  }
})
