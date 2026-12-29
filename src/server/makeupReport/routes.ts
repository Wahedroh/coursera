import { Hono } from 'hono'
import { z } from 'zod'
import { monthSchema } from '../../shared/companions'
import { clipsInputSchema, EVIDENCE_KINDS, evidenceInputSchema, meetInputSchema } from '../../shared/makeupReport'
import { requireTeacher } from '../auth/middleware'
import { getDb, now } from '../db/client'
import type { AppEnv } from '../env'
import { apiError, parseBody } from '../http'
import { termMissedDays } from '../workload/service'
import { makeupReport, makeupReportOne, putEvidence, removeEvidence, setMeetUrls, setVideoUrls, termMakeupReport } from './service'

/** สรุปสอนชดเชย + หลักฐาน (ครูเท่านั้น) */
export const teacherMakeupReportRoutes = new Hono<AppEnv>()
teacherMakeupReportRoutes.use('/makeup-report', requireTeacher)
teacherMakeupReportRoutes.use('/makeup-report/*', requireTeacher)

const kindOf = (v: string) => {
  const k = z.enum(EVIDENCE_KINDS).safeParse(v)
  if (!k.success) throw apiError('invalid_request', 'ข้อมูลไม่ถูกต้อง', 400)
  return k.data
}
/** ?month=YYYY-MM · ?from=&to= (สรุปรายสัปดาห์) · ไม่ระบุ = ทั้งเทอม */
teacherMakeupReportRoutes.get('/makeup-report', async (c) => {
  const { from, to } = c.req.query()
  if (from !== undefined || to !== undefined) {
    const range = z.object({ from: z.iso.date(), to: z.iso.date() }).safeParse({ from, to })
    if (!range.success) throw apiError('invalid_request', 'ช่วงวันที่ไม่ถูกต้อง', 400)
    return c.json(await makeupReport(getDb(c.env), range.data.from, range.data.to))
  }
  const q = c.req.query('month')
  if (q === undefined) return c.json(await termMakeupReport(getDb(c.env)))
  const month = monthSchema.safeParse(q)
  if (!month.success) throw apiError('invalid_request', 'เดือนไม่ถูกต้อง', 400)
  return c.json(await makeupReport(getDb(c.env), `${month.data}-01`, `${month.data}-31`))
})
teacherMakeupReportRoutes.get('/makeup-report/missed', async (c) => c.json(await termMissedDays(getDb(c.env))))
teacherMakeupReportRoutes.get('/makeup-report/:id', async (c) => c.json(await makeupReportOne(getDb(c.env), c.req.param('id'))))
teacherMakeupReportRoutes.put('/makeup-report/:id/meet', async (c) => {
  const id = c.req.param('id')
  await setMeetUrls(getDb(c.env), id, (await parseBody(c, meetInputSchema)).meetUrls)
  return c.json(await makeupReportOne(getDb(c.env), id))
})
teacherMakeupReportRoutes.put('/makeup-report/:id/video', async (c) => {
  const id = c.req.param('id')
  await setVideoUrls(getDb(c.env), id, (await parseBody(c, clipsInputSchema)).videoUrls)
  return c.json(await makeupReportOne(getDb(c.env), id))
})
teacherMakeupReportRoutes.put('/makeup-report/:id/evidence/:kind', async (c) => {
  const id = c.req.param('id')
  const { key } = await parseBody(c, evidenceInputSchema)
  await putEvidence(getDb(c.env), c.env.BUCKET, id, kindOf(c.req.param('kind')), key, now())
  return c.json(await makeupReportOne(getDb(c.env), id))
})
teacherMakeupReportRoutes.delete('/makeup-report/:id/evidence/:kind', async (c) => {
  const id = c.req.param('id')
  await removeEvidence(getDb(c.env), c.env.BUCKET, id, kindOf(c.req.param('kind')))
  return c.json(await makeupReportOne(getDb(c.env), id))
})
