import { Hono } from 'hono'
import { createVideosSchema, videoInputSchema, videoPublishSchema } from '../../shared/videos'
import { requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv } from '../env'
import { parseBody } from '../http'
import { publishSchema } from '../../shared/timetable'
import { resolvePublish } from '../timetable/service'
import { invalidateRelease } from '../timetable/release'
import { enqueueForClasses, newVideoNotice } from '../push/service'
import { pushInBackground } from '../push/routes'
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
    for (const x of live) await enqueueForClasses(d, [x.classId], newVideoNotice(x.id, input.title), t)
  })
  return c.json({ ids })
})
teacherVideoRoutes.get('/videos/:id/viewers', async (c) => c.json(await videoViewers(getDb(c.env), c.req.param('id'))))
teacherVideoRoutes.get('/classes/:id/videos', async (c) => c.json(await listVideos(getDb(c.env), c.req.param('id'))))
teacherVideoRoutes.put('/videos/:id', async (c) => {
  await updateVideo(getDb(c.env), c.req.param('id'), await parseBody(c, videoInputSchema))
  return c.json({ ok: true })
})
teacherVideoRoutes.put('/videos/:id/published', async (c) => {
  const { published } = await parseBody(c, videoPublishSchema)
  const v = await setVideoPublished(getDb(c.env), c.req.param('id'), published)
  // ซ่อน → เผยแพร่: แจ้งนักเรียน (คลิปที่เคยแจ้งแล้วไม่แจ้งซ้ำ)
  if (published && !v.published) await pushInBackground(c, (d) => enqueueForClasses(d, [v.classId], newVideoNotice(v.id, v.title), now()))
  return c.json({ ok: true })
})
teacherVideoRoutes.delete('/videos/:id', async (c) => {
  await deleteVideo(getDb(c.env), c.req.param('id'))
  return c.json({ ok: true })
})
