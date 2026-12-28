import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { companionText, visitsOf } from '../src/shared/companions'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('ครูร่วมเดินทาง', () => {
  it('สถานที่ของวัน: A → B → A = 3 ครั้ง · ที่ปิด/ออนไลน์ไม่นับ · ที่ไม่คิดค่าเดินทางไม่เลือกให้', () => {
    const s = (key: string, x: object = {}) => ({ key, name: key, start: '08:00', closed: null, countTrips: true, ...x })
    const online = { makeup: { mode: 'online' } as never, countTrips: false }
    expect(visitsOf([s('A'), s('A'), s('B'), s('A')]).map((v) => `${v.key}${v.visit}`)).toEqual(['A1', 'B1', 'A2'])
    expect(visitsOf([s('A'), s('online:1', online), s('A'), s('B', { closed: {} as never })]).map((v) => v.key)).toEqual(['A'])
    expect(visitsOf([s('A'), s('B', { countTrips: false }), s('ประทีปวิทยา')]).map((v) => v.suggested)).toEqual([true, false, false])
  })

  it('บันทึกรายวัน → สรุปรายเดือน: กี่ครั้ง ที่ไหน กี่บาท · แก้ราคา/ตาราง/รายชื่อแล้วของเดิมไม่เปลี่ยน', async () => {
    const cookie = await loginTeacher()
    const a = await seedClass(db(), { schoolName: 'ดรุณ', name: 'ดรุณ ชั้น 5' })
    const b = await seedClass(db(), { schoolName: 'บำรุงอิสลาม', name: 'บำรุงอิสลาม ชั้น 3' })
    // จันทร์: เช้า ดรุณ บ่าย บำรุงอิสลาม (2030-01-07 = จันทร์)
    await postJson('/api/teacher/timetable', { classId: a.classId, weekday: 1, start: '08:30', end: '10:10' }, { cookie })
    const slotB = (await json(await postJson('/api/teacher/timetable', { classId: b.classId, weekday: 1, start: '13:00', end: '14:40' }, { cookie }))).id
    const add = (name: string, rate?: number) => postJson('/api/teacher/companions', { name, ...(rate === undefined ? {} : { rate }) }, { cookie })
    const day = async (date: string) => json(await getJson(`/api/teacher/companions/day?date=${date}`, cookie))
    const month = async (m = '2030-01') => json(await getJson(`/api/teacher/companions/month?month=${m}`, cookie))
    const save = (companionId: string, date: string, keys: string[]) => putJson('/api/teacher/companions/day', { companionId, date, places: keys.map((key) => ({ key, visit: 1 })) }, cookie)

    const { id: x } = await json(await add('ครูเอ'))
    const { id: y } = await json(await add('ครูบี', 150))
    expect((await add('ครูเอ')).status).toBe(409)
    expect((await add(' ')).status).toBe(400)
    const d = await day('2030-01-07')
    expect(d.companions).toEqual([{ id: x, name: 'ครูเอ', rate: 200 }, { id: y, name: 'ครูบี', rate: 150 }].sort((p, q) => (p.name < q.name ? -1 : 1)))
    expect(d.places.map((p: { name: string }) => p.name)).toEqual(['ดรุณ', 'บำรุงอิสลาม'])
    const [ka, kb] = d.places.map((p: { key: string }) => p.key)

    expect((await save(x, '2030-01-07', [ka, kb])).status).toBe(200)
    await save(x, '2030-01-07', [ka, kb]) // บันทึกซ้ำไม่นับเพิ่ม
    await save(x, '2030-01-14', [ka])
    await save(y, '2030-01-14', [ka, kb])
    await save(y, '2030-01-14', [kb]) // เอาออกหนึ่งที่
    await save(x, '2030-02-04', [ka])
    expect((await save(x, '2030-01-07', ['nope'])).status).toBe(409)
    expect((await save('nope', '2030-01-07', [ka])).status).toBe(404)
    expect((await getJson('/api/teacher/companions/month?month=2030-13', cookie)).status).toBe(400)
    expect((await getJson('/api/teacher/companions/month')).status).toBe(401)
    expect((await getJson('/api/teacher/companions/day?date=2030-01-07')).status).toBe(401)

    const find = (rows: { id: string }[], id: string) => rows.find((r) => r.id === id)
    const jan = await month()
    expect(find(jan, x)).toEqual({
      id: x,
      name: 'ครูเอ',
      count: 3,
      amount: 600,
      places: [{ name: 'ดรุณ', count: 2 }, { name: 'บำรุงอิสลาม', count: 1 }],
      days: [
        { date: '2030-01-07', places: ['ดรุณ', 'บำรุงอิสลาม'], amount: 400 },
        { date: '2030-01-14', places: ['ดรุณ'], amount: 200 },
      ],
    })
    expect(find(jan, y)).toMatchObject({ count: 1, amount: 150, places: [{ name: 'บำรุงอิสลาม', count: 1 }] })
    expect(await month('2030-02')).toMatchObject([{ id: x, count: 1, amount: 200 }])
    expect(await month('2030-03')).toEqual([])
    expect(companionText(find(jan, x) as never, 'มกราคม 2573')).toBe(
      'ร่วมเดินทาง มกราคม 2573\nครูเอ\n\n7/1 ดรุณ, บำรุงอิสลาม 400 บาท\n14/1 ดรุณ 200 บาท\n\nดรุณ 2 ครั้ง\nบำรุงอิสลาม 1 ครั้ง\nรวม 3 ครั้ง 600 บาท',
    )

    // แก้ราคา: ของเดิมคงเดิม ครั้งใหม่ใช้ราคาใหม่ (แม้บันทึกทับวันเดิม)
    expect((await putJson(`/api/teacher/companions/${x}`, { name: 'ครูเอ', rate: 300 }, cookie)).status).toBe(200)
    expect((await putJson(`/api/teacher/companions/${x}`, { name: 'ครูบี', rate: 300 }, cookie)).status).toBe(409)
    await save(x, '2030-01-14', [ka, kb])
    expect(find(await month(), x)).toMatchObject({ count: 4, amount: 900 })

    // ลบคาบออกจากตาราง: ที่บันทึกไว้ยังอยู่ และยังเอาออกเองได้
    await postJson('/api/teacher/closures', { schoolId: b.schoolId, from: '2030-01-07', to: '2030-01-07', reason: 'holiday' }, { cookie })
    expect((await day('2030-01-07')).places).toMatchObject([{ name: 'ดรุณ' }, { name: 'บำรุงอิสลาม', start: null }])
    expect((await save(x, '2030-01-07', [ka])).status).toBe(200)
    expect((await day('2030-01-07')).places).toHaveLength(1)
    expect(slotB).toBeTruthy()

    // เอาชื่อออก: ประวัติยังอยู่ในสรุป · เพิ่มชื่อเดิม = คนเดิม
    expect((await del(`/api/teacher/companions/${y}`, cookie)).status).toBe(200)
    expect((await json(await getJson('/api/teacher/companions', cookie))).map((c: { name: string }) => c.name)).toEqual(['ครูเอ'])
    expect(find(await month(), y)).toMatchObject({ count: 1, amount: 150 })
    expect((await json(await add('ครูบี', 180))).id).toBe(y)
  })
})
