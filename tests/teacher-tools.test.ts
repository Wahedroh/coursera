import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import { classes } from '../src/server/db/schema'
import { eq } from 'drizzle-orm'
import { parsePrepLines, prepItemsFor } from '../src/shared/prep'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)

describe('ค้นหาด่วน', () => {
  it('ค้นนักเรียน (ชื่อ/นามสกุล/รหัส) · ห้อง · งาน · ไม่รวมห้องที่เก็บถาวร · ต้องเป็นครู', async () => {
    const cookie = await loginTeacher()
    const a = await seedClass(db(), { name: 'ประทีป ม.5' })
    const old = await seedClass(db(), { name: 'ประทีป ม.4 (เก่า)' })
    await seedStudent(db(), a.classId, { firstName: 'อามีนะห์', lastName: 'ใจดี', zipgradeId: '55123' })
    await seedStudent(db(), old.classId, { firstName: 'อามีน', lastName: 'เก่า', zipgradeId: '44001' })
    await db().update(classes).set({ archived: true }).where(eq(classes.id, old.classId))
    await postJson('/api/teacher/assignments', { classIds: [a.classId], title: 'ใบงานแรงเสียดทาน', instructions: '', attachmentKeys: [], dueAt: null, maxScore: 10, submitMode: 'text' }, { cookie })

    const s = async (q: string) => json(await getJson(`/api/teacher/search?q=${encodeURIComponent(q)}`, cookie))
    let r = await s('อามีน')
    expect(r.students).toHaveLength(1)
    expect(r.students[0].name).toMatch(/อามีนะห์ ใจดี$/)
    expect(r.students[0].className).toBe('ประทีป ม.5')
    expect((await s('55123')).students).toHaveLength(1)
    r = await s('ประทีป')
    expect(r.classes.map((x: { name: string }) => x.name)).toEqual(['ประทีป ม.5'])
    r = await s('แรงเสียด')
    expect(r.assignments).toMatchObject([{ title: 'ใบงานแรงเสียดทาน', className: 'ประทีป ม.5', classId: a.classId }])
    expect(await s('%')).toEqual({ students: [], classes: [], assignments: [] })
    expect((await getJson('/api/teacher/search?q=a')).status).toBe(401)
  })
})

describe('เช็กลิสต์ของที่ต้องเตรียม', () => {
  it('บรรทัดละรายการ · ทุกโรงเรียน + เฉพาะโรงเรียน · บันทึกแล้วอ่านกลับได้', async () => {
    expect(parsePrepLines(' ปากกา \n\nใบงาน\nปากกา')).toEqual(['ปากกา', 'ใบงาน'])
    const cookie = await loginTeacher()
    expect(await json(await getJson('/api/teacher/prep-checklists', cookie))).toEqual({ common: [], bySchool: {} })
    const saved = await json(await putJson('/api/teacher/prep-checklists', { common: ['ปากกาไวท์บอร์ด'], bySchool: { s1: ['สายHDMI'], s2: [] } }, cookie))
    expect(saved).toEqual({ common: ['ปากกาไวท์บอร์ด'], bySchool: { s1: ['สายHDMI'] } })
    const got = await json(await getJson('/api/teacher/prep-checklists', cookie))
    expect(prepItemsFor(got, 's1')).toEqual(['ปากกาไวท์บอร์ด', 'สายHDMI'])
    expect(prepItemsFor(got, 's2')).toEqual(['ปากกาไวท์บอร์ด'])
    expect((await putJson('/api/teacher/prep-checklists', { common: [''], bySchool: {} }, cookie)).status).toBe(400)
  })
})
