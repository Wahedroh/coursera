import { Hono } from 'hono'
import { practiceAnswerSchema, practiceOpenSchema, practiceStartSchema } from '../../shared/practice'
import { requireStudent, requireTeacher } from '../auth/middleware'
import { hitRateLimit } from '../auth/rate-limit'
import { getDb, now } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { apiError, parseBody } from '../http'
import { answerPractice, classResults, closePractice, finishPractice, openPractice, practiceDetail, practiceSets, redoPractice, startPractice, studentAttempt, studentSets } from './service'

export const teacherPracticeRoutes = new Hono<AppEnv>()
teacherPracticeRoutes.use('*', requireTeacher)
teacherPracticeRoutes.get('/practice', async (c) => c.json(await practiceSets(getDb(c.env))))
teacherPracticeRoutes.get('/practice/:id', async (c) => c.json(await practiceDetail(getDb(c.env), c.req.param('id'), c.req.query('classId') || null)))
teacherPracticeRoutes.get('/practice/:id/classes/:classId', async (c) => c.json(await classResults(getDb(c.env), c.req.param('id'), c.req.param('classId'))))
teacherPracticeRoutes.put('/practice/:id/classes/:classId', async (c) => {
  const { opensAt } = await parseBody(c, practiceOpenSchema)
  await openPractice(getDb(c.env), c.req.param('id'), c.req.param('classId'), opensAt, now())
  return c.json({ ok: true })
})
teacherPracticeRoutes.delete('/practice/:id/classes/:classId', async (c) => {
  await closePractice(getDb(c.env), c.req.param('id'), c.req.param('classId'))
  return c.json({ ok: true })
})

export const studentPracticeRoutes = new Hono<AppEnv>()
studentPracticeRoutes.use('*', requireStudent)
const me = (c: { get: (k: 'session') => SessionInfo }) => c.get('session') as Extract<SessionInfo, { kind: 'student' }>
/** ทำซ้ำได้ไม่จำกัด แต่กันสคริปต์ยิงสร้างรอบใหม่ถี่ ๆ */
async function limitStarts(db: ReturnType<typeof getDb>, studentId: string) {
  if (await hitRateLimit(db, `practice:${studentId}`, 60, 60 * 60 * 1000)) throw apiError('too_many_attempts', 'เริ่มใหม่บ่อยเกินไป พักสักครู่แล้วลองใหม่นะ', 429)
}
studentPracticeRoutes.get('/', async (c) => c.json(await studentSets(getDb(c.env), me(c), now())))
studentPracticeRoutes.post('/sets/:id/start', async (c) => {
  const db = getDb(c.env)
  const { mode } = await parseBody(c, practiceStartSchema)
  await limitStarts(db, me(c).studentId)
  return c.json(await startPractice(db, c.req.param('id'), me(c), mode, now()))
})
studentPracticeRoutes.get('/attempts/:id', async (c) => c.json(await studentAttempt(getDb(c.env), c.req.param('id'), me(c).studentId, now())))
studentPracticeRoutes.put('/attempts/:id/answer', async (c) => {
  const b = await parseBody(c, practiceAnswerSchema)
  return c.json(await answerPractice(getDb(c.env), c.req.param('id'), me(c).studentId, b.index, 'text' in b ? b.text : b.choice, now()))
})
studentPracticeRoutes.post('/attempts/:id/finish', async (c) => c.json(await finishPractice(getDb(c.env), c.req.param('id'), me(c).studentId, now())))
studentPracticeRoutes.post('/attempts/:id/redo', async (c) => {
  const db = getDb(c.env)
  await limitStarts(db, me(c).studentId)
  return c.json(await redoPractice(db, c.req.param('id'), me(c), now()))
})
