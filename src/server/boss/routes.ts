import { Hono } from 'hono'
import { z } from 'zod'
import { requireStudent, requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { parseBody } from '../http'
import { weekStartBangkok } from '../../shared/quests'
import { claimBoss, classBoss, studentBosses } from './service'

export const studentBossRoutes = new Hono<AppEnv>()
const me = (c: { get(k: 'session'): AppEnv['Variables']['session'] }) => c.get('session') as Extract<SessionInfo, { kind: 'student' }>
studentBossRoutes.get('/boss', requireStudent, async (c) => c.json(await studentBosses(getDb(c.env), me(c).studentId, me(c).classId, now())))
studentBossRoutes.post('/boss/claim', requireStudent, async (c) => {
  const { week } = await parseBody(c, z.object({ week: z.number().int() }))
  await claimBoss(getDb(c.env), me(c).studentId, me(c).classId, week, now())
  return c.json({ ok: true })
})

export const teacherBossRoutes = new Hono<AppEnv>()
teacherBossRoutes.use('*', requireTeacher)
teacherBossRoutes.get('/classes/:id/boss', async (c) => c.json(await classBoss(getDb(c.env), c.req.param('id'), weekStartBangkok(now()), null)))
