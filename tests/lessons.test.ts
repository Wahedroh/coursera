import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { parseTopicLines, progressText } from '../src/shared/lessons'
import { generateTeacherNotifications } from '../src/server/teacherNotify/service'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('แผนการสอน', () => {
  it('วางหัวข้อทีละบรรทัด "หัวข้อ | คาบ"', () => {
    expect(parseTopicLines('1. การเคลื่อนที่แนวตรง | 4\n- แรงและกฎของนิวตัน|6 คาบ\n\nงานและพลังงาน\n')).toEqual([
      { title: 'การเคลื่อนที่แนวตรง', periods: 4 },
      { title: 'แรงและกฎของนิวตัน', periods: 6 },
      { title: 'งานและพลังงาน', periods: 1 },
    ])
    expect(progressText({ current: null, done: 0, total: 0 })).toBe('แผนยังไม่มีหัวข้อ')
  })

  it('สอนถึงไหน: หัวข้อปัจจุบัน · คาบที่ใช้เทียบแผน · ช้ากว่าห้องอื่น · แก้รายการหัวข้อแล้วบันทึกยังอยู่', async () => {
    const cookie = await loginTeacher()
    const a = await seedClass(db(), { schoolName: 'ประทีป', name: 'ประทีป ม.5' })
    const b = await seedClass(db(), { schoolName: 'คัมภีร์', name: 'คัมภีร์ ม.5' })
    const body = { name: 'ฟิสิกส์ ม.5 เทอม 2', topics: [{ title: 'การเคลื่อนที่', periods: 2 }, { title: 'แรง', periods: 3 }, { title: 'งาน', periods: 2 }] }
    const res = await postJson('/api/teacher/lesson-plans', body, { cookie })
    expect(res.status).toBe(201)
    const { id: planId } = await json(res)
    expect((await putJson(`/api/teacher/lesson-plans/${planId}/classes`, { classIds: [a.classId, b.classId] }, cookie)).status).toBe(200)
    const [plan] = await json(await getJson('/api/teacher/lesson-plans', cookie))
    expect(plan.classIds.sort()).toEqual([a.classId, b.classId].sort())
    const [t1, t2, t3] = plan.topics

    // ห้อง a: การเคลื่อนที่ 3 คาบ (เกินแผน 1) จบ แล้วเริ่มแรง 1 คาบ · ห้อง b: ยังไม่เริ่ม
    const log = (classId: string, x: Record<string, unknown>) => postJson(`/api/teacher/classes/${classId}/lesson-logs`, { date: '2030-01-07', periods: 1, finished: false, note: '', ...x }, { cookie })
    await log(a.classId, { topicId: t1.id, periods: 2 })
    await log(a.classId, { topicId: t1.id, periods: 1, finished: true, date: '2030-01-08' })
    expect((await log(a.classId, { topicId: t2.id, date: '2030-01-09', note: 'ถึงกฎข้อ 2 หน้า 45' })).status).toBe(201)
    // หัวข้อของแผนอื่น / ห้องที่ไม่มี
    expect((await log(a.classId, { topicId: 'nope' })).status).toBe(400)
    expect((await log('nope', { topicId: null })).status).toBe(404)

    const prog = await json(await getJson('/api/teacher/lesson-progress', cookie))
    const pa = prog.find((p: { classId: string }) => p.classId === a.classId)
    const pb = prog.find((p: { classId: string }) => p.classId === b.classId)
    expect(pa).toMatchObject({ planName: 'ฟิสิกส์ ม.5 เทอม 2', total: 3, done: 1, current: { title: 'แรง' }, next: { title: 'งาน' }, currentUsed: 1, overPlan: 1, behindPeers: 0 })
    expect(pa.last).toMatchObject({ date: '2030-01-09', topicTitle: 'แรง', note: 'ถึงกฎข้อ 2 หน้า 45' })
    expect(pb).toMatchObject({ done: 0, current: { title: 'การเคลื่อนที่' }, behindPeers: 1, last: null })

    // ภาพรวมทุกห้อง (เมนูห้องเรียน)
    const ov = await json(await getJson('/api/teacher/overview/lessons', cookie))
    expect(ov.classes.find((c: { classId: string }) => c.classId === a.classId).stat).toBe('สอนถึง: แรง (1/3)')
    expect(ov.classes.find((c: { classId: string }) => c.classId === b.classId).stat).toBe('สอนถึง: การเคลื่อนที่ (0/3) · ช้ากว่าห้องอื่น 1 หัวข้อ')

    // ลบหัวข้อ "งาน" + เพิ่ม "โมเมนตัม" + เปลี่ยนชื่อ "แรง" → บันทึกเดิมยังผูกอยู่
    expect((await putJson(`/api/teacher/lesson-plans/${planId}`, { name: 'ฟิสิกส์ ม.5', topics: [t1, { id: t2.id, title: 'แรงและกฎนิวตัน', periods: 3 }, { title: 'โมเมนตัม', periods: 2 }] }, cookie)).status).toBe(200)
    const after = (await json(await getJson('/api/teacher/lesson-progress', cookie))).find((p: { classId: string }) => p.classId === a.classId)
    expect(after).toMatchObject({ planName: 'ฟิสิกส์ ม.5', total: 3, current: { id: t2.id, title: 'แรงและกฎนิวตัน' }, next: { title: 'โมเมนตัม' } })
    expect(after.topics.map((x: { id: string }) => x.id)).not.toContain(t3.id)

    // ลบบันทึก · เลิกผูกห้อง b · ลบแผน
    await del(`/api/teacher/classes/${a.classId}/lesson-logs/${after.last.id}`, cookie)
    expect((await json(await getJson(`/api/teacher/classes/${a.classId}/brief`, cookie))).progress.currentUsed).toBe(0)
    await putJson(`/api/teacher/lesson-plans/${planId}/classes`, { classIds: [a.classId] }, cookie)
    expect((await json(await getJson('/api/teacher/lesson-progress', cookie))).map((p: { classId: string }) => p.classId)).toEqual([a.classId])
    expect((await del(`/api/teacher/lesson-plans/${planId}`, cookie)).status).toBe(200)
    expect(await json(await getJson('/api/teacher/lesson-progress', cookie))).toEqual([])
    expect((await putJson(`/api/teacher/lesson-plans/${planId}`, body, cookie)).status).toBe(404)
    expect((await postJson('/api/teacher/lesson-plans', { name: '', topics: [] }, { cookie })).status).toBe(400)
  })
})

describe('ก่อนเข้าห้อง', () => {
  it('งานค้าง · ขาดติดกัน 2 ครั้ง · สอบย้อนหลังที่รอ · งานใกล้ครบกำหนด · แจ้งเตือนก่อนคาบบอกหัวข้อ', async () => {
    const cookie = await loginTeacher()
    const { classId } = await seedClass(db(), { schoolName: 'ดรุณ', name: 'ดรุณ ม.4' })
    const s1 = await seedStudent(db(), classId, { firstName: 'อามีน', lastName: 'ดือราแม' })
    const s2 = await seedStudent(db(), classId, { firstName: 'ซาฟียะห์', lastName: 'มะลี' })
    const t = Date.now()
    await postJson('/api/teacher/assignments', { title: 'ใบงาน 1', instructions: '', attachmentKeys: [], maxScore: 10, submitMode: 'text', dueAt: t - 86400_000, classIds: [classId] }, { cookie })
    await postJson('/api/teacher/assignments', { title: 'ใบงาน 2', instructions: '', attachmentKeys: [], maxScore: 10, submitMode: 'text', dueAt: t + 2 * 86400_000, classIds: [classId] }, { cookie })
    for (const date of ['2026-11-20', '2026-11-23']) {
      const day = await json(await postJson(`/api/teacher/classes/${classId}/attendance`, { date }, { cookie }))
      await putJson(`/api/teacher/attendance/${day.day.id}/records/${s1.id}`, { status: 'absent' }, cookie)
      await putJson(`/api/teacher/attendance/${day.day.id}/records/${s2.id}`, { status: date === '2026-11-20' ? 'absent' : 'present' }, cookie)
    }
    const { ids } = await json(await postJson('/api/teacher/score-items', { title: 'สอบย่อย 1', category: 'quiz', maxScore: 20, takenOn: new Date(t + 7 * 3600_000 - 86400_000).toISOString().slice(0, 10), makeupDays: 14, classIds: [classId] }, { cookie }))
    await putJson(`/api/teacher/score-items/${ids[0]}/published`, { published: true }, cookie)
    await putJson(`/api/teacher/score-items/${ids[0]}/scores/${s2.id}`, { score: null, absent: true, note: '' }, cookie)
    expect((await postJson('/api/student/makeups', { scoreItemId: ids[0], reason: 'ป่วย', mode: 'online' }, { cookie: await studentCookie(s2.id) })).status).toBeLessThan(300)

    const { id: planId } = await json(await postJson('/api/teacher/lesson-plans', { name: 'ฟิสิกส์ ม.4', topics: [{ title: 'เวกเตอร์', periods: 2 }] }, { cookie }))
    await putJson(`/api/teacher/lesson-plans/${planId}/classes`, { classIds: [classId] }, cookie)

    const b = await json(await getJson(`/api/teacher/classes/${classId}/brief`, cookie))
    expect(b).toMatchObject({ className: 'ดรุณ ม.4', schoolName: 'ดรุณ', studentCount: 2, owedPeriods: 0, progress: { current: { title: 'เวกเตอร์' } } })
    expect(b.overdue.map((o: { title: string; missing: number }) => [o.title, o.missing])).toEqual([['ใบงาน 1', 2]])
    expect(b.overdue[0].names).toEqual(['อามีน ดือราแม', 'ซาฟียะห์ มะลี'])
    expect(b.absentStreak).toEqual([{ id: s1.id, name: 'อามีน ดือราแม' }])
    expect(b.makeupExams).toEqual([expect.objectContaining({ name: 'ซาฟียะห์ มะลี', title: 'สอบย่อย 1', status: 'pending' })])
    expect(b.dueSoon.map((d: { title: string }) => d.title)).toEqual(['ใบงาน 2'])
    expect((await getJson('/api/teacher/classes/nope/brief', cookie)).status).toBe(404)
    expect((await getJson(`/api/teacher/classes/${classId}/brief`)).status).toBe(401)

    // แจ้งเตือนก่อนเข้าคาบ: บอกหัวข้อ + เปิดหน้าก่อนเข้าห้อง (จ. 2030-01-07 คาบ 08:30)
    await postJson('/api/teacher/timetable', { classId, weekday: 1, start: '08:30', end: '09:20' }, { cookie })
    await generateTeacherNotifications(db(), Date.parse('2030-01-07T08:20:00+07:00'))
    const list = await json(await getJson('/api/teacher/notifications', cookie))
    const pre = (list.items ?? list).find((n: { title: string }) => n.title.includes('เข้าคาบ'))
    expect(pre).toMatchObject({ url: `/teacher/classes/${classId}/brief` })
    expect(pre.body).toContain('สอนถึง: เวกเตอร์')
  })
})
