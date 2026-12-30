import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { timetableNow } from '../src/server/timetable/service'
import { loginTeacher, postJson, resetDb, seedClass } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

it('คาบที่เหลือวันนี้: เรียงตามเวลา รวมสอนชดเชยของวันนี้ · ไม่รวมคาบที่เริ่มแล้วและโรงเรียนที่ปิด', async () => {
  const cookie = await loginTeacher()
  const a = await seedClass(db(), { name: 'ห้อง A' })
  const b = await seedClass(db(), { name: 'ห้อง B' })
  const c = await seedClass(db(), { name: 'ห้อง C' })
  // พุธ 9 ม.ค. 2030
  const add = (classId: string, start: string, end: string, weekday = 3) => postJson('/api/teacher/timetable', { classId, weekday, start, end }, { cookie })
  for (const r of [await add(a.classId, '09:00', '09:50'), await add(b.classId, '13:00', '13:50'), await add(c.classId, '14:00', '14:50'), await add(a.classId, '08:00', '08:50', 4)]) expect(r.status).toBe(200)
  const mk = (date: string, start: string, end: string) => postJson('/api/teacher/makeups', { closureId: null, classIds: [a.classId], date, start, end, mode: 'online', meetUrls: ['https://meet.google.com/x'] }, { cookie })
  expect((await mk('2030-01-09', '10:30', '11:20')).status).toBe(200)
  expect((await mk('2030-01-10', '10:30', '11:20')).status).toBe(200)
  expect((await postJson('/api/teacher/closures', { schoolId: c.schoolId, from: '2030-01-09', to: '2030-01-09', reason: 'holiday' }, { cookie })).status).toBe(200)

  const at = (h: string) => Date.parse(`2030-01-09T${h}:00+07:00`)
  const today = async (h: string) => {
    const r = await timetableNow(db(), at(h))
    return { now: r.current?.start ?? null, rest: r.upcoming.filter((s) => s.startAt < at('23:59')).map((s) => [s.classId, s.start]) }
  }
  expect(await today('08:00')).toEqual({ now: null, rest: [[a.classId, '09:00'], [a.classId, '10:30'], [b.classId, '13:00']] })
  expect(await today('09:10')).toEqual({ now: '09:00', rest: [[a.classId, '10:30'], [b.classId, '13:00']] })
  expect(await today('10:40')).toEqual({ now: '10:30', rest: [[b.classId, '13:00']] })
  expect(await today('15:00')).toEqual({ now: null, rest: [] })
})
