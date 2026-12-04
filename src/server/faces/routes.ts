import { Hono } from 'hono'
import { z } from 'zod'
import { requireStudent, requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { parseBody } from '../http'
import { approveFace, classFaces, deleteMyFace, myFace, rejectFace, removeApprovedFace, submitFace } from './service'

const me = (c: { get(k: 'session'): AppEnv['Variables']['session'] }) => c.get('session') as Extract<SessionInfo, { kind: 'student' }>

export const studentFaceRoutes = new Hono<AppEnv>()
studentFaceRoutes.get('/face', requireStudent, async (c) => c.json(await myFace(getDb(c.env), me(c).studentId)))
studentFaceRoutes.put('/face', requireStudent, async (c) => {
  const { key } = await parseBody(c, z.object({ key: z.string().min(1).max(200) }))
  await submitFace(getDb(c.env), c.env.BUCKET, me(c), key, now())
  return c.json({ ok: true })
})
studentFaceRoutes.delete('/face', requireStudent, async (c) => {
  await deleteMyFace(getDb(c.env), c.env.BUCKET, me(c).studentId)
  return c.json({ ok: true })
})

export const teacherFaceRoutes = new Hono<AppEnv>()
teacherFaceRoutes.get('/classes/:id/faces', requireTeacher, async (c) => c.json(await classFaces(getDb(c.env), c.req.param('id'))))
teacherFaceRoutes.post('/faces/:studentId/approve', requireTeacher, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { key?: unknown }
  await approveFace(getDb(c.env), c.env.BUCKET, c.req.param('studentId'), now(), typeof body.key === 'string' ? body.key : undefined)
  return c.json({ ok: true })
})
teacherFaceRoutes.post('/faces/:studentId/reject', requireTeacher, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { key?: unknown }
  await rejectFace(getDb(c.env), c.env.BUCKET, c.req.param('studentId'), now(), typeof body.key === 'string' ? body.key : undefined)
  return c.json({ ok: true })
})
teacherFaceRoutes.delete('/faces/:studentId', requireTeacher, async (c) => {
  await removeApprovedFace(getDb(c.env), c.env.BUCKET, c.req.param('studentId'), now())
  return c.json({ ok: true })
})
