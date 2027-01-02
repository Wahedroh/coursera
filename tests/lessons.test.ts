import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { lessonLogs } from '../src/server/db/schema'
import { groupTopics, matchTopicIds, parseTopicLines, progressText, topicsToText } from '../src/shared/lessons'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('แผนการสอน', () => {
  it('วางหัวข้อทีละบรรทัด (ไม่ต้องใส่คาบ · แบบเก่าที่มี "| คาบ" ตัดออกให้)', () => {
    const flat = (...titles: string[]) => titles.map((title) => ({ title, chapter: null }))
    expect(parseTopicLines('1. การเคลื่อนที่แนวตรง | 4\n2) แรงและกฎของนิวตัน|6 คาบ\n\nงานและพลังงาน\n')).toEqual(flat('การเคลื่อนที่แนวตรง', 'แรงและกฎของนิวตัน', 'งานและพลังงาน'))
    expect(parseTopicLines('ไฟฟ้า 2\nบทที่ 3 | แสงและเสียง')).toEqual(flat('ไฟฟ้า 2', 'บทที่ 3 | แสงและเสียง'))
    // มีแต่ขีด ไม่มีชื่อเรื่อง = หัวข้อธรรมดา
    expect(parseTopicLines('- แรง\n- งาน')).toEqual(flat('แรง', 'งาน'))
    expect(progressText({ current: null, done: 3, total: 3 })).toBe('สอนครบแล้ว (3/3)')
    expect(progressText({ current: null, done: 0, total: 0 })).toBe('แผนยังไม่มีหัวข้อ')
  })

  it('หัวข้อย่อย: ขีดนำหน้าอยู่ใต้ชื่อเรื่อง · แปลงกลับเป็นข้อความเดิม · จัดกลุ่ม · แก้แล้วติ๊กเดิมไม่หาย', () => {
    const text = 'งาน พลังงาน\n- งาน\n- กำลัง\nความร้อน\nโมเมนตัม\n- การดล\n- การชน'
    const lines = parseTopicLines(text)
    expect(lines).toEqual([
      { title: 'งาน', chapter: 'งาน พลังงาน' },
      { title: 'กำลัง', chapter: 'งาน พลังงาน' },
      { title: 'ความร้อน', chapter: null },
      { title: 'การดล', chapter: 'โมเมนตัม' },
      { title: 'การชน', chapter: 'โมเมนตัม' },
    ])
    expect(topicsToText(lines)).toBe(text)
    // ขีดแบบ iPhone / จุด / เลข 1.1
    expect(parseTopicLines('1. งาน พลังงาน\n1.1 งาน\n– กำลัง\n2. ความร้อน')).toEqual(lines.slice(0, 3))
    expect(groupTopics(lines).map((g) => [g.chapter, g.topics.length])).toEqual([['งาน พลังงาน', 2], [null, 1], ['โมเมนตัม', 2]])
    expect(progressText({ current: { id: 'x', ...lines[4] }, done: 4, total: 5 })).toBe('ต่อไป: โมเมนตัม › การชน (สอนแล้ว 4/5)')

    const old = lines.map((l, i) => ({ id: `t${i}`, ...l }))
    const ids = (t: string) => matchTopicIds(old, parseTopicLines(t)).map((x) => x.id)
    expect(ids(text)).toEqual(['t0', 't1', 't2', 't3', 't4'])
    expect(ids(text.replace('กำลัง', 'กำลังและประสิทธิภาพ'))).toEqual(['t0', 't1', 't2', 't3', 't4']) // แก้ชื่อ
    expect(ids(text.replace('- งาน\n', '- งาน\n- งานของแรงเสียดทาน\n'))).toEqual(['t0', undefined, 't1', 't2', 't3', 't4']) // แทรก
    expect(ids(text.replace('ความร้อน', 'ความร้อน\n- อุณหภูมิ\n- การถ่ายโอน'))).toEqual(['t0', 't1', undefined, undefined, 't3', 't4']) // แตกเป็นหัวข้อย่อย ไม่เดาว่าติ๊กแล้ว
  })

  it('แผนที่มีหัวข้อย่อยจำนวนมาก: บันทึก/แก้/ติ๊กได้ · นับที่หัวข้อย่อย', async () => {
    const cookie = await loginTeacher()
    const a = await seedClass(db(), { schoolName: 'ประทีป', name: 'ประทีป ม.2' })
    const topics = Array.from({ length: 120 }, (_, i) => ({ title: `หัวข้อ ${i + 1}`, chapter: `เรื่อง ${Math.floor(i / 6) + 1}` }))
    const { id } = await json(await postJson('/api/teacher/lesson-plans', { name: 'ม.2', topics }, { cookie }))
    await putJson(`/api/teacher/lesson-plans/${id}/classes`, { classIds: [a.classId] }, cookie)
    const plan = async () => (await json(await getJson('/api/teacher/lesson-plans', cookie)))[0]
    const p = await plan()
    expect(p.topics.map(({ title, chapter }: { title: string; chapter: string }) => ({ title, chapter }))).toEqual(topics)
    await putJson(`/api/teacher/classes/${a.classId}/topics/${p.topics[0].id}/done`, { done: true, date: '2030-01-08' }, cookie)
    // ย้ายหัวข้อแรกไปท้าย ลบที่เหลือเกือบหมด
    expect((await putJson(`/api/teacher/lesson-plans/${id}`, { name: 'ม.2', topics: [p.topics[5], { ...p.topics[0], chapter: 'ท้ายเล่ม' }] }, cookie)).status).toBe(200)
    expect((await plan()).topics).toEqual([p.topics[5], { ...p.topics[0], chapter: 'ท้ายเล่ม' }])
    const [g] = await json(await getJson('/api/teacher/lesson-progress', cookie))
    expect(g).toMatchObject({ total: 2, done: 1, current: { title: 'หัวข้อ 6', chapter: 'เรื่อง 1' }, last: { topicTitle: 'ท้ายเล่ม › หัวข้อ 1' } })
    expect((await del(`/api/teacher/lesson-plans/${id}`, cookie)).status).toBe(200)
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

describe('นักเรียนเห็นความคืบหน้าของเนื้อหา', () => {
  it('เห็นเฉพาะห้องตัวเอง · ตามที่ครูติ๊ก · ไม่มีโน้ตของครู ชื่อแผน หรือการเทียบห้อง · ต้องเข้าสู่ระบบ', async () => {
    const cookie = await loginTeacher()
    const a = await seedClass(db(), { schoolName: 'ประทีป', name: 'ประทีป ม.5' })
    const b = await seedClass(db(), { schoolName: 'คัมภีร์', name: 'คัมภีร์ ม.5' })
    const c = await seedClass(db(), { schoolName: 'ดรุณ', name: 'ดรุณ ม.4' })
    const cookies = await Promise.all([a, b, c].map(async (x) => studentCookie((await seedStudent(db(), x.classId)).id)))
    const topics = [{ title: 'งาน', chapter: 'งาน พลังงาน' }, { title: 'กำลัง', chapter: 'งาน พลังงาน' }, { title: 'ความร้อน', chapter: null }]
    const { id } = await json(await postJson('/api/teacher/lesson-plans', { name: 'แผนลับครู', topics }, { cookie }))
    await putJson(`/api/teacher/lesson-plans/${id}/classes`, { classIds: [a.classId, b.classId] }, cookie)
    const [plan] = await json(await getJson('/api/teacher/lesson-plans', cookie))
    const ids = plan.topics.map((t: { id: string }) => t.id)
    const tick = (topic: string, done: boolean) => putJson(`/api/teacher/classes/${a.classId}/topics/${topic}/done`, { done, date: '2030-01-08' }, cookie)
    await tick(ids[0], true)
    await postJson(`/api/teacher/classes/${a.classId}/lesson-logs`, { date: '2030-01-09', topicId: ids[1], note: 'ห้องนี้คุยเก่ง' }, { cookie })

    const mine = await getJson('/api/student/lessons', cookies[0])
    const text = await mine.clone().text()
    expect(await json(mine)).toEqual({
      clips: [],
      total: 3,
      done: 1,
      nextId: ids[1],
      topics: topics.map((t, i) => ({ id: ids[i], ...t, doneOn: i ? null : '2030-01-08' })),
    })
    for (const x of ['ห้องนี้คุยเก่ง', 'แผนลับครู', 'behind']) expect(text).not.toContain(x)
    expect(await json(await getJson('/api/student/lessons', cookies[1]))).toMatchObject({ total: 3, done: 0, nextId: ids[0] })
    expect(await json(await getJson('/api/student/lessons', cookies[2]))).toEqual({ total: 0, done: 0, nextId: null, topics: [], clips: [] })

    // การ์ดหน้าแรก
    const card = async (i: number) => (await json(await getJson('/api/student/home-cards', cookies[i]))).lessons
    expect(await card(0)).toEqual({ total: 3, done: 1, next: { title: 'กำลัง', chapter: 'งาน พลังงาน' } })
    expect(await card(2)).toBeNull()
    for (const t of ids) await tick(t, true)
    expect(await card(0)).toEqual({ total: 3, done: 3, next: null })
    await tick(ids[2], false)
    expect(await card(0)).toMatchObject({ done: 2, next: { title: 'ความร้อน' } })

    expect((await getJson('/api/student/lessons')).status).toBe(401)
    expect((await getJson('/api/student/lessons', cookie)).status).toBeGreaterThanOrEqual(401)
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
