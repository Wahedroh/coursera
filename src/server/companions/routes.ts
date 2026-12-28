import { Hono } from 'hono'
import { dateSchema, todayBangkok } from '../../shared/attendance'
import { companionDaySchema, companionInputSchema, monthSchema } from '../../shared/companions'
import { requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv } from '../env'
import { apiError, parseBody } from '../http'
import { addCompanion, companionDay, listCompanions, monthSummary, removeCompanion, saveCompanionDay, updateCompanion } from './service'

/** ครูร่วมเดินทาง: ใครไปด้วยวันไหน ที่ไหน · สรุปรายเดือน */
export const teacherCompanionRoutes = new Hono<AppEnv>()
teacherCompanionRoutes.use('*', requireTeacher)

teacherCompanionRoutes.get('/companions', async (c) => c.json(await listCompanions(getDb(c.env))))
teacherCompanionRoutes.post('/companions', async (c) => c.json({ id: await addCompanion(getDb(c.env), await parseBody(c, companionInputSchema), now()) }, 201))
teacherCompanionRoutes.get('/companions/day', async (c) => {
  const r = dateSchema.safeParse(c.req.query('date') ?? todayBangkok(now()))
  if (!r.success) throw apiError('invalid_date', 'วันที่ไม่ถูกต้อง', 400)
  return c.json(await companionDay(getDb(c.env), r.data))
})
teacherCompanionRoutes.put('/companions/day', async (c) => c.json(await saveCompanionDay(getDb(c.env), await parseBody(c, companionDaySchema), now())))
teacherCompanionRoutes.get('/companions/month', async (c) => {
  const r = monthSchema.safeParse(c.req.query('month') ?? todayBangkok(now()).slice(0, 7))
  if (!r.success) throw apiError('invalid_month', 'เดือนไม่ถูกต้อง', 400)
  return c.json(await monthSummary(getDb(c.env), r.data))
})
teacherCompanionRoutes.put('/companions/:id', async (c) => {
  await updateCompanion(getDb(c.env), c.req.param('id'), await parseBody(c, companionInputSchema))
  return c.json({ ok: true })
})
teacherCompanionRoutes.delete('/companions/:id', async (c) => {
  await removeCompanion(getDb(c.env), c.req.param('id'))
  return c.json({ ok: true })
})
