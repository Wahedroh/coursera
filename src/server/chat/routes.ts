import { Hono } from 'hono'
import { chatMuteSchema, chatSendSchema, chatSettingsSchema } from '../../shared/chat'
import { requireStudent, requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { parseBody } from '../http'
import { pushInBackground } from '../push/routes'
import { deleteMessage, getChatSettings, muteStudent, reportMessage, saveChatSettings, studentRoom, studentSend, teacherRoom, teacherSend, unmuteStudent, unreadCount } from './service'

type StudentSession = Extract<SessionInfo, { kind: 'student' }>

export const studentChatRoutes = new Hono<AppEnv>()
studentChatRoutes.use('*', requireStudent)
studentChatRoutes.get('/', async (c) => {
  const s = c.get('session') as StudentSession
  return c.json(await studentRoom(getDb(c.env), s.studentId, s.classId, now(), c.req.query('v')))
})
studentChatRoutes.get('/unread', async (c) => {
  const s = c.get('session') as StudentSession
  return c.json(await unreadCount(getDb(c.env), s.studentId, s.classId))
})
studentChatRoutes.post('/', async (c) => {
  const s = c.get('session') as StudentSession
  const { body } = await parseBody(c, chatSendSchema)
  const r = await studentSend(getDb(c.env), s.studentId, s.classId, body, now())
  await pushInBackground(c, async () => {})
  return c.json(r)
})
studentChatRoutes.delete('/:id', async (c) => {
  const s = c.get('session') as StudentSession
  await deleteMessage(getDb(c.env), c.req.param('id'), { kind: 'student', studentId: s.studentId }, now())
  return c.json({ ok: true })
})
studentChatRoutes.post('/:id/report', async (c) => {
  const s = c.get('session') as StudentSession
  await reportMessage(getDb(c.env), c.req.param('id'), s.studentId, s.classId, now())
  return c.json({ ok: true })
})

export const teacherChatRoutes = new Hono<AppEnv>()
teacherChatRoutes.use('*', requireTeacher)
teacherChatRoutes.get('/classes/:id/chat', async (c) => c.json(await teacherRoom(getDb(c.env), c.req.param('id'), now(), c.req.query('v'))))
teacherChatRoutes.post('/classes/:id/chat', async (c) => {
  const { body } = await parseBody(c, chatSendSchema)
  const r = await teacherSend(getDb(c.env), c.req.param('id'), body, now())
  await pushInBackground(c, async () => {})
  return c.json(r)
})
teacherChatRoutes.get('/classes/:id/chat/settings', async (c) => {
  const { updatedAt: _u, ...s } = await getChatSettings(getDb(c.env), c.req.param('id'))
  return c.json(s)
})
teacherChatRoutes.put('/classes/:id/chat/settings', async (c) => {
  await saveChatSettings(getDb(c.env), c.req.param('id'), await parseBody(c, chatSettingsSchema), now())
  return c.json({ ok: true })
})
teacherChatRoutes.delete('/chat/messages/:id', async (c) => {
  await deleteMessage(getDb(c.env), c.req.param('id'), { kind: 'teacher' }, now())
  return c.json({ ok: true })
})
teacherChatRoutes.put('/chat/mutes/:studentId', async (c) => {
  const { hours } = await parseBody(c, chatMuteSchema)
  await muteStudent(getDb(c.env), c.req.param('studentId'), hours, now())
  return c.json({ ok: true })
})
teacherChatRoutes.delete('/chat/mutes/:studentId', async (c) => {
  await unmuteStudent(getDb(c.env), c.req.param('studentId'))
  return c.json({ ok: true })
})
