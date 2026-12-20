import { Hono } from 'hono'
import { requireTeacher } from '../auth/middleware'
import { getDb } from '../db/client'
import type { AppEnv } from '../env'
import { quickSearch } from './service'

export const teacherSearchRoutes = new Hono<AppEnv>()
teacherSearchRoutes.use('*', requireTeacher)
teacherSearchRoutes.get('/search', async (c) => c.json(await quickSearch(getDb(c.env), c.req.query('q') ?? '')))
