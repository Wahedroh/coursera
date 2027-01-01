import { z } from 'zod'
import { Hono } from 'hono'
import { createScoreItemsSchema, publishInputSchema, scoreInputSchema, scoreItemInputSchema } from '../../shared/scores'
import { requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv } from '../env'
import { parseBody } from '../http'
import { scoreImportSchema } from '../../shared/zipgrade-results'
import { scanKeySchema, shareSchema, sheetInputSchema } from '../../shared/scanScore'
import { regradeScans, removeScanSheet, saveScanKey, saveScanSheet, saveSheetPhoto, scanBook, scanKey, setScanShare } from './scan'
import { createScoreItems, importScores, deleteScoreItem, getScoreSheet, listScoreItems, saveScore, scoreBook, setImprovementBonus, setPublished, updateScoreItem } from './service'

export const teacherScoreRoutes = new Hono<AppEnv>()
teacherScoreRoutes.use('*', requireTeacher)

teacherScoreRoutes.post('/score-items', async (c) => {
  const { classIds, ...input } = await parseBody(c, createScoreItemsSchema)
  return c.json({ ids: await createScoreItems(getDb(c.env), classIds, input) })
})

teacherScoreRoutes.get('/classes/:id/score-items', async (c) => c.json(await listScoreItems(getDb(c.env), c.req.param('id'))))

teacherScoreRoutes.get('/classes/:id/score-book', async (c) => c.json(await scoreBook(getDb(c.env), c.req.param('id'))))

teacherScoreRoutes.get('/score-items/:id', async (c) => c.json(await getScoreSheet(getDb(c.env), c.req.param('id'))))

teacherScoreRoutes.put('/score-items/:id', async (c) => {
  await updateScoreItem(getDb(c.env), c.req.param('id'), await parseBody(c, scoreItemInputSchema))
  // คะแนนเต็มเปลี่ยน → คะแนนที่มาจากกระดาษคิดสัดส่วนใหม่
  return c.json({ ok: true, rescored: await regradeScans(getDb(c.env), c.req.param('id'), now()) })
})

teacherScoreRoutes.put('/score-items/:id/bonus', async (c) => {
  const { enabled } = await parseBody(c, z.object({ enabled: z.boolean() }))
  await setImprovementBonus(getDb(c.env), c.req.param('id'), enabled)
  return c.json({ ok: true })
})
teacherScoreRoutes.put('/score-items/:id/published', async (c) => {
  const { published } = await parseBody(c, publishInputSchema)
  await setPublished(getDb(c.env), c.req.param('id'), published)
  return c.json({ ok: true })
})

teacherScoreRoutes.delete('/score-items/:id', async (c) => {
  await deleteScoreItem(getDb(c.env), c.req.param('id'))
  return c.json({ ok: true })
})

teacherScoreRoutes.put('/score-items/:id/scores/:studentId', async (c) => {
  await saveScore(getDb(c.env), c.req.param('id'), c.req.param('studentId'), await parseBody(c, scoreInputSchema), now())
  return c.json({ ok: true })
})

teacherScoreRoutes.post('/score-items/:id/import', async (c) => {
  return c.json(await importScores(getDb(c.env), c.req.param('id'), await parseBody(c, scoreImportSchema), now()))
})

// ---------- สแกนกระดาษคำตอบ ----------
teacherScoreRoutes.get('/score-items/:id/scan', async (c) => c.json(await scanBook(getDb(c.env), c.req.param('id'))))
teacherScoreRoutes.get('/score-items/:id/scan/key', async (c) => c.json(await scanKey(getDb(c.env), c.req.param('id'))))
teacherScoreRoutes.put('/score-items/:id/scan/key', async (c) => {
  await saveScanKey(getDb(c.env), c.req.param('id'), await parseBody(c, scanKeySchema), now())
  return c.json({ ok: true })
})
teacherScoreRoutes.put('/score-items/:id/scan/sheets/:studentId', async (c) => c.json(await saveScanSheet(getDb(c.env), c.env.BUCKET, c.req.param('id'), c.req.param('studentId'), await parseBody(c, sheetInputSchema), now())))
teacherScoreRoutes.delete('/score-items/:id/scan/sheets/:studentId', async (c) => c.json(await removeScanSheet(getDb(c.env), c.env.BUCKET, c.req.param('id'), c.req.param('studentId'), now())))
teacherScoreRoutes.put('/score-items/:id/scan/sheets/:studentId/photo', async (c) =>
  c.json(await saveSheetPhoto(getDb(c.env), c.env.BUCKET, c.req.param('id'), c.req.param('studentId'), await c.req.arrayBuffer(), c.req.header('content-type') ?? '', now())),
)
teacherScoreRoutes.put('/score-items/:id/scan/share', async (c) => {
  await setScanShare(getDb(c.env), c.req.param('id'), (await parseBody(c, shareSchema)).share)
  return c.json({ ok: true })
})
