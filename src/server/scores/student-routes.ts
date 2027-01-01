import { Hono } from 'hono'
import { requireStudent } from '../auth/middleware'
import { getDb } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { studentPaper } from './scan'
import { scoresForStudent } from './service'

type StudentSession = Extract<SessionInfo, { kind: 'student' }>

export const studentScoreRoutes = new Hono<AppEnv>()
studentScoreRoutes.use('*', requireStudent)

studentScoreRoutes.get('/', async (c) => {
  const s = c.get('session') as StudentSession
  return c.json(await scoresForStudent(getDb(c.env), s.studentId, s.classId))
})

studentScoreRoutes.get('/:id/paper', async (c) => {
  const s = c.get('session') as StudentSession
  return c.json(await studentPaper(getDb(c.env), c.req.param('id'), s.studentId, s.classId))
})
