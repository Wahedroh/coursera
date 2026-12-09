import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { studentAvatars } from '../src/server/db/schema'
import { purgeChat, studentSend } from '../src/server/chat/service'
import { chatOpenAt, findBadWord, mentionsIn } from '../src/shared/chat'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
/** รหัสข้อผิดพลาดจาก service (HTTPException) */
const codeOf = async (p: Promise<unknown>) => p.then(() => null, async (e: { getResponse: () => Response }) => ((await e.getResponse().json()) as { error: { code: string } }).error.code)
beforeEach(resetDb)
const ALL_DAY = { from: '00:00', to: '00:00', words: [] as string[] }

describe('หลักการ', () => {
  it('กรองคำหยาบ: หลบด้วยช่องว่าง/จุดไม่ได้ · คำปกติที่มีบางส่วนคล้ายไม่โดน · คำของครู', () => {
    expect(findBadWord('ไอ้ ค.ว.ย')).toBe('ควย')
    expect(findBadWord('F u c k')).toBe('fuck')
    expect(findBadWord('หีบเหล็กใบนี้หนักมาก')).toBeNull()
    expect(findBadWord('สวัสดีครับ')).toBeNull()
    expect(findBadWord('ไอ้ อ้วน', ['ไอ้อ้วน'])).toBe('ไอ้อ้วน')
  })
  it('ช่วงเวลาคุยได้ (ข้ามเที่ยงคืนได้ · เท่ากัน = ทั้งวัน)', () => {
    expect(chatOpenAt('06:00', '21:00', 6 * 60)).toBe(true)
    expect(chatOpenAt('06:00', '21:00', 21 * 60)).toBe(false)
    expect(chatOpenAt('06:00', '21:00', 5 * 60 + 59)).toBe(false)
    expect(chatOpenAt('20:00', '02:00', 60)).toBe(true)
    expect(chatOpenAt('00:00', '00:00', 3 * 60)).toBe(true)
  })
  it('@ชื่อ', () => {
    expect(mentionsIn('@มานี ไปกินข้าว @Bee')).toEqual(['มานี', 'bee'])
  })
})

async function setup() {
  const teacher = await loginTeacher()
  const { classId } = await seedClass(db(), { name: 'ห้องแชท ชั้น 4' })
  const a = await seedStudent(db(), classId, { firstName: 'มานี', lastName: 'มีนา' })
  const b = await seedStudent(db(), classId, { firstName: 'ปิติ', lastName: 'พอใจ' })
  await db().insert(studentAvatars).values({ studentId: b.id, nickname: 'ติ', config: {}, updatedAt: Date.now() })
  const other = await seedClass(db(), { name: 'ห้องอื่น' })
  const x = await seedStudent(db(), other.classId, { firstName: 'ห้องอื่น' })
  return { teacher, classId, a, b, ac: await studentCookie(a.id), bc: await studentCookie(b.id), x, xc: await studentCookie(x.id) }
}
const room = async (c: string) => json(await getJson('/api/student/chat', c))

it('ครูยังไม่เปิด = นักเรียนส่งไม่ได้ · เปิดแล้วคุยกันในห้องเดียวกัน เห็นชื่อผู้ส่ง (ไม่มีนามสกุล) · ห้องอื่นไม่เห็น · ครูโพสต์แจ้งทั้งห้อง', async () => {
  const { teacher, classId, ac, bc, xc, a } = await setup()
  expect(await room(ac)).toMatchObject({ enabled: false, messages: [] })
  expect((await postJson('/api/student/chat', { body: 'สวัสดี' }, { cookie: ac })).status).toBe(403)
  expect(await json(await getJson('/api/teacher/classes/' + classId + '/chat/settings', teacher))).toEqual({ enabled: false, from: '06:00', to: '21:00', words: [] })

  expect((await putJson(`/api/teacher/classes/${classId}/chat/settings`, { enabled: true, ...ALL_DAY }, teacher)).status).toBe(200)
  expect((await postJson('/api/student/chat', { body: 'สวัสดีทุกคน' }, { cookie: ac })).status).toBe(200)
  expect((await postJson('/api/student/chat', { body: '   ' }, { cookie: bc })).status).toBe(400)
  expect((await postJson('/api/student/chat', { body: 'x'.repeat(501) }, { cookie: bc })).status).toBe(400)
  await postJson('/api/student/chat', { body: 'หวัดดี @มานี' }, { cookie: bc })
  expect((await json(await getJson('/api/student/chat/unread', ac))).unread).toBe(1)
  const r = await room(ac)
  expect(r.messages.map((m: { author: { name: string }; body: string; mine: boolean }) => [m.author.name, m.body, m.mine])).toEqual([
    ['มานี', 'สวัสดีทุกคน', true],
    ['ปิติ (ติ)', 'หวัดดี @มานี', false],
  ])
  expect(JSON.stringify(r)).not.toContain('มีนา')
  expect((await json(await getJson('/api/student/chat/unread', ac))).unread).toBe(0)
  // @มานี → มานีได้แจ้งเตือน
  const box = await json(await getJson('/api/student/push/notifications', ac))
  expect(box.items[0]).toMatchObject({ title: '💬 ปิติ พูดถึงคุณในแชทห้อง', url: '/me/chat' })
  // ห้องอื่นไม่เห็น
  expect((await room(xc)).messages).toEqual([])

  // ถามซ้ำด้วยเวอร์ชันเดิม = ไม่ส่งข้อความซ้ำ
  expect((await json(await getJson(`/api/student/chat?v=${encodeURIComponent(r.version)}`, ac))).messages).toBeNull()

  await postJson(`/api/teacher/classes/${classId}/chat`, { body: 'พรุ่งนี้สอบนะ' }, { cookie: teacher })
  const tr = await json(await getJson(`/api/teacher/classes/${classId}/chat`, teacher))
  expect(tr.messages.at(-1)).toMatchObject({ author: { kind: 'teacher', name: 'ครู' }, body: 'พรุ่งนี้สอบนะ', mine: true })
  expect(tr.students.map((s: { name: string }) => s.name)).toEqual(expect.arrayContaining(['มานี', 'ปิติ (ติ)']))
  expect((await json(await getJson('/api/student/push/notifications', ac))).items[0].title).toBe('💬 ครูโพสต์ในแชทห้อง')
  void a
})

it('ส่งรัวไม่ได้ · นอกเวลาส่งไม่ได้ (ครูส่งได้) · คำหยาบถูกบล็อกและแจ้งครู', async () => {
  const { teacher, classId, a, ac } = await setup()
  await putJson(`/api/teacher/classes/${classId}/chat/settings`, { enabled: true, ...ALL_DAY, words: ['ไอ้อ้วน'] }, teacher)
  await postJson('/api/student/chat', { body: 'หนึ่ง' }, { cookie: ac })
  expect((await postJson('/api/student/chat', { body: 'สอง' }, { cookie: ac })).status).toBe(429)
  const t = Date.now() + 10_000
  expect(await codeOf(studentSend(db(), a.id, classId, 'ไอ้ อ้วน', t))).toBe('chat_blocked')
  const inbox = await json(await getJson('/api/teacher/notifications', teacher))
  expect(inbox.items[0]).toMatchObject({ title: '🚫 แชทถูกบล็อก (คำไม่สุภาพ) · ห้องแชท ชั้น 4', body: 'มานี: ไอ้ อ้วน', url: `/teacher/classes/${classId}/chat` })
  expect((await room(ac)).messages).toHaveLength(1)

  await putJson(`/api/teacher/classes/${classId}/chat/settings`, { enabled: true, from: '06:00', to: '21:00', words: [] }, teacher)
  // วันในอนาคต (ไม่ผูกกับวันที่รันเทสต์)
  const day = new Date(Date.now() + 7 * 3600_000 + 2 * 86400_000).toISOString().slice(0, 10)
  const night = Date.parse(`${day}T22:30:00+07:00`)
  expect(await codeOf(studentSend(db(), a.id, classId, 'ยังไม่นอน', night))).toBe('chat_hours')
  expect((await studentSend(db(), a.id, classId, 'ตื่นแล้ว', night + 7 * 3600_000 + 35 * 60_000)).id).toBeTruthy()
})

it('ลบ: นักเรียนลบได้เฉพาะของตัวเอง ครูลบได้ทุกข้อความ (ขึ้นว่าถูกลบ) · รายงาน → ครูได้แจ้งเตือน · ห้ามส่งรายคน (ยังอ่านได้) แล้วปลดได้', async () => {
  const { teacher, classId, a, b, ac, bc, xc } = await setup()
  await putJson(`/api/teacher/classes/${classId}/chat/settings`, { enabled: true, ...ALL_DAY }, teacher)
  const { id: m1 } = await json(await postJson('/api/student/chat', { body: 'ข้อความแรง ๆ' }, { cookie: ac }))
  const { id: m2 } = await json(await postJson('/api/student/chat', { body: 'ลบทีหลัง' }, { cookie: bc }))
  expect((await del(`/api/student/chat/${m2}`, ac)).status).toBe(403)
  expect((await del(`/api/student/chat/${m2}`, bc)).status).toBe(200)

  expect((await postJson(`/api/student/chat/${m1}/report`, {}, { cookie: ac })).status).toBe(400)
  expect((await postJson(`/api/student/chat/${m1}/report`, {}, { cookie: xc })).status).toBe(404)
  expect((await postJson(`/api/student/chat/${m1}/report`, {}, { cookie: bc })).status).toBe(200)
  await postJson(`/api/student/chat/${m1}/report`, {}, { cookie: bc })
  const inbox = await json(await getJson('/api/teacher/notifications', teacher))
  expect(inbox.items.filter((n: { title: string }) => n.title.startsWith('🚩'))).toEqual([expect.objectContaining({ body: 'มานี: ข้อความแรง ๆ' })])
  const tr = await json(await getJson(`/api/teacher/classes/${classId}/chat`, teacher))
  expect(tr.messages.find((m: { id: string }) => m.id === m1).reports).toBe(1)
  expect((await room(bc)).messages.find((m: { id: string }) => m.id === m1).reportedByMe).toBe(true)

  expect((await del(`/api/teacher/chat/messages/${m1}`, teacher)).status).toBe(200)
  const after = (await room(bc)).messages
  expect(after.map((m: { body: string | null; deleted: string | null }) => [m.body, m.deleted])).toEqual([
    [null, 'teacher'],
    [null, 'self'],
  ])

  expect((await putJson(`/api/teacher/chat/mutes/${a.id}`, { hours: 24 }, teacher)).status).toBe(200)
  const r = await room(ac)
  expect(r.mutedUntil).toBeGreaterThan(Date.now())
  expect(r.messages).toHaveLength(2)
  expect((await postJson('/api/student/chat', { body: 'ขอโทษครับ' }, { cookie: ac })).status).toBe(403)
  expect((await json(await getJson(`/api/teacher/classes/${classId}/chat`, teacher))).mutes).toEqual([expect.objectContaining({ studentId: a.id, name: 'มานี' })])
  await putJson(`/api/teacher/chat/mutes/${a.id}`, { hours: null }, teacher)
  expect((await room(ac)).mutedUntil).toBe(-1)
  expect((await del(`/api/teacher/chat/mutes/${a.id}`, teacher)).status).toBe(200)
  expect((await studentSend(db(), a.id, classId, 'ขอโทษครับ', Date.now() + 10_000)).id).toBeTruthy()
  // นักเรียนเรียก API ครูไม่ได้
  expect((await putJson(`/api/teacher/chat/mutes/${b.id}`, { hours: 1 }, ac)).status).toBe(401)
})

it('ลบอัตโนมัติเมื่อเกิน 30 วัน · ลบนักเรียนแล้วข้อความ/รายงานของคนนั้นหายด้วย', async () => {
  const { teacher, classId, a, ac, bc } = await setup()
  await putJson(`/api/teacher/classes/${classId}/chat/settings`, { enabled: true, ...ALL_DAY }, teacher)
  const { id } = await json(await postJson('/api/student/chat', { body: 'เก่า' }, { cookie: ac }))
  await postJson(`/api/student/chat/${id}/report`, {}, { cookie: bc })
  await postJson('/api/student/chat', { body: 'ใหม่' }, { cookie: bc })
  expect(await purgeChat(db(), Date.now() + 29 * 86400_000)).toBe(0)
  await env.DB.prepare('UPDATE chat_messages SET created_at = created_at - 31 * 86400000 WHERE id = ?').bind(id).run()
  expect(await purgeChat(db(), Date.now())).toBe(1)
  expect((await room(bc)).messages.map((m: { body: string }) => m.body)).toEqual(['ใหม่'])

  await postJson('/api/student/chat', { body: 'อีกข้อความ' }, { cookie: ac })
  expect((await del(`/api/teacher/students/${a.id}`, teacher)).status).toBe(200)
  expect((await room(bc)).messages.map((m: { body: string }) => m.body)).toEqual(['ใหม่'])
})
