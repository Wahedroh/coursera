import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '../src/server/db/client'
import type { LessonClip } from '../src/shared/lessons'
import { getJson, json, loginTeacher, postJson, putJson, resetDb, seedClass, seedStudent, studentCookie } from './helpers'

const db = () => getDb(env)
beforeEach(resetDb)
const VIDEO = { title: 'คลิป 1', description: '', url: 'https://youtu.be/dQw4w9WgXcQ' }

/** ห้อง A, B ใช้แผนเดียวกัน · ห้อง C ใช้แผนอื่น */
async function setup() {
  const cookie = await loginTeacher()
  const a = await seedClass(db(), { schoolName: 'ประทีป', name: 'ก' })
  const b = await seedClass(db(), { schoolId: a.schoolId, name: 'ข' })
  const c = await seedClass(db(), { schoolId: a.schoolId, name: 'ค' })
  const mk = async (name: string, topics: object[], classIds: string[]) => {
    const { id } = await json(await postJson('/api/teacher/lesson-plans', { name, topics }, { cookie }))
    await putJson(`/api/teacher/lesson-plans/${id}/classes`, { classIds }, cookie)
    return id as string
  }
  const planId = await mk('ม.5', [{ title: 'การดล', chapter: 'โมเมนตัม' }, { title: 'การชน', chapter: 'โมเมนตัม' }, { title: 'ความร้อน' }], [a.classId, b.classId])
  const other = await mk('ม.2', [{ title: 'แสง' }], [c.classId])
  const plans = await json(await getJson('/api/teacher/lesson-plans', cookie))
  const ids = (id: string): string[] => plans.find((p: { id: string }) => p.id === id).topics.map((t: { id: string }) => t.id)
  const list = async (classId: string) => (await json(await getJson(`/api/teacher/classes/${classId}/videos`, cookie))) as { id: string; topicIds: string[] }[]
  const student = await studentCookie((await seedStudent(db(), a.classId)).id)
  const lessons = async (): Promise<LessonClip[]> => (await json(await getJson('/api/student/lessons', student))).clips
  return { cookie, a: a.classId, b: b.classId, c: c.classId, planId, topics: ids(planId), light: ids(other)[0], list, student, lessons }
}

describe('คลิปผูกกับหัวข้อในแผนการสอน', () => {
  it('ลงหลายห้อง: ผูกเฉพาะห้องที่ใช้แผนนั้น เรียงตามแผน · แก้ได้ · แอปรุ่นเก่าแก้คลิปแล้วหัวข้อไม่หาย', async () => {
    const x = await setup()
    const [impulse, collide] = x.topics
    const { ids } = await json(await postJson('/api/teacher/videos', { ...VIDEO, classIds: [x.a, x.b, x.c], topicIds: [collide, impulse, 'ไม่มีจริง'] }, { cookie: x.cookie }))
    expect([(await x.list(x.a))[0].topicIds, (await x.list(x.b))[0].topicIds, (await x.list(x.c))[0].topicIds]).toEqual([[impulse, collide], [impulse, collide], []])

    await putJson(`/api/teacher/videos/${ids[0]}`, { ...VIDEO, title: 'ใหม่' }, x.cookie)
    expect((await x.list(x.a))[0].topicIds).toEqual([impulse, collide])
    await putJson(`/api/teacher/videos/${ids[0]}`, { ...VIDEO, topicIds: [x.light, collide] }, x.cookie)
    expect((await x.list(x.a))[0].topicIds).toEqual([collide])
    await putJson(`/api/teacher/videos/${ids[0]}`, { ...VIDEO, topicIds: [] }, x.cookie)
    expect((await x.list(x.a))[0].topicIds).toEqual([])
  })

  it('นักเรียน: เห็นคลิปในหน้าเนื้อหา + ชื่อเรื่องในคลิป · ไม่เห็นคลิปที่ซ่อน/คลิปที่ไม่ผูก/คลิปห้องอื่น · ดูแล้วกี่ %', async () => {
    const x = await setup()
    const [impulse, collide] = x.topics
    const add = async (body: object, classId = x.a) => (await json(await postJson('/api/teacher/videos', { ...VIDEO, classIds: [classId], ...body }, { cookie: x.cookie }))).ids[0] as string
    const one = await add({ topicIds: [impulse, collide] })
    await add({ title: 'ไม่ผูก' })
    await add({ title: 'ห้องอื่น', topicIds: [impulse] }, x.b)
    const hidden = await add({ title: 'ซ่อน', topicIds: [collide] })
    await putJson(`/api/teacher/videos/${hidden}/published`, { published: false }, x.cookie)
    expect(await x.lessons()).toEqual([{ id: one, title: 'คลิป 1', topicIds: [impulse, collide], percent: 0, done: false }])
    expect((await json(await getJson(`/api/student/videos/${one}`, x.student))).topics).toEqual(['โมเมนตัม › การดล', 'โมเมนตัม › การชน'])
    const clips = await json(await getJson('/api/student/videos', x.student))
    expect(clips.map((v: { title: string; topics: string[] }) => [v.title, v.topics.length]).sort()).toEqual([['คลิป 1', 2], ['ไม่ผูก', 0]].sort())

    const watch = (s: number) => postJson(`/api/student/videos/${one}/progress`, { watchedSeconds: s, durationSeconds: 100 }, { cookie: x.student })
    await watch(40)
    expect((await x.lessons())[0]).toMatchObject({ percent: 40, done: false })
    await watch(95)
    expect((await x.lessons())[0]).toMatchObject({ percent: 95, done: true })
  })

  it('ลบหัวข้อออกจากแผน: คลิปยังอยู่ ไม่พัง · คัดลอกคลิป: หัวข้อตามไปเฉพาะห้องที่ใช้แผนเดียวกัน', async () => {
    const x = await setup()
    const [impulse, collide] = x.topics
    const { ids } = await json(await postJson('/api/teacher/videos', { ...VIDEO, classIds: [x.a], topicIds: [impulse, collide] }, { cookie: x.cookie }))
    expect((await postJson('/api/teacher/copy', { type: 'video', ids, classIds: [x.b, x.c], publishMode: 'now' }, { cookie: x.cookie })).status).toBe(200)
    expect([(await x.list(x.b))[0].topicIds, (await x.list(x.c))[0].topicIds]).toEqual([[impulse, collide], []])
    await putJson(`/api/teacher/lesson-plans/${x.planId}`, { name: 'ม.5', topics: [{ id: collide, title: 'การชน', chapter: null }] }, x.cookie)
    expect((await json(await getJson(`/api/student/videos/${ids[0]}`, x.student))).topics).toEqual(['การชน'])
  })
})
