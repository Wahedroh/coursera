import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { lessonLogs } from '../src/server/db/schema'
import { parseTopicLines, progressText } from '../src/shared/lessons'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('แผนการสอน', () => {
  it('วางหัวข้อทีละบรรทัด (ไม่ต้องใส่คาบ · แบบเก่าที่มี "| คาบ" ตัดออกให้)', () => {
    expect(parseTopicLines('1. การเคลื่อนที่แนวตรง | 4\n- แรงและกฎของนิวตัน|6 คาบ\n\nงานและพลังงาน\n')).toEqual([
      { title: 'การเคลื่อนที่แนวตรง' },
      { title: 'แรงและกฎของนิวตัน' },
      { title: 'งานและพลังงาน' },
    ])
    expect(parseTopicLines('ไฟฟ้า 2\nบทที่ 3 | แสงและเสียง')).toEqual([{ title: 'ไฟฟ้า 2' }, { title: 'บทที่ 3 | แสงและเสียง' }])
    expect(progressText({ current: null, done: 3, total: 3 })).toBe('สอนครบแล้ว (3/3)')
    expect(progressText({ current: null, done: 0, total: 0 })).toBe('แผนยังไม่มีหัวข้อ')
  })

  it('ติ๊กเนื้อหาที่สอนแล้วแยกแต่ละห้อง · เอาติ๊กออกได้ โน้ตยังอยู่ · ช้ากว่าห้องอื่น · แก้รายการหัวข้อแล้วติ๊กยังอยู่', async () => {
    const cookie = await loginTeacher()
    const a = await seedClass(db(), { schoolName: 'ประทีป', name: 'ประทีป ม.5' })
    const b = await seedClass(db(), { schoolName: 'คัมภีร์', name: 'คัมภีร์ ม.5' })
    const body = { name: 'ฟิสิกส์ ม.5 เทอม 2', topics: [{ title: 'การเคลื่อนที่' }, { title: 'แรง' }, { title: 'งาน' }] }
    const res = await postJson('/api/teacher/lesson-plans', body, { cookie })
    expect(res.status).toBe(201)
    const { id: planId } = await json(res)
    expect((await putJson(`/api/teacher/lesson-plans/${planId}/classes`, { classIds: [a.classId, b.classId] }, cookie)).status).toBe(200)
    const [plan] = await json(await getJson('/api/teacher/lesson-plans', cookie))
    expect(plan.classIds.sort()).toEqual([a.classId, b.classId].sort())
    const [t1, t2, t3] = plan.topics

    // ห้อง a: สอนการเคลื่อนที่แล้ว จดโน้ตเรื่องแรง · ห้อง b: ยังไม่เริ่ม
    const note = (classId: string, x: Record<string, unknown>) => postJson(`/api/teacher/classes/${classId}/lesson-logs`, { date: '2030-01-09', note: 'ถึงกฎข้อ 2 หน้า 45', ...x }, { cookie })
    const tick = (classId: string, topicId: string, done: boolean, date = '2030-01-08') => putJson(`/api/teacher/classes/${classId}/topics/${topicId}/done`, { done, date }, cookie)
    const progress = async (classId: string) => (await json(await getJson('/api/teacher/lesson-progress', cookie))).find((p: { classId: string }) => p.classId === classId)
    expect((await tick(a.classId, t1.id, true)).status).toBe(200)
    await tick(a.classId, t1.id, true, '2030-01-20') // ติ๊กซ้ำ: วันที่เดิม ไม่เพิ่มรายการ
    expect((await note(a.classId, { topicId: t2.id })).status).toBe(201)
    // หัวข้อของแผนอื่น / ห้องที่ไม่มี / โน้ตว่าง / ไม่ได้ล็อกอิน
    expect((await tick(a.classId, 'nope', true)).status).toBe(400)
    expect((await tick('nope', t1.id, true)).status).toBe(404)
    expect((await note(a.classId, { topicId: 'nope' })).status).toBe(400)
    expect((await note('nope', { topicId: null })).status).toBe(404)
    expect((await note(a.classId, { topicId: null, note: ' ' })).status).toBe(400)
    expect((await putJson(`/api/teacher/classes/${a.classId}/topics/${t1.id}/done`, { done: true, date: '2030-01-08' })).status).toBe(401)

    const pa = await progress(a.classId)
    expect(pa).toMatchObject({ planName: 'ฟิสิกส์ ม.5 เทอม 2', total: 3, done: 1, current: { title: 'แรง' }, behindPeers: 0 })
    expect(pa.topics.map((x: { doneOn: string | null }) => x.doneOn)).toEqual(['2030-01-08', null, null])
    expect(pa.last).toMatchObject({ date: '2030-01-09', topicTitle: 'แรง', note: 'ถึงกฎข้อ 2 หน้า 45' })
    expect((await json(await getJson(`/api/teacher/classes/${a.classId}/brief`, cookie))).logs).toHaveLength(2)
    expect(await progress(b.classId)).toMatchObject({ done: 0, current: { title: 'การเคลื่อนที่' }, behindPeers: 1, last: null })

    // ข้ามลำดับได้ · เอาติ๊กออกแล้วโน้ตยังอยู่ · ไม่กระทบห้องอื่น
    await tick(b.classId, t3.id, true)
    expect(await progress(b.classId)).toMatchObject({ done: 1, current: { title: 'การเคลื่อนที่' }, behindPeers: 0 })
    await tick(b.classId, t3.id, false)
    expect(await progress(b.classId)).toMatchObject({ done: 0, last: null })
    await tick(a.classId, t2.id, true, '2030-01-10')
    expect(await progress(a.classId)).toMatchObject({ done: 2, current: { title: 'งาน' } })
    await tick(a.classId, t2.id, false)
    expect(await progress(a.classId)).toMatchObject({ done: 1, current: { title: 'แรง' }, last: { note: 'ถึงกฎข้อ 2 หน้า 45' } })
    // บันทึกแบบเก่า (จบหัวข้อพร้อมโน้ต): เอาติ๊กออกแล้วโน้ตไม่หาย
    await db().insert(lessonLogs).values({ id: 'old', classId: a.classId, date: '2030-01-07', topicId: t3.id, periods: 3, finished: true, note: 'หน้า 60', createdAt: 1 })
    expect(await progress(a.classId)).toMatchObject({ done: 2 })
    await tick(a.classId, t3.id, false)
    expect(await progress(a.classId)).toMatchObject({ done: 1 })
    expect((await json(await getJson(`/api/teacher/classes/${a.classId}/brief`, cookie))).logs.map((l: { note: string }) => l.note)).toContain('หน้า 60')

    // ภาพรวมทุกห้อง (เมนูห้องเรียน)
    const ov = await json(await getJson('/api/teacher/overview/lessons', cookie))
    expect(ov.classes.find((c: { classId: string }) => c.classId === a.classId).stat).toBe('ต่อไป: แรง (สอนแล้ว 1/3)')
    expect(ov.classes.find((c: { classId: string }) => c.classId === b.classId).stat).toBe('ต่อไป: การเคลื่อนที่ (สอนแล้ว 0/3) · ช้ากว่าห้องอื่น 1 หัวข้อ')

    // ลบหัวข้อ "งาน" + เพิ่ม "โมเมนตัม" + เปลี่ยนชื่อ "แรง" → บันทึกเดิมยังผูกอยู่
    expect((await putJson(`/api/teacher/lesson-plans/${planId}`, { name: 'ฟิสิกส์ ม.5', topics: [t1, { id: t2.id, title: 'แรงและกฎนิวตัน' }, { title: 'โมเมนตัม' }] }, cookie)).status).toBe(200)
    const after = (await json(await getJson('/api/teacher/lesson-progress', cookie))).find((p: { classId: string }) => p.classId === a.classId)
    expect(after).toMatchObject({ planName: 'ฟิสิกส์ ม.5', total: 3, done: 1, current: { id: t2.id, title: 'แรงและกฎนิวตัน' } })
    expect(after.topics.map((x: { id: string }) => x.id)).not.toContain(t3.id)

    // ลบบันทึก · เลิกผูกห้อง b · ลบแผน
    await del(`/api/teacher/classes/${a.classId}/lesson-logs/${after.last.id}`, cookie)
    expect((await json(await getJson(`/api/teacher/classes/${a.classId}/brief`, cookie))).logs.map((l: { id: string }) => l.id)).not.toContain(after.last.id)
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

    const { id: planId } = await json(await postJson('/api/teacher/lesson-plans', { name: 'ฟิสิกส์ ม.4', topics: [{ title: 'เวกเตอร์' }] }, { cookie }))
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
  })
})
