import { Hono } from 'hono'
import { prepChecklistSchema } from '../../shared/prep'
import { requireTeacher } from '../auth/middleware'
import { getDb } from '../db/client'
import type { AppEnv } from '../env'
import { parseBody } from '../http'
import { getPrep, savePrep } from './service'

export const teacherPrepRoutes = new Hono<AppEnv>()
teacherPrepRoutes.use('*', requireTeacher)
teacherPrepRoutes.get('/prep-checklists', async (c) => c.json(await getPrep(getDb(c.env))))
teacherPrepRoutes.put('/prep-checklists', async (c) => c.json(await savePrep(getDb(c.env), await parseBody(c, prepChecklistSchema))))
