import { createExecutionContext, env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import worker from '../src/server/index'
import { runCron } from '../src/server/push/cron'
import { countingEnv, readsOfGet, seedRealistic } from './d1-reads-helpers'
import { loginTeacher, resetDb } from './helpers'

// โควตาฟรีของ D1 = อ่าน 5 ล้านแถว/วัน ทั้งบัญชี · หมดแล้วเข้าเว็บไม่ได้จนถึง 07:00 น. (เกิดจริง 26 ธ.ค. 2026)
const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const at = (hhmm: string) => Date.parse(`${today}T${hhmm}:00+07:00`)
const cronReads = async (hhmm: string) => {
  const c = countingEnv()
  await runCron(c.env, at(hhmm), async () => 201)
  return c.reads.total
}

describe('งบการอ่านฐานข้อมูล (ข้อมูลขนาดเท่าระบบจริง)', () => {
  beforeAll(async () => {
    await resetDb()
    await seedRealistic(at('00:00'))
  })

  it('งานอัตโนมัติทุก 5 นาที: รอบปกติ < 1,000 แถว · รอบต้นชั่วโมง < 2,500 แถว · เย็นหลังส่งสรุปแล้วไม่นับซ้ำ', async () => {
    expect(await cronReads('10:05')).toBeLessThan(1000)
    expect(await cronReads('11:00')).toBeLessThan(2500)
    await cronReads('17:05') // ส่งสรุปงานรอตรวจ
    expect(await cronReads('17:10')).toBeLessThan(1000)
  })

  it('หน้าแรกครู: เปิดซ้ำภายในครึ่งชั่วโมงไม่นับกลุ่มเสี่ยงใหม่ทั้งเทอม', async () => {
    const cookie = await loginTeacher()
    await readsOfGet('/api/teacher/home-insights', cookie)
    const again = await readsOfGet('/api/teacher/home-insights', cookie)
    expect(again.status).toBe(200)
    expect(again.total).toBeLessThan(100)
  })
})

it('โควตาฐานข้อมูลหมด: ตอบเป็นภาษาไทยว่ากลับมาใช้ได้กี่โมง (ไม่ใช่ "เกิดข้อผิดพลาด")', async () => {
  const fail = () => Promise.reject(new Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue."))
  const stmt = { bind: () => stmt, all: fail, raw: fail, run: fail, first: fail }
  const DB = { prepare: () => stmt, batch: fail } as unknown as D1Database
  const res = await worker.fetch(new Request('http://x/api/teacher/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'teacher-pass' }) }), { ...env, DB }, createExecutionContext())
  expect(res.status).toBe(503)
  expect(await res.json()).toMatchObject({ error: { code: 'db_quota', message: expect.stringContaining('07:00') } })
})
