import { and, count, desc, eq, gte } from 'drizzle-orm'
import type { PollInput, StudentPoll, TeacherPoll } from '../../shared/poll'
import { newId, type Db } from '../db/client'
import { classes, livePolls, pollAnswers, students } from '../db/schema'
import { apiError } from '../http'

/** โพลที่ปิดแล้วยังให้นักเรียนเห็นเฉลยอีก 15 นาที */
const SHOW_CLOSED_MS = 15 * 60_000

async function countsOf(db: Db, pollId: string, n: number) {
  const rows = await db.select({ choice: pollAnswers.choice, n: count() }).from(pollAnswers).where(eq(pollAnswers.pollId, pollId)).groupBy(pollAnswers.choice)
  const counts = Array.from({ length: n }, (_, i) => rows.find((r) => r.choice === i)?.n ?? 0)
  return { counts, answered: counts.reduce((a, b) => a + b, 0) }
}

/** เปิดโพลใหม่ (ปิดโพลที่เปิดค้างของห้องนี้ก่อน) */
export async function openPoll(db: Db, classId: string, p: PollInput, t: number): Promise<{ id: string }> {
  const [cls] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, classId))
  if (!cls) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  const id = newId()
  await db.batch([
    db.update(livePolls).set({ open: false, closedAt: t }).where(and(eq(livePolls.classId, classId), eq(livePolls.open, true))),
    db.insert(livePolls).values({ id, classId, question: p.question, choices: p.choices, correct: p.correct, open: true, createdAt: t }),
  ])
  return { id }
}

export async function closePoll(db: Db, pollId: string, t: number): Promise<void> {
  const r = await db.update(livePolls).set({ open: false, closedAt: t }).where(eq(livePolls.id, pollId)).returning({ id: livePolls.id })
  if (!r.length) throw apiError('poll_not_found', 'ไม่พบโพลนี้', 404)
}

/** โพลล่าสุดของห้อง (เปิดอยู่หรือเพิ่งปิด) สำหรับฉายขึ้นจอ */
export async function currentPoll(db: Db, classId: string): Promise<TeacherPoll> {
  const [p] = await db.select().from(livePolls).where(eq(livePolls.classId, classId)).orderBy(desc(livePolls.createdAt)).limit(1)
  if (!p) return null
  const [{ n }] = await db.select({ n: count() }).from(students).where(and(eq(students.classId, classId), eq(students.active, true)))
  const { counts, answered } = await countsOf(db, p.id, p.choices.length)
  return { id: p.id, question: p.question, choices: p.choices, correct: p.correct, open: p.open, counts, answered, students: n, createdAt: p.createdAt }
}

export async function studentPoll(db: Db, classId: string, studentId: string, t: number): Promise<StudentPoll> {
  const [p] = await db
    .select()
    .from(livePolls)
    .where(and(eq(livePolls.classId, classId), gte(livePolls.createdAt, t - 6 * 3600_000)))
    .orderBy(desc(livePolls.createdAt))
    .limit(1)
  if (!p || (!p.open && (p.closedAt ?? 0) < t - SHOW_CLOSED_MS)) return null
  const [a] = await db.select({ choice: pollAnswers.choice }).from(pollAnswers).where(and(eq(pollAnswers.pollId, p.id), eq(pollAnswers.studentId, studentId)))
  const closed = !p.open
  return {
    id: p.id,
    question: p.question,
    choices: p.choices,
    open: p.open,
    mine: a?.choice ?? null,
    correct: closed ? p.correct : null,
    counts: closed ? (await countsOf(db, p.id, p.choices.length)).counts : null,
  }
}

/** ตอบ/เปลี่ยนคำตอบได้จนกว่าครูปิดโพล */
export async function answerPoll(db: Db, pollId: string, me: { studentId: string; classId: string }, choice: number, t: number): Promise<void> {
  const [p] = await db.select().from(livePolls).where(eq(livePolls.id, pollId))
  if (!p || p.classId !== me.classId) throw apiError('poll_not_found', 'ไม่พบโพลนี้', 404)
  if (!p.open) throw apiError('poll_closed', 'ครูปิดโพลแล้ว', 409)
  if (choice >= p.choices.length) throw apiError('invalid_choice', 'ไม่มีตัวเลือกนี้', 400)
  await db
    .insert(pollAnswers)
    .values({ id: newId(), pollId, studentId: me.studentId, choice, answeredAt: t })
    .onConflictDoUpdate({ target: [pollAnswers.pollId, pollAnswers.studentId], set: { choice, answeredAt: t } })
}
