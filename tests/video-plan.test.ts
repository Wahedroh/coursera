import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { todayBangkok } from '../src/shared/attendance'
import { addDays } from '../src/shared/leave'
import { mergeRanges, rangeSeconds, resumeAt, type SeenRange } from '../src/shared/videos'
import { todoRows } from '../src/shared/studentTodo'
import { getDb } from '../src/server/db/client'
import { remindVideos } from '../src/server/videos/notify'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
const VIDEO = { title: 'กฎของนิวตัน', description: '', url: 'https://youtu.be/dQw4w9WgXcQ' }
const today = todayBangkok()
const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+07:00`)

async function setup() {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const ids: string[] = []
  for (let i = 0; i < 4; i++) ids.push((await seedStudent(db(), classId, { firstName: `คน${i + 1}`, sortOrder: i + 1 })).id)
  const c = await Promise.all(ids.map((id) => studentCookie(id)))
  const clip = async (x: object = {}) => (await json(await postJson('/api/teacher/videos', { ...VIDEO, classIds: [classId], ...x }, { cookie }))).ids[0] as string
  return { cookie, classId, ids, c, clip }
}
async function attend(classId: string, date: string, status: Record<string, string>) {
  const day = `d-${classId}-${date}`
  await env.DB.prepare('INSERT OR IGNORE INTO attendance_days (id, class_id, date, created_at) VALUES (?, ?, ?, 1)').bind(day, classId, date).run()
  for (const [sid, s] of Object.entries(status))
    await env.DB.prepare(`INSERT INTO attendance_records (id, day_id, student_id, status, source, updated_at) VALUES (?, ?, ?, ?, 'teacher', 1)`).bind(`${day}-${sid}`, day, sid, s).run()
}
const notes = async (c: string): Promise<string[]> => (await json(await getJson('/api/student/push/notifications', c))).items.map((n: { title: string }) => n.title)
const allNotes = (c: string[]) => Promise.all(c.map(notes))

describe('ช่วงที่ดูแล้ว', () => {
  it('รวมช่วงที่ทับ/ติดกัน ตัดส่วนเกินความยาว', () => {
    expect(mergeRanges([[50, 60], [0, 10], [10, 20], [55, 200], [5, 5]], 100)).toEqual([[0, 20], [50, 100]])
    expect(rangeSeconds([[0, 20], [50, 100]])).toBe(70)
    const many = Array.from({ length: 300 }, (_, i): SeenRange => [i * 10, i * 10 + (i === 299 ? 9 : 1)])
    const kept = mergeRanges(many)
    expect(kept).toHaveLength(200)
    expect(kept[199]).toEqual([2990, 2999])
  })
  it('ดูต่อจากที่ค้าง · เพิ่งเริ่มหรือถึงท้ายคลิปแล้วเริ่มใหม่', () => {
    expect([resumeAt(5, 600), resumeAt(300, 600), resumeAt(590, 600), resumeAt(0, 0)]).toEqual([0, 300, 0, 0])
  })
})

describe('ดูต่อจากที่ค้าง', () => {
  it('ดูหลายครั้งนับรวมกัน จนถึงเกณฑ์ 90% ได้ EXP · จำวินาทีที่ค้าง', async () => {
    const { c, clip, cookie } = await setup()
    const id = await clip()
    const save = async (seen: SeenRange[], position: number) => (await json(await postJson(`/api/student/videos/${id}/progress`, { watchedSeconds: rangeSeconds(seen), durationSeconds: 100, seen, position }, { cookie: c[0] }))).percent
    expect(await save([[0, 40]], 40)).toBe(40)
    expect(await save([[40, 60]], 60)).toBe(60) // อีกเครื่องส่งแค่ช่วงของตัวเองก็รวมให้
    expect(await save([[50, 60]], 12)).toBe(60) // ดูช่วงเดิมซ้ำไม่เพิ่ม
    expect(await json(await getJson(`/api/student/videos/${id}`, c[0]))).toMatchObject({ percent: 60, seen: [[0, 60]], position: 12, durationSeconds: 100, rewarded: false })
    expect((await json(await getJson('/api/student/videos', c[0])))[0]).toMatchObject({ id, percent: 60 })
    const watch = (seen: SeenRange[]) => postJson(`/api/student/videos/${id}/watched`, { watchedSeconds: rangeSeconds(seen), durationSeconds: 100, seen, position: 99 }, { cookie: c[0] })
    expect((await watch([[60, 80]])).status).toBe(400) // รวม 80%
    expect(await json(await watch([[80, 92]]))).toMatchObject({ awarded: true })
    const v = await json(await getJson(`/api/teacher/videos/${id}/viewers`, cookie))
    expect(v.viewers[0]).toMatchObject({ percent: 92, rewarded: true, waiting: false })
  })

  it('ข้อมูลเดิมที่ไม่มีช่วง: ถือว่าดูตั้งแต่ต้นถึงวินาทีนั้น ดูต่อแล้วรวมกันได้ · เปลี่ยนลิงก์คลิป = เริ่มนับช่วงใหม่ เปอร์เซ็นต์เดิมไม่หาย', async () => {
    const { c, clip, cookie } = await setup()
    const id = await clip()
    await postJson(`/api/student/videos/${id}/progress`, { watchedSeconds: 50, durationSeconds: 100 }, { cookie: c[0] })
    expect(await json(await getJson(`/api/student/videos/${id}`, c[0]))).toMatchObject({ percent: 50, seen: [[0, 50]], position: 50 })
    expect(await json(await postJson(`/api/student/videos/${id}/progress`, { watchedSeconds: 20, durationSeconds: 100, seen: [[50, 70]], position: 70 }, { cookie: c[0] }))).toEqual({ percent: 70 })
    await putJson(`/api/teacher/videos/${id}`, { ...VIDEO, title: 'ชื่อใหม่' }, cookie)
    expect((await json(await getJson(`/api/student/videos/${id}`, c[0]))).position).toBe(70)
    await putJson(`/api/teacher/videos/${id}`, { ...VIDEO, url: 'https://youtu.be/abcdefghijk' }, cookie)
    expect(await json(await getJson(`/api/student/videos/${id}`, c[0]))).toMatchObject({ percent: 70, seen: [], position: 0 })
  })
})

describe('คลิปของวันที่ไม่ได้มาเรียน', () => {
  it('เฉพาะคนที่ขาด/ลา/ป่วย ได้แจ้งเตือน · คนที่มาไม่ได้ · ครูเห็นว่าใครยังไม่ดู', async () => {
    const { classId, ids, c, clip, cookie } = await setup()
    const day = addDays(today, -1)
    await attend(classId, day, { [ids[0]]: 'absent', [ids[1]]: 'leave', [ids[2]]: 'present', [ids[3]]: 'late' })
    const r = await json(await getJson(`/api/teacher/classes/${classId}/missed?date=${day}`, cookie))
    expect([r.checked, r.students.map((s: { no: number; status: string }) => [s.no, s.status])]).toEqual([true, [[1, 'absent'], [2, 'leave']]])
    expect(await json(await getJson(`/api/teacher/classes/${classId}/missed?date=${today}`, cookie))).toEqual({ checked: false, students: [] })
    expect((await getJson(`/api/teacher/classes/${classId}/missed?date=x`, cookie)).status).toBe(400)

    const id = await clip({ taughtOn: day, audience: 'absent', dueOn: addDays(today, 3) })
    const got = await allNotes(c)
    expect(got.map((x) => x.length)).toEqual([1, 1, 0, 0])
    expect(got[0][0]).toContain('คลิปวันที่ไม่ได้มาเรียน')
    // ทุกคนยังเปิดดูได้ แต่กำหนดดูแสดงเฉพาะคนที่ต้องดู
    expect((await json(await getJson('/api/student/videos', c[0])))[0]).toMatchObject({ missed: true, taughtOn: day, dueOn: addDays(today, 3) })
    expect((await json(await getJson('/api/student/videos', c[2])))[0]).toMatchObject({ missed: false, taughtOn: day, dueOn: null })
    // หน้าแรก: ขึ้นใน "วันนี้ต้องทำ" เฉพาะคนที่ต้องดู
    const cards = await json(await getJson('/api/student/home-cards', c[0]))
    expect(cards.clips).toEqual([{ id, title: VIDEO.title, missed: true, taughtOn: day, dueOn: addDays(today, 3) }])
    expect(todoRows({ assignments: [], announcements: [], practice: [], feeOwed: 0, cards }, Date.now())).toEqual([expect.objectContaining({ key: `clip-${id}`, to: `/me/videos/${id}` })])
    expect((await json(await getJson('/api/student/home-cards', c[2]))).clips).toEqual([])

    await postJson(`/api/student/videos/${id}/watched`, { watchedSeconds: 95, durationSeconds: 100 }, { cookie: c[1] })
    expect((await json(await getJson('/api/student/home-cards', c[1]))).clips).toEqual([])
    const [v] = await json(await getJson(`/api/teacher/classes/${classId}/videos`, cookie))
    expect(v).toMatchObject({ taughtOn: day, audience: 'absent', missed: { total: 2, done: 1 } })
    const w = await json(await getJson(`/api/teacher/videos/${id}/viewers`, cookie))
    expect(w.viewers.map((x: { no: number; missed: string | null; waiting: boolean }) => [x.no, x.missed, x.waiting])).toEqual([[2, 'leave', false], [1, 'absent', true], [3, null, false], [4, null, false]])
  })

  it('ทั้งห้องต้องดู: คนขาดได้ข้อความเฉพาะ คนอื่นได้ "คลิปใหม่" · ไม่ระบุวัน = เหมือนเดิม', async () => {
    const { classId, ids, c, clip } = await setup()
    await attend(classId, today, { [ids[0]]: 'sick', [ids[1]]: 'present' })
    await clip({ taughtOn: today, audience: 'all' })
    const got = await allNotes(c)
    expect(got.map((x) => x.length)).toEqual([1, 1, 1, 1])
    expect(got[0][0]).toContain('ไม่ได้มาเรียน')
    expect(got[1][0]).toBe('🎬 คลิปใหม่')
    // ไม่ระบุวันแต่ส่ง audience มา → นับเป็นทั้งห้อง
    await clip({ audience: 'absent' })
    expect((await allNotes(c)).map((x) => x.length)).toEqual([2, 2, 2, 2])
  })

  it('เช็กชื่อหลังลงคลิป → รอบต้นชั่วโมงแจ้งคนที่ขาดครั้งเดียว · คลิปที่ซ่อนไม่แจ้ง', async () => {
    const { classId, ids, c, clip, cookie } = await setup()
    const id = await clip({ taughtOn: today, audience: 'absent' })
    const hidden = await clip({ taughtOn: today, audience: 'absent', title: 'ร่าง', publishMode: 'draft' })
    expect((await allNotes(c)).flat()).toEqual([])
    await attend(classId, today, { [ids[0]]: 'absent', [ids[1]]: 'present' })
    expect(await remindVideos(db(), at(today, '10:00'))).toBe(1)
    expect(await remindVideos(db(), at(today, '11:00'))).toBe(0)
    expect((await allNotes(c)).map((x) => x.length)).toEqual([1, 0, 0, 0])
    // ร่าง → เผยแพร่: แจ้งคนขาดของคลิปนั้น
    await putJson(`/api/teacher/videos/${hidden}/published`, { published: true }, cookie)
    expect((await notes(c[0])).length).toBe(2)
    // แก้ชื่อคลิปโดยไม่ส่งวันมา: วันเดิมไม่หาย และไม่แจ้งซ้ำ
    await putJson(`/api/teacher/videos/${id}`, { ...VIDEO, title: 'แก้ชื่อ' }, cookie)
    const list = await json(await getJson(`/api/teacher/classes/${classId}/videos`, cookie))
    expect(list.find((x: { id: string }) => x.id === id)).toMatchObject({ title: 'แก้ชื่อ', taughtOn: today, audience: 'absent' })
    expect((await allNotes(c)).map((x) => x.length)).toEqual([2, 0, 0, 0])
  })

  it('เพิ่มวันที่เรียนทีหลัง → แจ้งเฉพาะคนที่ขาด ไม่แจ้งทั้งห้องซ้ำ', async () => {
    const { classId, ids, c, clip, cookie } = await setup()
    await attend(classId, today, { [ids[0]]: 'absent', [ids[1]]: 'present' })
    const id = await clip()
    await putJson(`/api/teacher/videos/${id}`, { ...VIDEO, taughtOn: today, audience: 'absent' }, cookie)
    expect((await allNotes(c)).map((x) => x.length)).toEqual([2, 1, 1, 1])
  })

  it('คัดลอกไปห้องอื่น: ไม่เอาวันที่เรียนกับกำหนดดูของห้องเดิมไปด้วย', async () => {
    const { clip, cookie } = await setup()
    const b = (await seedClass(db())).classId
    const id = await clip({ taughtOn: today, audience: 'absent', dueOn: today })
    await postJson('/api/teacher/copy', { type: 'video', ids: [id], classIds: [b] }, { cookie })
    expect((await json(await getJson(`/api/teacher/classes/${b}/videos`, cookie)))[0]).toMatchObject({ taughtOn: null, audience: 'all', dueOn: null, missed: null })
  })
})

describe('เตือนคนที่ยังไม่ดู', () => {
  it('17:00 ก่อนวันสุดท้าย และวันสุดท้าย เฉพาะคนที่ยังไม่ดู · เวลาอื่น/เลยวันแล้วไม่เตือน', async () => {
    const { c, clip, ids } = await setup()
    const due = addDays(today, 2)
    const id = await clip({ dueOn: due })
    await postJson(`/api/student/videos/${id}/watched`, { watchedSeconds: 95, durationSeconds: 100 }, { cookie: c[0] })
    await postJson(`/api/student/videos/${id}/progress`, { watchedSeconds: 30, durationSeconds: 100 }, { cookie: c[1] })
    await env.DB.prepare('DELETE FROM notifications').run()
    expect(await remindVideos(db(), at(today, '17:00'))).toBe(0)
    expect(await remindVideos(db(), at(addDays(due, -1), '16:00'))).toBe(0)
    expect(await remindVideos(db(), at(addDays(due, -1), '17:00'))).toBe(3)
    expect(await remindVideos(db(), at(addDays(due, -1), '18:00'))).toBe(0)
    expect(await remindVideos(db(), at(due, '17:02'))).toBe(3)
    expect(await remindVideos(db(), at(addDays(due, 1), '17:00'))).toBe(0)
    const rows = (await env.DB.prepare('SELECT student_id AS s, title FROM notifications ORDER BY created_at').all<{ s: string; title: string }>()).results
    expect(rows.filter((r) => r.s === ids[0])).toEqual([])
    expect(rows.filter((r) => r.s === ids[1]).map((r) => r.title)).toEqual(['⏰ ดูคลิปย้อนหลังภายในพรุ่งนี้', '⏰ วันนี้วันสุดท้าย: ดูคลิปย้อนหลัง'])
  })

  it('ครูกดเตือนเอง: เฉพาะคนที่ต้องดูและยังไม่ดู · วันละครั้ง · คลิปที่ซ่อนเตือนไม่ได้ · นักเรียนกดไม่ได้', async () => {
    const { classId, ids, c, clip, cookie } = await setup()
    await attend(classId, today, { [ids[0]]: 'absent', [ids[1]]: 'leave', [ids[2]]: 'present' })
    const id = await clip({ taughtOn: today, audience: 'absent' })
    await postJson(`/api/student/videos/${id}/watched`, { watchedSeconds: 95, durationSeconds: 100 }, { cookie: c[1] })
    const remind = (k: string) => postJson(`/api/teacher/videos/${id}/remind`, {}, { cookie: k })
    expect(await json(await remind(cookie))).toEqual({ sent: 1 })
    expect(await json(await remind(cookie))).toEqual({ sent: 0 })
    expect((await allNotes(c)).map((x) => x.length)).toEqual([2, 1, 0, 0])
    expect((await remind(c[0])).status).toBe(401)
    await putJson(`/api/teacher/videos/${id}/published`, { published: false }, cookie)
    expect((await remind(cookie)).status).toBe(400)
  })
})
