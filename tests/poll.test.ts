import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { del, getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('โพลสด 1 ข้อ', () => {
  it('ครูเปิดโพล → นักเรียนตอบ/เปลี่ยนคำตอบ → ครูเห็นจำนวนสด → ปิดแล้วนักเรียนเห็นเฉลยและกราฟ', async () => {
    const cookie = await loginTeacher()
    const { classId } = await seedClass(db())
    const other = await seedClass(db())
    const s1 = await seedStudent(db(), classId)
    const s2 = await seedStudent(db(), classId)
    const s3 = await seedStudent(db(), classId)
    const outsider = await seedStudent(db(), other.classId)
    const [c1, c2, cOut] = await Promise.all([studentCookie(s1.id), studentCookie(s2.id), studentCookie(outsider.id)])

    expect(await json(await getJson(`/api/teacher/classes/${classId}/poll`, cookie))).toBeNull()
    expect(await json(await getJson('/api/student/poll', c1))).toBeNull()
    expect((await postJson(`/api/teacher/classes/${classId}/polls`, { question: 'x', choices: ['a'], correct: null }, { cookie })).status).toBe(400)
    expect((await postJson(`/api/teacher/classes/${classId}/polls`, { question: 'x', choices: ['a', 'b'], correct: 3 }, { cookie })).status).toBe(400)
    const res = await postJson(`/api/teacher/classes/${classId}/polls`, { question: 'ถ้า $F = ma$ แล้ว a = ?', choices: ['F/m', 'Fm', 'm/F'], correct: 0 }, { cookie })
    expect(res.status).toBe(201)
    const { id } = await json(res)

    // นักเรียนเห็นคำถาม แต่ยังไม่เห็นเฉลย/กราฟ
    let sp = await json(await getJson('/api/student/poll', c1))
    expect(sp).toMatchObject({ id, open: true, mine: null, correct: null, counts: null, choices: ['F/m', 'Fm', 'm/F'] })
    expect(await json(await getJson('/api/student/poll', cOut))).toBeNull()
    expect((await putJson(`/api/student/poll/${id}`, { choice: 0 }, cOut)).status).toBe(404)

    expect((await putJson(`/api/student/poll/${id}`, { choice: 1 }, c1)).status).toBe(200)
    expect((await putJson(`/api/student/poll/${id}`, { choice: 0 }, c1)).status).toBe(200) // เปลี่ยนใจ
    expect((await putJson(`/api/student/poll/${id}`, { choice: 2 }, c2)).status).toBe(200)
    expect((await putJson(`/api/student/poll/${id}`, { choice: 5 }, c2)).status).toBe(400)
    let tp = await json(await getJson(`/api/teacher/classes/${classId}/poll`, cookie))
    expect(tp).toMatchObject({ id, open: true, counts: [1, 0, 1], answered: 2, students: 3, correct: 0 })
    expect((await json(await getJson('/api/student/poll', c1))).mine).toBe(0)

    expect((await postJson(`/api/teacher/polls/${id}/close`, {}, { cookie })).status).toBe(200)
    expect((await putJson(`/api/student/poll/${id}`, { choice: 1 }, c1)).status).toBe(409)
    sp = await json(await getJson('/api/student/poll', c2))
    expect(sp).toMatchObject({ open: false, mine: 2, correct: 0, counts: [1, 0, 1] })

    // โพลใหม่ปิดโพลเก่าที่ค้างอยู่อัตโนมัติ
    const { id: id2 } = await json(await postJson(`/api/teacher/classes/${classId}/polls`, { question: 'เห็นด้วยไหม', choices: ['ใช่', 'ไม่'], correct: null }, { cookie }))
    const { id: id3 } = await json(await postJson(`/api/teacher/classes/${classId}/polls`, { question: 'อีกข้อ', choices: ['ใช่', 'ไม่'], correct: null }, { cookie }))
    expect((await putJson(`/api/student/poll/${id2}`, { choice: 0 }, c1)).status).toBe(409)
    tp = await json(await getJson(`/api/teacher/classes/${classId}/poll`, cookie))
    expect(tp.id).toBe(id3)
    expect((await getJson(`/api/teacher/classes/${classId}/poll`)).status).toBe(401)
    expect((await getJson('/api/student/poll')).status).toBe(401)

    // ลบนักเรียนถาวรได้แม้เคยตอบโพล
    expect((await del(`/api/teacher/students/${s1.id}`, cookie)).status).toBe(200)
    void s3
  })
})
