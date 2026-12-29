import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDay, setStatus } from '../src/server/attendance/service'
import { getDb } from '../src/server/db/client'
import { purgeOrphans } from '../src/server/storage/service'
import { drainTeacher, generateTeacherNotifications } from '../src/server/teacherNotify/service'
import { attendanceSummary, durationText, makeupPeriods, missingEvidence } from '../src/shared/makeupReport'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
const at = (d: string, hhmm: string) => Date.parse(`${d}T${hhmm}:00+07:00`)
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
async function upload(cookie: string, kind = 'evidence') {
  const { SELF } = await import('cloudflare:test')
  return SELF.fetch(`http://x/api/files?kind=${kind}`, { method: 'POST', headers: { cookie, 'content-type': 'image/jpeg' }, body: JPG })
}

/** จันทร์: ห้อง A 08:00–11:00 = 3 คาบ (คาบละ 60 นาที) · ห้อง B 13:40–16:20 = 4 คาบ (คาบละ 40 นาที) · ปิด จ. 7 ม.ค. 2030 */
async function setup() {
  const cookie = await loginTeacher()
  const a = await seedClass(db(), { schoolName: 'ประทีป', name: 'ประทีป ชั้น 5' })
  const b = await seedClass(db(), { schoolId: a.schoolId, name: 'ประทีป ชั้น 2' })
  for (const [classId, start, end, periods] of [[a.classId, '08:00', '11:00', 3], [b.classId, '13:40', '16:20', 4]] as const) {
    const { id } = await json(await postJson('/api/teacher/timetable', { classId, weekday: 1, start, end }, { cookie }))
    expect((await putJson(`/api/teacher/timetable/${id}/periods`, { periods }, cookie)).status).toBe(200)
  }
  const { id: closureId } = await json(await postJson('/api/teacher/closures', { schoolId: a.schoolId, from: '2030-01-07', to: '2030-01-07', reason: 'leave', note: 'ไม่สบาย' }, { cookie }))
  const add = (classId: string, start: string, end: string, x: object = {}) =>
    postJson('/api/teacher/makeups', { closureId, classIds: [classId], date: '2030-01-09', start, end, mode: 'online', forDate: '2030-01-07', ...x }, { cookie })
  return { cookie, a: a.classId, b: b.classId, schoolId: a.schoolId, closureId, add }
}

describe('ชดได้ไม่เกินคาบที่ขาด', () => {
  it('คิดคาบตามความยาวคาบของวันที่ขาด · น้อยกว่าได้ · เกิน/ครบแล้ว/ไม่ได้ขาด บันทึกไม่ได้', async () => {
    expect(makeupPeriods({ start: '08:15', end: '11:00' }, 60)).toBe(3)
    expect(makeupPeriods({ start: '13:40', end: '15:00' }, 40)).toBe(2)
    const { cookie, a, b, closureId, add } = await setup()
    const missed = async () => (await json(await getJson('/api/teacher/makeup-report/missed', cookie))).map((m: { classId: string; closed: number; madeUp: number; minutesPerPeriod: number }) => [m.classId, m.closed, m.madeUp, m.minutesPerPeriod])
    expect((await missed()).sort()).toEqual([[a, 3, 0, 60], [b, 4, 0, 40]].sort())

    // 3 ชม. ของห้องคาบละ 60 นาที = 3 คาบ พอดี (ไม่ใช่ 4)
    const over = await add(a, '18:00', '22:00')
    expect(over.status).toBe(400)
    expect((await json(over)).error).toMatchObject({ code: 'makeup_over', message: expect.stringContaining('อยู่ 3 คาบ แต่ครั้งนี้ 4 คาบ') })
    expect((await add(a, '20:30', '22:30')).status).toBe(200) // 2 คาบ น้อยกว่าที่ขาด
    expect((await add(a, '18:00', '20:00')).status).toBe(400) // เหลือ 1
    expect((await add(a, '18:00', '19:00')).status).toBe(200)
    expect((await json(await add(a, '18:00', '18:30'))).error.message).toContain('ครบแล้ว')
    expect((await add(b, '09:00', '12:00', { periods: 5 })).status).toBe(400)
    // หลายห้อง: ห้องหนึ่งเกิน = ไม่บันทึกทั้งหมด
    expect((await postJson('/api/teacher/makeups', { closureId, classIds: [b, a], date: '2030-01-09', start: '09:00', end: '09:40', mode: 'onsite' }, { cookie })).status).toBe(400)
    expect((await missed()).sort()).toEqual([[a, 3, 3, 60], [b, 4, 0, 40]].sort())
    // วันที่ห้องนั้นไม่ได้ขาด
    expect((await json(await add(b, '09:00', '09:40', { forDate: '2030-01-08' }))).error.code).toBe('not_missed')
  })

  it('ปิดหลายวัน: ไม่ระบุวัน → นับให้วันแรกที่ยังขาด แล้ววันถัดไป', async () => {
    const { cookie, a, schoolId } = await setup()
    const { id } = await json(await postJson('/api/teacher/closures', { schoolId, from: '2030-01-14', to: '2030-01-21', reason: 'exam', note: '' }, { cookie }))
    const add = () => postJson('/api/teacher/makeups', { closureId: id, classIds: [a], date: '2030-02-02', start: '08:00', end: '11:00', mode: 'onsite' }, { cookie })
    expect([(await add()).status, (await add()).status, (await add()).status]).toEqual([200, 200, 400])
    const rows = await json(await getJson('/api/teacher/makeup-report?month=2030-02', cookie))
    expect(rows.map((r: { missed: { date: string; closed: number; madeUp: number } }) => [r.missed.date, r.missed.closed, r.missed.madeUp])).toEqual([
      ['2030-01-14', 3, 3],
      ['2030-01-21', 3, 3],
    ])
  })
})

describe('สรุปและหลักฐาน', () => {
  it('ชดของวันไหน · มา/ลา/ขาด · แนบรูป/ลิงก์ → ครบ 4 · เปลี่ยนรูป ลบคาบ = ไฟล์เก่าหาย · นักเรียนเปิดรูปไม่ได้', async () => {
    const { cookie, a, add } = await setup()
    const st = []
    for (let i = 0; i < 6; i++) st.push(await seedStudent(db(), a))
    await seedStudent(db(), a, { active: false })
    const { ids } = await json(await add(a, '20:30', '22:30'))
    const id = ids[0]
    const get = async () => json(await getJson(`/api/teacher/makeup-report/${id}`, cookie))
    expect(await get()).toMatchObject({ periods: 2, mode: 'online', missed: { date: '2030-01-07', closed: 3, madeUp: 2, note: 'ไม่สบาย' }, evidence: {}, attendance: null })

    const { day } = await openDay(db(), a, '2030-01-09')
    for (const [i, s] of (['late', 'sick', 'leave', 'absent'] as const).entries()) await setStatus(db(), day!.id, st[i].id, s, 'teacher')
    let m = await get()
    expect(m.attendance).toEqual({ present: 2, late: 1, sick: 1, leave: 1, absent: 1 })
    expect(attendanceSummary(m.attendance)).toEqual({ came: 3, leave: 2, absent: 1, total: 6 })
    expect(missingEvidence(m)).toHaveLength(4)

    const key = async () => (await json(await upload(cookie))).key as string
    const put = (kind: string, k: string) => putJson(`/api/teacher/makeup-report/${id}/evidence/${kind}`, { key: k }, cookie)
    const k1 = await key()
    expect((await put('start', k1)).status).toBe(200)
    await put('end', await key())
    await put('chat', await key())
    expect((await put('start', 'evi/NOPE.jpg')).status).toBe(404)
    expect((await put('start', 'face/x/1.jpg')).status).toBe(400)
    expect((await put('other', k1)).status).toBe(400)
    expect((await putJson(`/api/teacher/makeup-report/${id}/meet`, { meetUrls: ['https://meet.google.com/abc', 'http://x'] }, cookie)).status).toBe(400)
    m = await json(await putJson(`/api/teacher/makeup-report/${id}/meet`, { meetUrls: ['https://meet.google.com/abc', ' https://meet.google.com/def ', 'https://meet.google.com/abc'] }, cookie))
    expect(m.meetUrls).toEqual(['https://meet.google.com/abc', 'https://meet.google.com/def'])
    expect(missingEvidence(m)).toEqual([])

    // เปลี่ยนรูป: ไฟล์เก่าถูกลบ · ไฟล์ที่ใช้อยู่ไม่ถูกเก็บกวาด
    const k2 = await key()
    await put('start', k2)
    expect(await env.BUCKET.head(k1)).toBeNull()
    await purgeOrphans(db(), env.BUCKET, Date.now() + 3 * 86400_000)
    expect(await env.BUCKET.head(k2)).not.toBeNull()

    // นักเรียน/คนนอกเปิดไม่ได้ อัปโหลดไม่ได้
    const sc = await studentCookie(st[0].id)
    expect((await getJson(`/api/files/${k2}`, cookie)).status).toBe(200)
    expect((await getJson(`/api/files/${k2}`, sc)).status).toBe(404)
    expect((await getJson(`/api/files/${k2}`)).status).toBe(401)
    expect((await upload(sc)).status).toBe(401)
    expect((await getJson(`/api/teacher/makeup-report/${id}`, sc)).status).toBe(401)

    m = await json(await del(`/api/teacher/makeup-report/${id}/evidence/end`, cookie))
    expect(m.evidence.end).toBeUndefined()
    expect((await del(`/api/teacher/makeups/${id}`, cookie)).status).toBe(200)
    expect(await env.BUCKET.head(k2)).toBeNull()
    expect((await getJson(`/api/teacher/makeup-report/${id}`, cookie)).status).toBe(404)
  })

  it('ออนไซต์ใช้รูป 2 รูป + ลิงก์คลิป YouTube · รายเดือน/ทั้งเทอม · เดือนผิดรูปแบบ', async () => {
    const { cookie, a, b, add } = await setup()
    const { ids } = await json(await add(b, '09:00', '10:20', { mode: 'onsite' }))
    await add(a, '09:00', '10:00', { date: '2030-02-01' })
    expect((await putJson(`/api/teacher/makeup-report/${ids[0]}/evidence/chat`, { key: 'evi/A.jpg' }, cookie)).status).toBe(400)
    expect((await putJson(`/api/teacher/makeup-report/${ids[0]}/meet`, { meetUrls: [] }, cookie)).status).toBe(400)
    const jan = await json(await getJson('/api/teacher/makeup-report?month=2030-01', cookie))
    expect(jan).toHaveLength(1)
    expect(missingEvidence(jan[0])).toHaveLength(3)
    // คลิป YouTube ที่สอนวันนั้น: หลายคลิป · ทุกรูปแบบลิงก์ → youtu.be · คลิปซ้ำเก็บครั้งเดียว · ลิงก์อื่น/เกิน 10 ไม่รับ · คาบออนไลน์ใช้ไม่ได้
    const video = (id: string, videoUrls: string[]) => putJson(`/api/teacher/makeup-report/${id}/video`, { videoUrls }, cookie)
    const saved = await json(await video(ids[0], [' https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s ', 'https://youtube.com/shorts/aaaaaaaaaaa', 'https://youtu.be/dQw4w9WgXcQ']))
    expect(saved.videoUrls).toEqual(['https://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/aaaaaaaaaaa'])
    expect(missingEvidence(saved)).toHaveLength(2)
    expect((await video(ids[0], ['https://youtu.be/dQw4w9WgXcQ', 'https://drive.google.com/file/d/1'])).status).toBe(400)
    expect((await video(ids[0], Array.from({ length: 11 }, (_, i) => `https://youtu.be/${String(i).padStart(11, 'x')}`))).status).toBe(400)
    expect((await json(await getJson(`/api/teacher/makeup-report/${ids[0]}`, cookie))).videoUrls).toHaveLength(2)
    expect((await json(await video(ids[0], []))).videoUrls).toEqual([])
    const [feb] = await json(await getJson('/api/teacher/makeup-report?month=2030-02', cookie))
    expect((await video(feb.id, ['https://youtu.be/dQw4w9WgXcQ'])).status).toBe(400)
    expect(await json(await getJson('/api/teacher/makeup-report', cookie))).toHaveLength(2)
    expect((await getJson('/api/teacher/makeup-report?month=2030-13', cookie)).status).toBe(400)
    // สัปดาห์ ส.–ศ.
    const week = async (q: string) => (await json(await getJson(`/api/teacher/makeup-report?${q}`, cookie))).map((m: { date: string }) => m.date)
    expect(await week('from=2030-01-05&to=2030-01-11')).toEqual(['2030-01-09'])
    expect(await week('from=2030-01-26&to=2030-02-01')).toEqual(['2030-02-01'])
    expect(await week('from=2030-01-12&to=2030-01-18')).toEqual([])
    for (const q of ['from=2030-01-05', 'from=x&to=2030-01-11']) expect((await getJson(`/api/teacher/makeup-report?${q}`, cookie)).status).toBe(400)
    expect((await getJson('/api/teacher/makeup-report')).status).toBe(401)
    expect(durationText('20:30', '22:30')).toBe('2 ชม.')
    expect(durationText('13:40', '15:00')).toBe('1 ชม. 20 นาที')
  })
})

describe('แจ้งเตือนถ่ายหลักฐาน', () => {
  const D = '2030-01-09'
  const inbox = async () => (await env.DB.prepare(`SELECT title, body, url FROM teacher_notifications WHERE kind = 'evidence' ORDER BY created_at`).all<{ title: string; body: string; url: string }>()).results
  it('หลังเริ่ม 10 นาที · ก่อนหมดคาบ 10 นาที · จบแล้วยังขาด — ครั้งเดียวต่อช่วง · แนบแล้วไม่เตือน · ปิดได้', async () => {
    const { cookie, a, b, add } = await setup()
    const id = (await json(await add(a, '20:30', '22:30'))).ids[0]
    const run = (t: string) => generateTeacherNotifications(db(), at(D, t))
    await run('20:35')
    expect(await inbox()).toEqual([])
    for (const t of ['20:40', '20:45', '22:15']) await run(t)
    expect(await inbox()).toEqual([{ title: '💻 แคปหน้าจอการสอนชด', body: expect.stringContaining('ประทีป ชั้น 5 · 20:30–22:30 · รูปที่ 1 และใส่ลิงก์ Meet'), url: `/teacher/makeups/${id}` }])
    await run('22:20')
    expect((await inbox())[1].title).toContain('ใกล้หมดคาบ')
    await run('22:30')
    await run('22:35')
    expect((await inbox()).map((x) => x.title)).toHaveLength(3)
    expect((await inbox())[2].title).toBe('📎 สอนชดจบแล้ว ยังขาดหลักฐาน 4 อย่าง')

    // แนบรูปแรกแล้ว → ไม่เตือนรูปแรก
    const id2 = (await json(await add(b, '09:00', '10:20', { mode: 'onsite' }))).ids[0]
    await putJson(`/api/teacher/makeup-report/${id2}/evidence/start`, { key: (await json(await upload(cookie))).key }, cookie)
    await run('09:10')
    expect(await inbox()).toHaveLength(3)
    await run('10:10')
    expect((await inbox()).some((x) => x.title === '📷 ถ่ายบรรยากาศในห้อง (สอนชด) · ใกล้หมดคาบ')).toBe(true)
    // ปิดเรื่องนี้
    const s = await json(await getJson('/api/teacher/notify-settings', cookie))
    expect(s.makeupEvidence).toEqual({ on: true })
    await putJson('/api/teacher/notify-settings', { ...s, makeupEvidence: { on: false } }, cookie)
    await run('10:30')
    expect(await inbox()).toHaveLength(4)
  })

  it('สอนค่ำ: ส่งได้แม้อยู่ในช่วงห้ามรบกวน (21:00–06:30) · คาบที่ชดไปนานแล้วไม่เตือนย้อนหลัง', async () => {
    const { cookie, a, add } = await setup()
    await add(a, '20:30', '22:30')
    await postJson('/api/teacher/push/subscribe', { endpoint: 'https://web.push.apple.com/x' }, { cookie })
    await generateTeacherNotifications(db(), at('2030-01-10', '02:00'))
    expect(await inbox()).toEqual([])
    await generateTeacherNotifications(db(), at(D, '22:20'))
    let sent = 0
    const send = async () => (sent++, 201)
    await drainTeacher(db(), at(D, '22:20'), send)
    expect(sent).toBe(1)
  })
})
