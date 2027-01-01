import { Hono } from 'hono'
import { createVideosSchema, videoInputSchema, videoPublishSchema } from '../../shared/videos'
import { requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv } from '../env'
import { apiError, parseBody } from '../http'
import { publishSchema } from '../../shared/timetable'
import { resolvePublish } from '../timetable/service'
import { invalidateRelease } from '../timetable/release'
import { pushInBackground } from '../push/routes'
import { dateSchema } from '../../shared/attendance'
import { announceVideo, missedRoster, remindWaiting } from './notify'
import { createVideos, deleteVideo, listVideos, setVideoPublished, updateVideo, videoViewers } from './service'

export const teacherVideoRoutes = new Hono<AppEnv>()
teacherVideoRoutes.use('*', requireTeacher)

teacherVideoRoutes.post('/videos', async (c) => {
  const { classIds, publishMode, publishAt, ...input } = await parseBody(c, createVideosSchema.extend(publishSchema.shape))
  const db = getDb(c.env)
  const t = now()
  const sched = await resolvePublish(db, classIds, { publishMode, publishAt }, t)
  invalidateRelease()
  const ids = await createVideos(db, classIds, input, t, sched)
  // เผยแพร่ทันที → แจ้งนักเรียนห้องนั้น (ตั้งเวลาไว้: แจ้งตอนถึงเวลา)
  const live = [...new Set(classIds)].map((classId, i) => ({ classId, id: ids[i] })).filter((x) => sched.get(x.classId)?.published ?? true)
  if (live.length) await pushInBackground(c, async (d) => {
    for (const x of live) await announceVideo(d, x.id, t)
  })
  return c.json({ ids })
})
teacherVideoRoutes.get('/videos/:id/viewers', async (c) => c.json(await videoViewers(getDb(c.env), c.req.param('id'))))
teacherVideoRoutes.get('/classes/:id/videos', async (c) => c.json(await listVideos(getDb(c.env), c.req.param('id'))))
teacherVideoRoutes.put('/videos/:id', async (c) => {
  const id = c.req.param('id')
  const { before, after } = await updateVideo(getDb(c.env), id, await parseBody(c, videoInputSchema))
  // เพิ่ม/เปลี่ยนวันที่เรียนทีหลัง → แจ้งคนที่ไม่ได้มาวันนั้น (ไม่แจ้งทั้งห้องซ้ำ)
  if (after.published && after.taughtOn && after.taughtOn !== before.taughtOn) await pushInBackground(c, (d) => announceVideo(d, id, now(), 'missed'))
  return c.json({ ok: true })
})
/** ครูกด "เตือนคนที่ยังไม่ดู" (คนละครั้งต่อวัน) */
teacherVideoRoutes.post('/videos/:id/remind', async (c) => {
  const sent = await remindWaiting(getDb(c.env), c.req.param('id'), now())
  await pushInBackground(c, async () => {})
  return c.json({ sent })
})
teacherVideoRoutes.get('/classes/:id/missed', async (c) => {
  const date = dateSchema.safeParse(c.req.query('date'))
  if (!date.success) throw apiError('invalid_request', 'วันที่ไม่ถูกต้อง', 400)
  return c.json(await missedRoster(getDb(c.env), c.req.param('id'), date.data))
})
teacherVideoRoutes.put('/videos/:id/published', async (c) => {
  const { published } = await parseBody(c, videoPublishSchema)
  const v = await setVideoPublished(getDb(c.env), c.req.param('id'), published)
  // ซ่อน → เผยแพร่: แจ้งนักเรียน (คลิปที่เคยแจ้งแล้วไม่แจ้งซ้ำ)
  if (published && !v.published) await pushInBackground(c, (d) => announceVideo(d, v.id, now()))
  return c.json({ ok: true })
})
teacherVideoRoutes.delete('/videos/:id', async (c) => {
  await deleteVideo(getDb(c.env), c.req.param('id'))
  return c.json({ ok: true })
})
