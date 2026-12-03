import { Hono } from 'hono'
import { z } from 'zod'
import { requireStudent } from '../auth/middleware'
import { getDb, now } from '../db/client'
import { parseBody } from '../http'
import type { AppEnv, SessionInfo } from '../env'
import { markStageSeen, petState } from './service'

export const studentPetRoutes = new Hono<AppEnv>()
const me = (c: { get(k: 'session'): AppEnv['Variables']['session'] }) => c.get('session') as Extract<SessionInfo, { kind: 'student' }>

studentPetRoutes.get('/pet', requireStudent, async (c) => c.json(await petState(getDb(c.env), me(c).studentId, now())))
studentPetRoutes.post('/pet/seen', requireStudent, async (c) => {
  const { characterId } = await parseBody(c, z.object({ characterId: z.string().min(1).max(64) }))
  await markStageSeen(getDb(c.env), me(c).studentId, characterId, now())
  return c.json({ ok: true })
})
