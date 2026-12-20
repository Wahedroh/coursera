import { Hono } from 'hono'
import { pollAnswerSchema, pollInputSchema } from '../../shared/poll'
import { requireStudent, requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { parseBody } from '../http'
import { answerPoll, closePoll, currentPoll, openPoll, studentPoll } from './service'

export const teacherPollRoutes = new Hono<AppEnv>()
teacherPollRoutes.use('*', requireTeacher)
teacherPollRoutes.get('/classes/:id/poll', async (c) => c.json(await currentPoll(getDb(c.env), c.req.param('id'))))
teacherPollRoutes.post('/classes/:id/polls', async (c) => c.json(await openPoll(getDb(c.env), c.req.param('id'), await parseBody(c, pollInputSchema), now()), 201))
teacherPollRoutes.post('/polls/:id/close', async (c) => {
  await closePoll(getDb(c.env), c.req.param('id'), now())
  return c.json({ ok: true })
})

export const studentPollRoutes = new Hono<AppEnv>()
studentPollRoutes.use('*', requireStudent)
const me = (c: { get: (k: 'session') => SessionInfo }) => c.get('session') as Extract<SessionInfo, { kind: 'student' }>
studentPollRoutes.get('/', async (c) => c.json(await studentPoll(getDb(c.env), me(c).classId, me(c).studentId, now())))
studentPollRoutes.put('/:id', async (c) => {
  const { choice } = await parseBody(c, pollAnswerSchema)
  await answerPoll(getDb(c.env), c.req.param('id'), me(c), choice, now())
  return c.json({ ok: true })
})
