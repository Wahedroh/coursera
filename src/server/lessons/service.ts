import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm'
import { topicName, type ClassBrief, type ClassProgress, type LessonLog, type LessonLogInput, type LessonPlan, type LessonPlanInput, type LessonTopic, type StudentLessons } from '../../shared/lessons'
import { newId, type Db } from '../db/client'
import { classes, lessonLogs, lessonPlans, lessonTopics, schools } from '../db/schema'
import { apiError } from '../http'
import { owedMakeups } from '../workload/service'

// ---------- แผนการสอน ----------
export async function listPlans(db: Db): Promise<LessonPlan[]> {
  const [plans, topics, cls] = await Promise.all([
    db.select().from(lessonPlans).orderBy(asc(lessonPlans.name)),
    db.select().from(lessonTopics).orderBy(asc(lessonTopics.position)),
    db.select({ id: classes.id, planId: classes.lessonPlanId }).from(classes).where(eq(classes.archived, false)),
  ])
  return plans.map((p) => ({
    id: p.id,
    name: p.name,
    topics: topics.filter((t) => t.planId === p.id).map((t) => ({ id: t.id, title: t.title, chapter: t.chapter })),
    classIds: cls.filter((c) => c.planId === p.id).map((c) => c.id),
  }))
}

/** บันทึกรายการหัวข้อ: หัวข้อเดิม (มี id) แก้ชื่อ/ลำดับ · ไม่มี id = เพิ่มใหม่ · ที่หายไป = ลบ (บันทึกหลังคาบที่เคยผูกไว้ยังอยู่ แค่ไม่มีหัวข้อ) */
async function saveTopics(db: Db, planId: string, topics: LessonPlanInput['topics']) {
  const old = await db.select({ id: lessonTopics.id }).from(lessonTopics).where(eq(lessonTopics.planId, planId))
  const oldIds = new Set(old.map((x) => x.id))
  const keep = topics.filter((t) => t.id && oldIds.has(t.id)).map((t) => t.id!)
  const gone = [...oldIds].filter((id) => !keep.includes(id))
  // D1 จำกัด 100 พารามิเตอร์ต่อคำสั่ง และจำนวนคำสั่งต่อคำขอ → ทำเป็นก้อน
  for (let i = 0; i < gone.length; i += 90) {
    const part = gone.slice(i, i + 90)
    await db.update(lessonLogs).set({ topicId: null }).where(inArray(lessonLogs.topicId, part))
    await db.delete(lessonTopics).where(inArray(lessonTopics.id, part))
  }
  const rows = topics.map((t, position) => ({ id: t.id && oldIds.has(t.id) ? t.id : newId(), planId, position, title: t.title, chapter: t.chapter }))
  for (let i = 0; i < rows.length; i += 15)
    await db
      .insert(lessonTopics)
      .values(rows.slice(i, i + 15))
      .onConflictDoUpdate({ target: lessonTopics.id, set: { position: sql`excluded.position`, title: sql`excluded.title`, chapter: sql`excluded.chapter` } })
}

export async function createPlan(db: Db, input: LessonPlanInput, t: number): Promise<string> {
  const id = newId()
  await db.insert(lessonPlans).values({ id, name: input.name, createdAt: t })
  await saveTopics(db, id, input.topics)
  return id
}

export async function updatePlan(db: Db, id: string, input: LessonPlanInput): Promise<void> {
  const r = await db.update(lessonPlans).set({ name: input.name }).where(eq(lessonPlans.id, id)).returning({ id: lessonPlans.id })
  if (!r.length) throw apiError('plan_not_found', 'ไม่พบแผนการสอนนี้', 404)
  await saveTopics(db, id, input.topics)
}

export async function deletePlan(db: Db, id: string): Promise<void> {
  await db
    .update(lessonLogs)
    .set({ topicId: null })
    .where(inArray(lessonLogs.topicId, db.select({ id: lessonTopics.id }).from(lessonTopics).where(eq(lessonTopics.planId, id))))
  await db.update(classes).set({ lessonPlanId: null }).where(eq(classes.lessonPlanId, id))
  await db.delete(lessonTopics).where(eq(lessonTopics.planId, id))
  const r = await db.delete(lessonPlans).where(eq(lessonPlans.id, id)).returning({ id: lessonPlans.id })
  if (!r.length) throw apiError('plan_not_found', 'ไม่พบแผนการสอนนี้', 404)
}

/** ผูกห้องกับแผน: ห้องที่เลือกใช้แผนนี้ · ห้องที่เคยใช้แผนนี้แต่ไม่ได้เลือก = เลิกผูก */
export async function setPlanClasses(db: Db, id: string, classIds: string[]): Promise<void> {
  const [p] = await db.select({ id: lessonPlans.id }).from(lessonPlans).where(eq(lessonPlans.id, id))
  if (!p) throw apiError('plan_not_found', 'ไม่พบแผนการสอนนี้', 404)
  await db
    .update(classes)
    .set({ lessonPlanId: null })
    .where(classIds.length ? and(eq(classes.lessonPlanId, id), notInArray(classes.id, classIds)) : eq(classes.lessonPlanId, id))
  if (classIds.length) await db.update(classes).set({ lessonPlanId: id }).where(inArray(classes.id, classIds))
}

/** หัวข้อในแผนของแต่ละห้อง (ตามลำดับ · ห้องที่ไม่มีแผน = ไม่มีในผลลัพธ์) */
export async function planTopics(db: Db, classIds: string[]): Promise<Map<string, LessonTopic[]>> {
  const out = new Map<string, LessonTopic[]>()
  for (let i = 0; i < classIds.length; i += 90) {
    const rows = await db
      .select({ classId: classes.id, id: lessonTopics.id, title: lessonTopics.title, chapter: lessonTopics.chapter })
      .from(classes)
      .innerJoin(lessonTopics, eq(lessonTopics.planId, classes.lessonPlanId))
      .where(inArray(classes.id, classIds.slice(i, i + 90)))
      .orderBy(asc(lessonTopics.position))
    for (const { classId, ...t } of rows) out.set(classId, [...(out.get(classId) ?? []), t])
  }
  return out
}
/** เก็บเฉพาะหัวข้อที่อยู่ในแผนของห้อง เรียงตามแผน */
export const keepTopics = (topics: LessonTopic[] | undefined, ids: string[]) => (topics ?? []).filter((t) => ids.includes(t.id))

// ---------- บันทึกหลังคาบ ----------
async function classRow(db: Db, classId: string) {
  const [c] = await db.select({ id: classes.id, name: classes.name, planId: classes.lessonPlanId, schoolId: classes.schoolId }).from(classes).where(eq(classes.id, classId))
  if (!c) throw apiError('class_not_found', 'ไม่พบห้องนี้', 404)
  return c
}

export async function addLog(db: Db, classId: string, input: LessonLogInput, t: number): Promise<string> {
  const c = await classRow(db, classId)
  if (input.topicId) await assertTopic(db, c.planId, input.topicId)
  const id = newId()
  await db.insert(lessonLogs).values({ id, classId, date: input.date, topicId: input.topicId, finished: false, note: input.note, createdAt: t })
  return id
}

async function assertTopic(db: Db, planId: string | null, topicId: string) {
  const [tp] = await db.select({ planId: lessonTopics.planId }).from(lessonTopics).where(eq(lessonTopics.id, topicId))
  if (!tp || tp.planId !== planId) throw apiError('topic_not_found', 'หัวข้อนี้ไม่อยู่ในแผนของห้องนี้', 400)
}

/** ติ๊ก = สอนหัวข้อนี้แล้ว (ติ๊กซ้ำไม่เพิ่ม) · เอาติ๊กออก = ลบรายการติ๊ก แต่โน้ตที่ครูพิมพ์ไว้ยังอยู่ */
export async function tickTopic(db: Db, classId: string, topicId: string, done: boolean, date: string, t: number): Promise<void> {
  const c = await classRow(db, classId)
  await assertTopic(db, c.planId, topicId)
  const mine = and(eq(lessonLogs.classId, classId), eq(lessonLogs.topicId, topicId), eq(lessonLogs.finished, true))
  if (done) {
    const [had] = await db.select({ id: lessonLogs.id }).from(lessonLogs).where(mine).limit(1)
    if (!had) await db.insert(lessonLogs).values({ id: newId(), classId, date, topicId, finished: true, createdAt: t })
    return
  }
  await db.delete(lessonLogs).where(and(mine, eq(lessonLogs.note, '')))
  await db.update(lessonLogs).set({ finished: false }).where(mine)
}

export async function deleteLog(db: Db, classId: string, id: string): Promise<void> {
  const r = await db
    .delete(lessonLogs)
    .where(and(eq(lessonLogs.id, id), eq(lessonLogs.classId, classId)))
    .returning({ id: lessonLogs.id })
  if (!r.length) throw apiError('log_not_found', 'ไม่พบบันทึกนี้', 404)
}

async function logsOf(db: Db, classIds: string[]): Promise<(LessonLog & { classId: string })[]> {
  if (!classIds.length) return []
  const rows = await db
    .select({ l: lessonLogs, title: lessonTopics.title, chapter: lessonTopics.chapter })
    .from(lessonLogs)
    .leftJoin(lessonTopics, eq(lessonTopics.id, lessonLogs.topicId))
    .where(inArray(lessonLogs.classId, classIds))
    .orderBy(desc(lessonLogs.date), desc(lessonLogs.createdAt))
  return rows.map(({ l, title, chapter }) => ({ id: l.id, classId: l.classId, date: l.date, topicId: l.topicId, topicTitle: title === null ? null : topicName({ title, chapter }), finished: l.finished, note: l.note }))
}

/** สอนถึงไหนแล้ว: ทุกห้องที่ผูกแผน (หรือเฉพาะห้องที่ขอ) */
export async function progressOf(db: Db, onlyClassIds?: string[]): Promise<Map<string, ClassProgress>> {
  const cls = (await db.select({ id: classes.id, planId: classes.lessonPlanId }).from(classes).where(eq(classes.archived, false))).filter(
    (c): c is { id: string; planId: string } => !!c.planId,
  )
  const out = new Map<string, ClassProgress>()
  if (!cls.length) return out
  const planIds = [...new Set(cls.map((c) => c.planId))]
  const [plans, topics, logs] = await Promise.all([
    db.select().from(lessonPlans).where(inArray(lessonPlans.id, planIds)),
    db.select().from(lessonTopics).where(inArray(lessonTopics.planId, planIds)).orderBy(asc(lessonTopics.position)),
    logsOf(
      db,
      cls.map((c) => c.id),
    ),
  ])
  for (const c of cls) {
    const ts: LessonTopic[] = topics.filter((t) => t.planId === c.planId).map((t) => ({ id: t.id, title: t.title, chapter: t.chapter }))
    const mine = logs.filter((l) => l.classId === c.id)
    const rows = ts.map((t) => ({ ...t, doneOn: mine.find((l) => l.topicId === t.id && l.finished)?.date ?? null }))
    // หัวข้อต่อไป = หัวข้อแรกที่ยังไม่ติ๊ก (สอนข้ามลำดับได้)
    const ci = rows.findIndex((r) => !r.doneOn)
    out.set(c.id, {
      classId: c.id,
      planId: c.planId,
      planName: plans.find((p) => p.id === c.planId)?.name ?? '',
      total: rows.length,
      done: rows.filter((r) => r.doneOn).length,
      current: ci >= 0 ? ts[ci] : null,
      behindPeers: 0,
      last: mine[0] ? { id: mine[0].id, date: mine[0].date, topicId: mine[0].topicId, topicTitle: mine[0].topicTitle, finished: mine[0].finished, note: mine[0].note } : null,
      topics: rows,
    })
  }
  // เทียบกับห้องอื่นที่ใช้แผนเดียวกัน
  for (const p of out.values()) {
    const best = Math.max(...[...out.values()].filter((x) => x.planId === p.planId).map((x) => x.done))
    p.behindPeers = best - p.done
  }
  if (onlyClassIds) for (const id of [...out.keys()]) if (!onlyClassIds.includes(id)) out.delete(id)
  return out
}

/** ที่นักเรียนเห็น: เฉพาะหัวข้อกับวันที่สอนของห้องตัวเอง */
export async function studentLessons(db: Db, classId: string): Promise<StudentLessons> {
  // แยกสองคำสั่ง: หน้าแรกนักเรียนเรียกทุกครั้งที่เปิด จึงอ่านแต่ละตารางรอบเดียว (โควตาแถวของ D1)
  const [rows, ticks] = await Promise.all([
    db.all<LessonTopic>(sql`SELECT t.id, t.title, t.chapter FROM classes c JOIN lesson_topics t ON t.plan_id = c.lesson_plan_id WHERE c.id = ${classId} ORDER BY t.position`),
    db.all<{ topicId: string; date: string }>(sql`SELECT topic_id AS topicId, max(date) AS date FROM lesson_logs WHERE class_id = ${classId} AND finished = 1 AND topic_id IS NOT NULL GROUP BY topic_id`),
  ])
  const doneOn = new Map(ticks.map((x) => [x.topicId, x.date]))
  const topics = rows.map((t) => ({ ...t, doneOn: doneOn.get(t.id) ?? null }))
  return { total: topics.length, done: topics.filter((t) => t.doneOn).length, nextId: topics.find((t) => !t.doneOn)?.id ?? null, topics }
}

// ---------- ก่อนเข้าห้อง ----------
const fullName = (r: { firstName: string; lastName: string }) => `${r.firstName} ${r.lastName}`.trim()

export async function classBrief(db: Db, classId: string, t: number): Promise<ClassBrief> {
  const c = await classRow(db, classId)
  const [[school], [{ n }], progress, logs] = await Promise.all([
    db.select({ name: schools.name }).from(schools).where(eq(schools.id, c.schoolId)),
    db.all<{ n: number }>(sql`SELECT count(*) AS n FROM students WHERE class_id = ${classId} AND active = 1`),
    progressOf(db, [classId]),
    logsOf(db, [classId]),
  ])

  // งานเลยกำหนด (30 วันล่าสุด) ที่ยังมีคนไม่ส่ง
  const overdueRows = await db.all<{ assignmentId: string; title: string; dueAt: number; studentId: string; firstName: string; lastName: string }>(sql`
    SELECT a.id AS assignmentId, a.title, a.due_at AS dueAt, s.id AS studentId, s.first_name AS firstName, s.last_name AS lastName
    FROM assignments a JOIN students s ON s.class_id = a.class_id AND s.active = 1
    WHERE a.class_id = ${classId} AND a.published = 1 AND a.due_at IS NOT NULL AND a.due_at < ${t} AND a.due_at >= ${t - 30 * 86400_000}
      AND NOT EXISTS (SELECT 1 FROM submissions x WHERE x.assignment_id = a.id AND x.student_id = s.id AND x.status != 'returned')
      AND NOT EXISTS (SELECT 1 FROM assignment_closed z WHERE z.assignment_id = a.id AND z.student_id = s.id)
    ORDER BY a.due_at DESC, s.sort_order`)
  const overdue: ClassBrief['overdue'] = []
  for (const r of overdueRows) {
    let o = overdue.find((x) => x.assignmentId === r.assignmentId)
    if (!o) overdue.push((o = { assignmentId: r.assignmentId, title: r.title, dueAt: r.dueAt, missing: 0, names: [] }))
    o.missing++
    if (o.names.length < 8) o.names.push(fullName(r))
  }

  // ขาดเรียน 2 ครั้งล่าสุดที่เช็กชื่อติดกัน
  const days = await db.all<{ id: string }>(sql`SELECT id FROM attendance_days WHERE class_id = ${classId} ORDER BY date DESC LIMIT 2`)
  let absentStreak: ClassBrief['absentStreak'] = []
  if (days.length === 2)
    absentStreak = (
      await db.all<{ id: string; firstName: string; lastName: string }>(sql`
        SELECT s.id, s.first_name AS firstName, s.last_name AS lastName FROM students s
        WHERE s.class_id = ${classId} AND s.active = 1
          AND (SELECT count(*) FROM attendance_records r WHERE r.student_id = s.id AND r.status = 'absent' AND r.day_id IN (${days[0].id}, ${days[1].id})) = 2
        ORDER BY s.sort_order`)
    ).map((s) => ({ id: s.id, name: fullName(s) }))

  const makeupExams = (
    await db.all<{ id: string; firstName: string; lastName: string; item: string; status: ClassBrief['makeupExams'][number]['status'] }>(sql`
      SELECT m.id, s.first_name AS firstName, s.last_name AS lastName, i.title AS item, m.status FROM makeup_exams m
      JOIN students s ON s.id = m.student_id JOIN score_items i ON i.id = m.score_item_id
      WHERE s.class_id = ${classId} AND m.status IN ('pending', 'approved', 'in_progress', 'submitted') ORDER BY m.created_at`)
  ).map((m) => ({ id: m.id, name: fullName(m), title: m.item, status: m.status }))

  const owed = await owedMakeups(db)
  const owedPeriods = owed.schools.flatMap((s) => s.classes).find((k) => k.id === classId)?.owed ?? 0

  const dueSoon = await db.all<{ id: string; title: string; dueAt: number }>(sql`
    SELECT id, title, due_at AS dueAt FROM assignments WHERE class_id = ${classId} AND published = 1 AND due_at >= ${t} AND due_at < ${t + 7 * 86400_000} ORDER BY due_at`)

  return {
    classId,
    className: c.name,
    schoolName: school?.name ?? '',
    studentCount: n,
    progress: progress.get(classId) ?? null,
    logs: logs.slice(0, 10).map(({ classId: _c, ...l }) => l),
    overdue,
    absentStreak,
    makeupExams,
    owedPeriods,
    dueSoon,
  }
}
