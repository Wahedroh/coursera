import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { shownPet } from '../../shared/avatar'
import { EXP_PER_LEVEL, levelOf } from '../../shared/points'
import type { StudentProfile } from '../../shared/studentProfile'
import type { Db } from '../db/client'
import { classes, eggs, sessions, students, terms } from '../db/schema'
import { apiError } from '../http'
import { loadClassTerm, studentMetrics } from '../analysis/data'
import { getAvatar, giftCount } from '../points/service'
import { termWindow } from '../terms/service'
import { petState } from '../pets/service'

const nameOf = (s: { title: string | null; firstName: string; lastName: string }) => `${s.title ?? ''}${s.firstName} ${s.lastName}`.trim()

/** รายละเอียดนักเรียนรายคน (ครูดูอย่างเดียว · ไม่สร้างไข่ให้ — ไข่ออกเมื่อนักเรียนเปิดแอป) */
export async function studentProfile(db: Db, studentId: string, t: number): Promise<StudentProfile> {
  const [st] = await db
    .select({ id: students.id, zipgradeId: students.zipgradeId, title: students.title, firstName: students.firstName, lastName: students.lastName, classId: students.classId, active: students.active, className: classes.name })
    .from(students)
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(eq(students.id, studentId))
  if (!st) throw apiError('student_not_found', 'ไม่พบนักเรียน', 404)
  const w = await termWindow(db)
  const d = await loadClassTerm(db, st.classId, w, t)
  const m = studentMetrics(d, studentId, t)
  const av = await getAvatar(db, studentId)
  const myEggs = await db
    .select({ level: eggs.level, termId: eggs.termId, termName: terms.name, characterId: eggs.characterId, openedAt: eggs.openedAt, bonusItem: eggs.bonusItem })
    .from(eggs)
    .leftJoin(terms, eq(terms.id, eggs.termId))
    .where(eq(eggs.studentId, studentId))
    .orderBy(eggs.createdAt, eggs.level)
  const [seen] = await db.select({ at: sessions.lastSeenAt }).from(sessions).where(and(eq(sessions.studentId, studentId), isNotNull(sessions.studentId))).orderBy(desc(sessions.lastSeenAt)).limit(1)
  // EXP ทุกแหล่งของเทอมนี้ (ไม่ใช่แค่นักเรียนที่ยังอยู่ในห้อง)
  const bySource = d.events.filter((e) => e.studentId === studentId)
  const exp = bySource.reduce((n, e) => n + e.exp, 0)
  const level = levelOf(exp)
  // ความผูกพันอ่านจาก EXP (ช่วงคู่หูครั้งแรกถูกเปิดย้อนต้นเทอม เหมือนตอนนักเรียนเปิดแอปเอง)
  const ps = await petState(db, studentId, t)
  const thisTerm = myEggs.filter((e) => e.termId === w.term.id).length
  return {
    student: { id: st.id, zipgradeId: st.zipgradeId, name: nameOf(st), classId: st.classId, className: st.className, active: st.active, nickname: av.nickname, lastSeenAt: seen?.at ?? null },
    term: { id: w.term.id, name: w.term.name, season: w.term.season },
    avatar: av.config,
    pet: shownPet(av.config, av.pets),
    pets: av.pets,
    petStage: ps.companion?.stage ?? 1,
    petBond: ps.companion?.bond ?? 0,
    bossWins: ps.bossWins,
    items: av.items,
    exp,
    level,
    nextLevelAt: (level + 1) * EXP_PER_LEVEL,
    eggs: myEggs.map(({ termId: _t, termName, ...e }) => ({ ...e, termName: termName ?? '' })),
    eggsOwed: Math.max(0, level - thisTerm),
    gifts: await giftCount(db, studentId),
    expBySource: bySource.map((e) => ({ source: e.source, n: e.n, exp: e.exp })).sort((a, b) => b.exp - a.exp),
    grade: m.grade,
    attendance: m.attendance,
    assignments: { due: m.assignments.due, done: m.assignments.done, late: m.assignments.late, avgPct: m.assignments.avgPct, missing: m.assignments.missing.map((a) => ({ id: a.id, title: a.title, dueAt: a.dueAt })) },
    exams: { avgPct: m.exams.avgPct, absent: m.exams.absent, list: m.exams.list.map(({ published: _p, ...e }) => e) },
    videos: m.videos,
    quests: m.quests,
    cards: m.cards,
    note: m.note,
  }
}
