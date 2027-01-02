import { Hono } from 'hono'
import { z } from 'zod'
import { lessonLogInputSchema, lessonPlanInputSchema, topicTickSchema, type StudentLessonPage } from '../../shared/lessons'
import { requireStudent, requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv, SessionInfo } from '../env'
import { parseBody } from '../http'
import { lessonClips } from '../videos/service'
import { addLog, classBrief, createPlan, deleteLog, deletePlan, listPlans, progressOf, setPlanClasses, studentLessons, tickTopic, updatePlan } from './service'

export const teacherLessonRoutes = new Hono<AppEnv>()
teacherLessonRoutes.use('*', requireTeacher)
teacherLessonRoutes.get('/lesson-plans', async (c) => c.json(await listPlans(getDb(c.env))))
teacherLessonRoutes.post('/lesson-plans', async (c) => c.json({ id: await createPlan(getDb(c.env), await parseBody(c, lessonPlanInputSchema), now()) }, 201))
teacherLessonRoutes.put('/lesson-plans/:id', async (c) => {
  await updatePlan(getDb(c.env), c.req.param('id'), await parseBody(c, lessonPlanInputSchema))
  return c.json({ ok: true })
})
teacherLessonRoutes.delete('/lesson-plans/:id', async (c) => {
  await deletePlan(getDb(c.env), c.req.param('id'))
  return c.json({ ok: true })
})
teacherLessonRoutes.put('/lesson-plans/:id/classes', async (c) => {
  const { classIds } = await parseBody(c, z.object({ classIds: z.array(z.string().min(1)).max(200) }))
  await setPlanClasses(getDb(c.env), c.req.param('id'), classIds)
  return c.json({ ok: true })
})
teacherLessonRoutes.get('/lesson-progress', async (c) => c.json([...(await progressOf(getDb(c.env))).values()]))
teacherLessonRoutes.get('/classes/:id/brief', async (c) => c.json(await classBrief(getDb(c.env), c.req.param('id'), now())))
teacherLessonRoutes.post('/classes/:id/lesson-logs', async (c) => c.json({ id: await addLog(getDb(c.env), c.req.param('id'), await parseBody(c, lessonLogInputSchema), now()) }, 201))
teacherLessonRoutes.put('/classes/:id/topics/:topicId/done', async (c) => {
  const { done, date } = await parseBody(c, topicTickSchema)
  await tickTopic(getDb(c.env), c.req.param('id'), c.req.param('topicId'), done, date, now())
  return c.json({ ok: true })
})
teacherLessonRoutes.delete('/classes/:id/lesson-logs/:logId', async (c) => {
  await deleteLog(getDb(c.env), c.req.param('id'), c.req.param('logId'))
  return c.json({ ok: true })
})

export const studentLessonRoutes = new Hono<AppEnv>()
studentLessonRoutes.use('*', requireStudent)
studentLessonRoutes.get('/', async (c) => {
  const s = c.get('session') as Extract<SessionInfo, { kind: 'student' }>
  const db = getDb(c.env)
  const [lessons, clips] = await Promise.all([studentLessons(db, s.classId), lessonClips(db, s.classId, s.studentId)])
  return c.json({ ...lessons, clips } satisfies StudentLessonPage)
})
