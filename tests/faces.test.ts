import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { teacherNotifications } from '../src/server/db/schema'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie, TINY_JPEG, uploadFile } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

async function setup() {
  const cookie = await loginTeacher()
  const { classId } = await seedClass(db())
  const a = await seedStudent(db(), classId)
  const b = await seedStudent(db(), classId)
  const ca = await studentCookie(a.id)
  const cb = await studentCookie(b.id)
  const upload = async (c: string) => (await json(await uploadFile('kind=face', TINY_JPEG, 'image/jpeg', c))).key as string
  const submit = (c: string, key: string) => putJson('/api/student/face', { key }, c)
  const mine = async (c: string) => json(await getJson('/api/student/face', c))
  const faces = async () => json(await getJson(`/api/teacher/classes/${classId}/faces`, cookie))
  return { cookie, classId, a, b, ca, cb, upload, submit, mine, faces }
}

it('นักเรียนส่งรูปหน้า → รอครูอนุมัติ · ครูอนุมัติแล้วใช้ได้ · ทั้งห้องเห็นเฉพาะรูปที่อนุมัติ', async () => {
  const { cookie, a, ca, upload, submit, mine, faces } = await setup()
  expect(await mine(ca)).toEqual({ approvedKey: null, pendingKey: null, rejectedAt: null })
  const k1 = await upload(ca)
  expect(k1).toMatch(new RegExp(`^face/${a.id}/`))
  expect((await submit(ca, k1)).status).toBe(200)
  expect(await mine(ca)).toMatchObject({ approvedKey: null, pendingKey: k1 })
  let f = await faces()
  expect(f.students.find((s: { id: string }) => s.id === a.id)).toMatchObject({ approvedKey: null, pendingKey: k1 })
  // แจ้งครู (รวมต่อห้องต่อวัน)
  expect((await db().select().from(teacherNotifications)).map((n) => n.kind)).toEqual(['face'])
  expect((await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })).status).toBe(200)
  expect(await mine(ca)).toMatchObject({ approvedKey: k1, pendingKey: null })
  f = await faces()
  expect(f.students.find((s: { id: string }) => s.id === a.id)).toMatchObject({ approvedKey: k1, pendingKey: null })
  // อนุมัติซ้ำตอนไม่มีรูปรอ → 409
  expect((await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })).status).toBe(409)
})

it('ส่งรูปใหม่แทนรูปที่รอ → ไฟล์เก่าถูกลบ · ไม่อนุมัติ → ไฟล์ถูกลบ ส่งใหม่ได้ · อนุมัติรูปใหม่ → รูปเดิมถูกลบ', async () => {
  const { cookie, a, ca, upload, submit, mine } = await setup()
  const k1 = await upload(ca)
  await submit(ca, k1)
  const k2 = await upload(ca)
  await submit(ca, k2)
  expect(await env.BUCKET.get(k1)).toBeNull()
  expect((await postJson(`/api/teacher/faces/${a.id}/reject`, {}, { cookie })).status).toBe(200)
  expect(await env.BUCKET.get(k2)).toBeNull()
  expect(await mine(ca)).toMatchObject({ pendingKey: null, approvedKey: null, rejectedAt: expect.any(Number) })
  const k3 = await upload(ca)
  await submit(ca, k3)
  await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })
  const k4 = await upload(ca)
  await submit(ca, k4)
  expect(await mine(ca)).toMatchObject({ approvedKey: k3, pendingKey: k4, rejectedAt: null })
  await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })
  expect(await env.BUCKET.get(k3)).toBeNull()
  expect(await mine(ca)).toMatchObject({ approvedKey: k4, pendingKey: null })
})

it('ความเป็นส่วนตัว: เพื่อนเปิดรูปไม่ได้ · ส่ง key ของคนอื่น/ไม่ใช่รูปหน้าไม่ได้ · ครูอัปโหลด kind=face ไม่ได้', async () => {
  const { cookie, ca, cb, upload, submit } = await setup()
  const k = await upload(ca)
  expect((await getJson(`/api/files/${k}`, ca)).status).toBe(200)
  expect((await getJson(`/api/files/${k}`, cb)).status).toBe(404)
  expect((await getJson(`/api/files/${k}`, cookie)).status).toBe(200)
  expect((await submit(cb, k)).status).toBe(400)
  const sub = (await json(await uploadFile('kind=submission', TINY_JPEG, 'image/jpeg', cb))).key
  expect((await submit(cb, sub)).status).toBe(400)
  expect((await uploadFile('kind=face', TINY_JPEG, 'image/jpeg', cookie)).status).toBe(401)
})

it('นักเรียนลบรูปตัวเองได้ · ครูลบรูปที่อนุมัติแล้วได้ · ลบนักเรียน = ลบรูป', async () => {
  const { cookie, a, b, ca, cb, upload, submit, mine, faces } = await setup()
  const k1 = await upload(ca)
  await submit(ca, k1)
  await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })
  expect((await del('/api/student/face', ca)).status).toBe(200)
  expect(await env.BUCKET.get(k1)).toBeNull()
  expect(await mine(ca)).toEqual({ approvedKey: null, pendingKey: null, rejectedAt: null })

  const k2 = await upload(cb)
  await submit(cb, k2)
  await postJson(`/api/teacher/faces/${b.id}/approve`, {}, { cookie })
  expect((await del(`/api/teacher/faces/${b.id}`, cookie)).status).toBe(200)
  expect(await env.BUCKET.get(k2)).toBeNull()
  expect((await faces()).students.find((s: { id: string }) => s.id === b.id).approvedKey).toBeNull()

  const k3 = await upload(cb)
  await submit(cb, k3)
  await postJson(`/api/teacher/faces/${b.id}/approve`, {}, { cookie })
  expect((await del(`/api/teacher/students/${b.id}`, cookie)).status).toBe(200)
  expect(await env.BUCKET.get(k3)).toBeNull()
})

it('นักเรียนเรียก API ครูไม่ได้ · ห้องไม่มีอยู่ 404', async () => {
  const { a, ca, cookie } = await setup()
  expect((await getJson(`/api/teacher/classes/x/faces`, ca)).status).toBe(401)
  expect((await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie: ca })).status).toBe(401)
  expect((await getJson(`/api/teacher/classes/nope/faces`, cookie)).status).toBe(404)
})

it('"ลบไฟล์ค้าง" ไม่ลบรูปหน้าที่ใช้อยู่/รออนุมัติ แต่ลบรูปหน้าที่อัปโหลดแล้วไม่ได้ส่ง', async () => {
  const { purgeOrphans } = await import('../src/server/storage/service')
  const { cookie, a, b, ca, cb, upload, submit } = await setup()
  const used = await upload(ca)
  await submit(ca, used)
  await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })
  const waiting = await upload(cb)
  await submit(cb, waiting)
  const stray = await upload(cb)
  await purgeOrphans(db(), env.BUCKET, Date.now() + 30 * 86400_000)
  expect(await env.BUCKET.get(used)).not.toBeNull()
  expect(await env.BUCKET.get(waiting)).not.toBeNull()
  expect(await env.BUCKET.get(stray)).toBeNull()
  expect(b.id).toBeTruthy()
})

it('รีวิว: ส่ง key รูปที่ใช้อยู่/ไม่เคยอัปโหลด → 400 · ไม่อนุมัติรูปที่เปลี่ยนไปแล้ว → 409 ไม่ทิ้งรูปใหม่', async () => {
  const { cookie, a, ca, upload, submit, mine } = await setup()
  const k1 = await upload(ca)
  await submit(ca, k1)
  await postJson(`/api/teacher/faces/${a.id}/approve`, {}, { cookie })
  expect((await submit(ca, k1)).status).toBe(400)
  expect((await submit(ca, `face/${a.id}/never-uploaded.jpg`)).status).toBe(400)
  expect(await env.BUCKET.get(k1)).not.toBeNull()

  // ครูเปิดคิวเห็น P2 → นักเรียนเปลี่ยนเป็น P3 → ครูกดไม่อนุมัติ (ของ P2) ต้องไม่ทิ้ง P3
  const { rejectFace } = await import('../src/server/faces/service')
  const p2 = await upload(ca)
  await submit(ca, p2)
  const p3 = await upload(ca)
  await submit(ca, p3)
  await expect(rejectFace(db(), env.BUCKET, a.id, Date.now(), p2)).rejects.toMatchObject({ status: 409 })
  expect(await mine(ca)).toMatchObject({ approvedKey: k1, pendingKey: p3 })
  expect(await env.BUCKET.get(p3)).not.toBeNull()
})

it('รีวิว: แจ้งเตือนนับจำนวนคนที่รออนุมัติ ไม่ใช่จำนวนครั้งที่ส่ง', async () => {
  const { ca, cb, upload, submit } = await setup()
  await submit(ca, await upload(ca))
  await submit(ca, await upload(ca))
  await submit(cb, await upload(cb))
  const [n] = await db().select().from(teacherNotifications)
  expect(n.title).toContain('รออนุมัติ 2 คน')
})

it('รีวิว: ครูอนุมัติรูปที่ไม่ใช่รูปที่เห็นบนจอ → 409 (นักเรียนเปลี่ยนรูประหว่างนั้น)', async () => {
  const { cookie, a, ca, upload, submit, mine } = await setup()
  const p1 = await upload(ca)
  await submit(ca, p1)
  const p2 = await upload(ca)
  await submit(ca, p2)
  expect((await postJson(`/api/teacher/faces/${a.id}/approve`, { key: p1 }, { cookie })).status).toBe(409)
  expect((await postJson(`/api/teacher/faces/${a.id}/reject`, { key: p1 }, { cookie })).status).toBe(409)
  expect(await mine(ca)).toMatchObject({ approvedKey: null, pendingKey: p2 })
  expect((await postJson(`/api/teacher/faces/${a.id}/approve`, { key: p2 }, { cookie })).status).toBe(200)
})
