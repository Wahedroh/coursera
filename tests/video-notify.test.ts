import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { releaseDue } from '../src/server/timetable/release'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
const URL_ = 'https://youtu.be/dQw4w9WgXcQ'

async function setup() {
  const cookie = await loginTeacher()
  const a = (await seedClass(db(), { name: 'ม.4/1' })).classId
  const b = (await seedClass(db(), { name: 'ม.4/2' })).classId
  const sa = await studentCookie((await seedStudent(db(), a)).id)
  const sb = await studentCookie((await seedStudent(db(), b)).id)
  return { cookie, a, b, sa, sb }
}
const notes = async (c: string) => (await json(await getJson('/api/student/push/notifications', c))).items.map((n: { title: string; body: string; url: string }) => [n.title, n.body, n.url])

describe('แจ้งเตือนคลิปใหม่', () => {
  it('เผยแพร่ทันที → แจ้งเฉพาะห้องนั้น แตะแล้วเปิดคลิป', async () => {
    const { cookie, a, sa, sb } = await setup()
    const { ids } = await json(await postJson('/api/teacher/videos', { title: 'แรงและการเคลื่อนที่', description: '', url: URL_, classIds: [a] }, { cookie }))
    expect(await notes(sa)).toEqual([['🎬 คลิปใหม่', 'แรงและการเคลื่อนที่', `/me/videos/${ids[0]}`]])
    expect(await notes(sb)).toEqual([])
  })

  it('ตั้งเวลา → ยังไม่แจ้ง · ถึงเวลาแจ้งครั้งเดียว', async () => {
    const { cookie, a, sa } = await setup()
    const later = Date.now() + 3600_000
    const { ids } = await json(await postJson('/api/teacher/videos', { title: 'คลิปตั้งเวลา', description: '', url: URL_, classIds: [a], publishMode: 'at', publishAt: later }, { cookie }))
    expect(await notes(sa)).toEqual([])
    expect(await releaseDue(db(), later + 1000, true)).toBe(1)
    expect(await notes(sa)).toEqual([['🎬 คลิปใหม่', 'คลิปตั้งเวลา', `/me/videos/${ids[0]}`]])
  })

  it('ร่าง → เผยแพร่ (หน้ารอเผยแพร่ / สวิตช์ซ่อน-แสดง) แจ้งครั้งเดียว · ซ่อนแล้วแสดงใหม่ไม่แจ้งซ้ำ', async () => {
    const { cookie, a, sa } = await setup()
    const { ids: d1 } = await json(await postJson('/api/teacher/videos', { title: 'ร่าง 1', description: '', url: URL_, classIds: [a], publishMode: 'draft' }, { cookie }))
    const { ids: d2 } = await json(await postJson('/api/teacher/videos', { title: 'ร่าง 2', description: '', url: URL_, classIds: [a], publishMode: 'draft' }, { cookie }))
    expect(await notes(sa)).toEqual([])
    expect((await putJson(`/api/teacher/scheduled/video/${d1[0]}`, { publishAt: null }, cookie)).status).toBe(200)
    expect((await notes(sa)).map((n: string[]) => n[1])).toEqual(['ร่าง 1'])
    await putJson(`/api/teacher/videos/${d2[0]}/published`, { published: true }, cookie)
    await putJson(`/api/teacher/videos/${d2[0]}/published`, { published: false }, cookie)
    await putJson(`/api/teacher/videos/${d2[0]}/published`, { published: true }, cookie)
    await putJson(`/api/teacher/videos/${d2[0]}/published`, { published: true }, cookie)
    expect((await notes(sa)).map((n: string[]) => n[1]).sort()).toEqual(['ร่าง 1', 'ร่าง 2'])
  })

  it('คัดลอกคลิปไปห้องอื่น → แจ้งห้องปลายทาง', async () => {
    const { cookie, a, b, sb } = await setup()
    const { ids } = await json(await postJson('/api/teacher/videos', { title: 'ทบทวน', description: '', url: URL_, classIds: [a] }, { cookie }))
    await postJson('/api/teacher/copy', { type: 'video', ids, classIds: [b] }, { cookie })
    expect((await notes(sb)).map((n: string[]) => n.slice(0, 2))).toEqual([['🎬 คลิปใหม่', 'ทบทวน']])
  })
})
