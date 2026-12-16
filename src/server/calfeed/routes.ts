import { Hono } from 'hono'
import { requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv } from '../env'
import { apiError } from '../http'
import { buildTeacherIcs, createFeed, feedStatus, feedTokenOk, revokeFeed } from './service'

const feedUrl = (origin: string, token: string) => `${origin}/api/ical/${token}.ics`

/** ครู: สร้าง/เปลี่ยน/ปิดลิงก์ปฏิทิน */
export const teacherCalendarFeedRoutes = new Hono<AppEnv>()
teacherCalendarFeedRoutes.use('/calendar-feed', requireTeacher)
teacherCalendarFeedRoutes.get('/calendar-feed', async (c) => c.json(await feedStatus(getDb(c.env))))
teacherCalendarFeedRoutes.post('/calendar-feed', async (c) => {
  const token = await createFeed(getDb(c.env), now())
  const url = feedUrl(new URL(c.req.url).origin, token)
  return c.json({ url, webcal: url.replace(/^https?:/, 'webcal:') }, 201)
})
teacherCalendarFeedRoutes.delete('/calendar-feed', async (c) => {
  await revokeFeed(getDb(c.env))
  return c.json({ ok: true })
})

/** สาธารณะ (ใช้ token ในลิงก์แทนการล็อกอิน): แอปปฏิทินดึงไฟล์ .ics */
export const publicCalendarFeedRoutes = new Hono<AppEnv>()
publicCalendarFeedRoutes.get('/:file', async (c) => {
  const file = c.req.param('file')
  const db = getDb(c.env)
  if (!file.endsWith('.ics') || !(await feedTokenOk(db, file.slice(0, -4)))) throw apiError('not_found', 'ไม่พบปฏิทินนี้', 404)
  const body = await buildTeacherIcs(db, now(), new URL(c.req.url).origin)
  return c.body(body, 200, {
    'content-type': 'text/calendar; charset=utf-8',
    'content-disposition': 'inline; filename="teacher.ics"',
    'cache-control': 'private, max-age=900',
    'x-robots-tag': 'noindex',
  })
})
