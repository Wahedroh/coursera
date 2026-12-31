import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm'
import {
  buildLayout,
  EXAM_GRACE_MS,
  examDurationMs,
  PAPER_LETTERS,
  paperQuestions,
  PRACTICE_EXP,
  questionKey,
  readiness,
  READY_LEVELS,
  resolveLayout,
  type LayoutItem,
  type PaperInput,
  type PracticePaper,
  type PracticeAnswer,
  type PracticeAttempt,
  type PracticeMode,
  type PracticeQuestion,
  type PracticeSet,
  type Score,
  type TeacherPracticeDetail,
  type SetKind,
  type TeacherPracticeSet,
  type TeacherPracticeStudent,
} from '../../shared/practice'
import { answerKeyOf, checkFill, FILL_ERROR } from '../../shared/mathAnswer'
import { newId, type Db } from '../db/client'
import { cardQuizzes, classes, pointEvents, practiceAttempts, practiceOpens, students } from '../db/schema'
import { apiError } from '../http'
import { secureRandom } from '../points/service'

type Me = { studentId: string; classId: string }
type Attempt = typeof practiceAttempts.$inferSelect

const setNotFound = () => apiError('practice_not_found', 'ไม่พบชุดข้อสอบนี้ หรือครูปิดแล้ว', 404)
const attemptNotFound = () => apiError('attempt_not_found', 'ไม่พบรอบที่ทำนี้', 404)
const quizChanged = () => apiError('quiz_changed', 'ครูเพิ่งแก้ชุดข้อสอบนี้ กรุณาเริ่มทำใหม่', 409)

async function getQuiz(db: Db, id: string): Promise<{ id: string; title: string; questions: PracticeQuestion[]; paper: PracticePaper | null }> {
  const [q] = await db.select({ id: cardQuizzes.id, title: cardQuizzes.title, questions: cardQuizzes.questions, paper: cardQuizzes.paper }).from(cardQuizzes).where(eq(cardQuizzes.id, id))
  if (!q) throw setNotFound()
  return q
}

/** ครั้งแรก + ครั้งที่ดีที่สุด (เทียบเป็นสัดส่วน เผื่อครูเพิ่ม/ลดข้อ) · rows เรียงตามเวลาส่ง */
function firstAndBest(rows: Score[]): { first: Score | null; best: Score | null } {
  const pick = (s: Score) => ({ correct: s.correct, total: s.total })
  if (!rows.length) return { first: null, best: null }
  return { first: pick(rows[0]), best: pick(rows.reduce((a, b) => (b.correct * a.total > a.correct * b.total ? b : a))) }
}

// ---------- นักเรียน ----------
async function assertOpen(db: Db, quizId: string, classId: string, t: number) {
  const [o] = await db
    .select({ id: practiceOpens.id })
    .from(practiceOpens)
    .where(and(eq(practiceOpens.quizId, quizId), eq(practiceOpens.classId, classId), lte(practiceOpens.opensAt, t)))
  if (!o) throw setNotFound()
}

/** ชุดที่ครูเปิดให้ห้องของฉัน พร้อมผลของฉัน */
export async function studentSets(db: Db, me: Me, t: number): Promise<PracticeSet[]> {
  const sets = await db
    .select({ id: cardQuizzes.id, title: cardQuizzes.title, questions: cardQuizzes.questions, paper: cardQuizzes.paper })
    .from(practiceOpens)
    .innerJoin(cardQuizzes, eq(practiceOpens.quizId, cardQuizzes.id))
    .where(and(eq(practiceOpens.classId, me.classId), lte(practiceOpens.opensAt, t)))
    .orderBy(desc(practiceOpens.opensAt), asc(cardQuizzes.title))
  if (!sets.length) return []
  const mine = await db
    .select({ id: practiceAttempts.id, quizId: practiceAttempts.quizId, mode: practiceAttempts.mode, correct: practiceAttempts.correct, total: practiceAttempts.total, answers: practiceAttempts.answers, finishedAt: practiceAttempts.finishedAt })
    .from(practiceAttempts)
    .where(and(eq(practiceAttempts.studentId, me.studentId), ne(practiceAttempts.mode, 'redo')))
    .orderBy(asc(practiceAttempts.finishedAt))
  return sets.map((s) => {
    const rows = mine.filter((a) => a.quizId === s.id)
    const done = rows.filter((a) => a.finishedAt !== null)
    const open = rows.find((a) => a.finishedAt === null)
    return {
      id: s.id,
      title: s.title,
      count: s.questions.length,
      examMinutes: s.paper ? (s.paper.minutes ?? 0) : Math.ceil(examDurationMs(s.questions) / 60_000),
      paper: s.paper ? { pages: s.paper.pageKeys.length } : null,
      tries: done.length,
      ...firstAndBest(done),
      unfinished: open ? { id: open.id, mode: open.mode as 'step' | 'exam', answered: open.answers.filter((x) => x !== null).length } : null,
    }
  })
}

async function insertAttempt(db: Db, quizId: string, studentId: string, mode: PracticeMode, layout: LayoutItem[], endsAt: number | null, t: number): Promise<{ id: string }> {
  const id = newId()
  await db.insert(practiceAttempts).values({ id, quizId, studentId, mode, layout, answers: layout.map(() => null), total: layout.length, startedAt: t, endsAt })
  return { id }
}

/** เริ่มทำ · มีรอบแบบเดียวกันค้างอยู่ = ทำต่อ · แบบอื่นที่ค้างอยู่ถูกทิ้ง */
export async function startPractice(db: Db, quizId: string, me: Me, want: 'step' | 'exam', t: number): Promise<{ id: string }> {
  await assertOpen(db, quizId, me.classId, t)
  const quiz = await getQuiz(db, quizId)
  // ข้อสอบไฟล์มีแบบเดียว: ทำทั้งชุดแล้วส่ง (เลขข้อตรงกับกระดาษ จึงไม่สลับ)
  const mode = quiz.paper ? 'exam' : want
  const ms = quiz.paper ? (quiz.paper.minutes ?? 0) * 60_000 : examDurationMs(quiz.questions)
  const mine = and(eq(practiceAttempts.quizId, quizId), eq(practiceAttempts.studentId, me.studentId), ne(practiceAttempts.mode, 'redo'), isNull(practiceAttempts.finishedAt))
  for (const a of await db.select().from(practiceAttempts).where(mine)) {
    const intact = resolveLayout(a.layout, quiz.questions).every(Boolean)
    if (intact && a.endsAt !== null && a.endsAt <= t && a.answers.some((x) => x !== null)) await finishPractice(db, a.id, me.studentId, t)
    else if (intact && a.mode === mode && (a.endsAt === null || a.endsAt > t)) return { id: a.id }
  }
  await db.delete(practiceAttempts).where(mine)
  return insertAttempt(db, quizId, me.studentId, mode, buildLayout(quiz.questions, mode === 'exam' && !quiz.paper, secureRandom), mode === 'exam' && ms ? t + ms : null, t)
}

/** ทำเฉพาะข้อที่ผิด (หรือไม่ได้ตอบ) ของรอบที่ส่งแล้ว · เก็บแค่รอบล่าสุด ไม่นับเป็นครั้งแรก/ดีที่สุด */
export async function redoPractice(db: Db, attemptId: string, me: Me, t: number): Promise<{ id: string }> {
  const a = await getAttempt(db, attemptId, me.studentId)
  if (a.finishedAt === null) throw apiError('not_finished', 'ทำรอบนี้ให้จบก่อนนะ', 409)
  await assertOpen(db, a.quizId, me.classId, t)
  const quiz = await getQuiz(db, a.quizId)
  if (quiz.paper) throw apiError('not_supported', 'ข้อสอบชุดนี้ทำใหม่ได้ทั้งชุด', 409)
  const now = resolveLayout(a.layout, quiz.questions)
  const wrong = now.flatMap((x, p) => (x && a.marks?.[p] !== true ? [x.i] : [])).sort((x, y) => x - y)
  if (!wrong.length) throw apiError('nothing_wrong', 'ไม่มีข้อที่ผิดแล้ว 🎉', 409)
  await db.delete(practiceAttempts).where(and(eq(practiceAttempts.quizId, a.quizId), eq(practiceAttempts.studentId, me.studentId), eq(practiceAttempts.mode, 'redo')))
  return insertAttempt(db, a.quizId, me.studentId, 'redo', buildLayout(quiz.questions, false, secureRandom, wrong), null, t)
}

async function getAttempt(db: Db, id: string, studentId: string): Promise<Attempt> {
  const [a] = await db.select().from(practiceAttempts).where(and(eq(practiceAttempts.id, id), eq(practiceAttempts.studentId, studentId)))
  if (!a) throw attemptNotFound()
  return a
}

function isRight(l: LayoutItem, q: PracticeQuestion, answer: PracticeAnswer): boolean {
  if (typeof answer === 'number') return !q.fill && l.c[answer] === q.answer
  const r = q.fill && checkFill(q.fill, answer)
  return !!r && r.ok && r.correct
}

export async function studentAttempt(db: Db, id: string, studentId: string, t: number, exp = 0): Promise<PracticeAttempt> {
  const a = await getAttempt(db, id, studentId)
  const quiz = await getQuiz(db, a.quizId)
  const now = resolveLayout(a.layout, quiz.questions)
  const finished = a.finishedAt !== null
  if (!finished && now.some((x) => !x)) throw quizChanged()
  const complete = a.answers.every((x) => x !== null)
  let history: PracticeAttempt['history'] = null
  if (finished && a.mode !== 'redo') {
    const done = await db
      .select({ id: practiceAttempts.id, correct: practiceAttempts.correct, total: practiceAttempts.total })
      .from(practiceAttempts)
      .where(and(eq(practiceAttempts.quizId, a.quizId), eq(practiceAttempts.studentId, studentId), finishedFull))
      .orderBy(asc(practiceAttempts.finishedAt))
    history = { tryNo: done.findIndex((d) => d.id === id) + 1, first: { correct: done[0].correct, total: done[0].total } }
  }
  return {
    id: a.id,
    quizId: a.quizId,
    title: quiz.title,
    mode: a.mode,
    paper: quiz.paper,
    history,
    questions: now.map((x, p) => (x ? { q: x.q.q, ...(x.q.image ? { image: x.q.image } : {}), choices: a.layout[p].c.map((c) => x.q.choices[c]), ...(x.q.fill ? { fill: { unit: x.q.fill.unit, plain: x.q.fill.plain } } : {}) } : null)),
    answers: a.answers,
    // แบบเหมือนสอบจริง: ไม่บอกถูก/ผิดจนกว่าจะส่ง
    marks: finished ? (a.marks ?? []) : a.answers.map((ans, p) => (a.mode === 'exam' || ans === null ? null : isRight(a.layout[p], now[p]!.q, ans))),
    // เฉลยเห็นได้เมื่อส่งแล้วและตอบครบทุกข้อ
    solutions: finished && (complete || quiz.paper) ? now.map((x, p) => (x ? (x.q.fill?.answer ?? a.layout[p].c.indexOf(x.q.answer)) : null)) : null,
    finished,
    complete,
    correct: a.correct,
    remainingMs: finished || a.endsAt === null ? null : Math.max(0, a.endsAt - t),
    exp,
  }
}

/** ตอบ 1 ข้อ (ตัวเลข = ตัวเลือก · ข้อความ = เติมคำตอบ) · ฝึกทีละข้อ: ตอบได้ครั้งเดียว บอกถูก/ผิดทันที (ไม่บอกเฉลย) · สอบจริง: เปลี่ยนได้จนกว่าจะส่ง */
export async function answerPractice(db: Db, id: string, studentId: string, index: number, choice: PracticeAnswer, t: number): Promise<{ correct: boolean | null; choice: PracticeAnswer | null }> {
  const a = await getAttempt(db, id, studentId)
  if (a.finishedAt !== null) throw apiError('already_finished', 'ส่งรอบนี้ไปแล้ว', 409)
  if (a.endsAt !== null && t > a.endsAt + EXAM_GRACE_MS) throw apiError('time_up', 'หมดเวลาแล้ว', 409)
  const l = a.layout[index]
  if (!l) throw apiError('invalid_choice', 'ไม่มีตัวเลือกนี้', 400)
  const quiz = await getQuiz(db, a.quizId)
  const x = resolveLayout([l], quiz.questions)[0]
  if (!x) throw quizChanged()
  if (typeof choice === 'number' ? !!x.q.fill || choice >= l.c.length : !x.q.fill) throw apiError('invalid_choice', 'ไม่มีตัวเลือกนี้', 400)
  // ฝึกทีละข้อ: อ่านคำตอบไม่ออก → ให้แก้ก่อน ไม่นับว่าผิด · สอบจริง: เก็บตามที่พิมพ์ (ว่าง = ยังไม่ตอบ)
  if (typeof choice === 'string' && a.mode !== 'exam') {
    const r = checkFill(x.q.fill!, choice)
    if (!r.ok) throw apiError(r.reason, FILL_ERROR[r.reason], 400)
  }
  const value = choice === '' ? null : choice
  const path = `$[${index}]`
  // แก้เฉพาะช่องของข้อนี้ในคำสั่งเดียว — กดตอบเร็ว ๆ หลายข้อไม่ทับกัน
  const [row] = await db
    .update(practiceAttempts)
    .set({ answers: sql`json_set(${practiceAttempts.answers}, ${path}, ${typeof value === 'number' ? sql`CAST(${value} AS INTEGER)` : value})` })
    .where(and(eq(practiceAttempts.id, id), isNull(practiceAttempts.finishedAt), a.mode === 'exam' ? undefined : sql`json_extract(${practiceAttempts.answers}, ${path}) IS NULL`))
    .returning({ answers: practiceAttempts.answers })
  if (a.mode === 'exam') {
    if (!row) throw apiError('already_finished', 'ส่งรอบนี้ไปแล้ว', 409)
    return { correct: null, choice: value }
  }
  // ตอบซ้ำ (กดสองที/เปิดสองเครื่อง) → ยึดคำตอบแรก
  const saved = row ? choice : ((await getAttempt(db, id, studentId)).answers[index] ?? choice)
  return { correct: isRight(l, x.q, saved), choice: saved }
}

/** ส่ง · ฝึกทีละข้อต้องตอบครบ · สอบจริงส่งทั้งที่ว่างได้ (แต่ยังไม่เห็นเฉลยและไม่ได้ EXP) · กดซ้ำไม่ได้ EXP เพิ่ม */
export async function finishPractice(db: Db, id: string, studentId: string, t: number): Promise<PracticeAttempt> {
  const a = await getAttempt(db, id, studentId)
  if (a.finishedAt !== null) return studentAttempt(db, id, studentId, t)
  const complete = a.answers.every((x) => x !== null)
  if (a.mode !== 'exam' && !complete) throw apiError('not_complete', 'ยังตอบไม่ครบทุกข้อ', 409)
  const quiz = await getQuiz(db, a.quizId)
  // ข้อสอบไฟล์: ส่งแล้วเห็นเฉลยทันที จึงต้องตอบครบก่อน (ยกเว้นหมดเวลา)
  if (quiz.paper && !complete && !(a.endsAt !== null && t >= a.endsAt - 2000)) throw apiError('not_complete', 'ยังตอบไม่ครบทุกข้อ', 409)
  const now = resolveLayout(a.layout, quiz.questions)
  if (now.some((x) => !x)) throw quizChanged()
  const marks = a.answers.map((ans, p) => (ans === null ? null : isRight(a.layout[p], now[p]!.q, ans)))
  await db
    .update(practiceAttempts)
    .set({ marks, correct: marks.filter((m) => m === true).length, finishedAt: t })
    .where(and(eq(practiceAttempts.id, id), isNull(practiceAttempts.finishedAt)))
  let exp = 0
  if (complete && a.mode !== 'redo') {
    const given = await db
      .insert(pointEvents)
      .values({ id: newId(), studentId, delta: PRACTICE_EXP, reason: `ลองทำครบชุด: ${quiz.title}`, source: 'practice', refId: `practice:${a.quizId}:${studentId}`, createdAt: t })
      .onConflictDoNothing()
      .returning({ id: pointEvents.id })
    if (given.length) exp = PRACTICE_EXP
  }
  return studentAttempt(db, id, studentId, t, exp)
}

// ---------- ครู ----------
const finishedFull = and(isNotNull(practiceAttempts.finishedAt), ne(practiceAttempts.mode, 'redo'))
const activeClasses = and(eq(students.active, true), eq(classes.archived, false))

/** ติดป้ายข้อสอบจำลอง/ข้อสอบจริง (ไม่แตะ updatedAt ลำดับในรายการจึงไม่เปลี่ยน) */
export async function setKind(db: Db, id: string, kind: SetKind | null): Promise<void> {
  const res = await db.update(cardQuizzes).set({ kind }).where(eq(cardQuizzes.id, id)).returning({ id: cardQuizzes.id })
  if (!res.length) throw setNotFound()
}

export async function practiceSets(db: Db): Promise<TeacherPracticeSet[]> {
  const quizzes = await db.select({ id: cardQuizzes.id, title: cardQuizzes.title, questions: cardQuizzes.questions, paper: cardQuizzes.paper, kind: cardQuizzes.kind }).from(cardQuizzes).orderBy(desc(cardQuizzes.updatedAt))
  const opens = await db
    .select({ quizId: practiceOpens.quizId, n: count() })
    .from(practiceOpens)
    .innerJoin(classes, eq(classes.id, practiceOpens.classId))
    .where(eq(classes.archived, false))
    .groupBy(practiceOpens.quizId)
  const tried = await db
    .select({ quizId: practiceAttempts.quizId, n: sql<number>`count(DISTINCT ${practiceAttempts.studentId})` })
    .from(practiceAttempts)
    .innerJoin(students, eq(students.id, practiceAttempts.studentId))
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(and(finishedFull, activeClasses))
    .groupBy(practiceAttempts.quizId)
  return quizzes.map((q) => ({
    id: q.id,
    title: q.title,
    count: q.questions.length,
    openClasses: opens.find((o) => o.quizId === q.id)?.n ?? 0,
    tried: tried.find((o) => o.quizId === q.id)?.n ?? 0,
    paper: !!q.paper,
    kind: q.kind,
  }))
}

export async function practiceDetail(db: Db, quizId: string, classId: string | null): Promise<TeacherPracticeDetail> {
  const quiz = await getQuiz(db, quizId)
  const cls = await db
    .select({ id: classes.id, name: classes.name, grade: classes.grade, students: count(students.id) })
    .from(classes)
    .leftJoin(students, and(eq(students.classId, classes.id), eq(students.active, true)))
    .where(eq(classes.archived, false))
    .groupBy(classes.id)
    .orderBy(asc(classes.name))
  const opens = await db.select({ classId: practiceOpens.classId, opensAt: practiceOpens.opensAt }).from(practiceOpens).where(eq(practiceOpens.quizId, quizId))
  // ครั้งแรกของแต่ละคน (SQLite: คอลัมน์อื่นมาจากแถวที่ finished_at น้อยสุด)
  const firsts = await db
    .select({ classId: students.classId, layout: practiceAttempts.layout, marks: practiceAttempts.marks, answers: practiceAttempts.answers, correct: practiceAttempts.correct, total: practiceAttempts.total, at: sql<number>`min(${practiceAttempts.finishedAt})` })
    .from(practiceAttempts)
    .innerJoin(students, eq(students.id, practiceAttempts.studentId))
    .innerJoin(classes, eq(classes.id, students.classId))
    .where(and(eq(practiceAttempts.quizId, quizId), finishedFull, activeClasses))
    .groupBy(practiceAttempts.studentId)
  const sample = classId ? firsts.filter((f) => f.classId === classId) : firsts
  const keys = quiz.questions.map(questionKey)
  const items: TeacherPracticeDetail['items'] = quiz.questions.map((q, index) => ({ index, q: quiz.paper ? '' : q.q, ...(q.image ? { image: q.image } : {}), answered: 0, wrong: 0 }))
  /** ข้อเติมคำตอบ: คำตอบผิดที่ค่าเท่ากันนับรวมกัน */
  const wrongs = quiz.questions.map(() => new Map<string, { text: string; n: number }>())
  for (const f of sample)
    f.layout.forEach((l, p) => {
      const i = keys[l.i] === l.k ? l.i : keys.indexOf(l.k)
      const m = f.marks?.[p]
      if (i < 0 || m === null || m === undefined) return
      items[i].answered++
      if (m) return
      items[i].wrong++
      const ans = f.answers[p]
      const text = quiz.paper && typeof ans === 'number' ? PAPER_LETTERS[quiz.paper.letters][ans] : ans
      if (typeof text !== 'string') return
      const k = answerKeyOf(text, quiz.questions[i].fill?.unit)
      const w = wrongs[i].get(k) ?? { text, n: 0 }
      wrongs[i].set(k, { ...w, n: w.n + 1 })
    })
  quiz.questions.forEach((q, i) => {
    const key = q.fill ?? (quiz.paper ? { answer: PAPER_LETTERS[quiz.paper.letters][q.answer], unit: undefined } : null)
    if (key) items[i].fill = { answer: key.answer, unit: key.unit, common: [...wrongs[i].values()].sort((a, b) => b.n - a.n).slice(0, 3) }
  })
  const ready = sample.map((f) => readiness(f))
  return {
    id: quiz.id,
    title: quiz.title,
    count: quiz.questions.length,
    paper: !!quiz.paper,
    ready: ready.length ? { avg: Math.round(ready.reduce((n, r) => n + r.pct, 0) / ready.length), levels: READY_LEVELS.map((_, l) => ready.filter((r) => r.level === l).length) } : null,
    classes: cls.map((c) => ({ id: c.id, name: c.name, students: c.students, tried: firsts.filter((f) => f.classId === c.id).length, opensAt: opens.find((o) => o.classId === c.id)?.opensAt ?? null })),
    items,
    sample: sample.length,
  }
}

/** ผลรายคนของห้อง (ครูเห็นคนเดียว) */
export async function classResults(db: Db, quizId: string, classId: string): Promise<TeacherPracticeStudent[]> {
  const roster = await db
    .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
    .from(students)
    .where(and(eq(students.classId, classId), eq(students.active, true)))
    .orderBy(students.sortOrder, students.zipgradeId)
  const rows = await db
    .select({ studentId: practiceAttempts.studentId, correct: practiceAttempts.correct, total: practiceAttempts.total, at: practiceAttempts.finishedAt })
    .from(practiceAttempts)
    .where(and(eq(practiceAttempts.quizId, quizId), finishedFull, inArray(practiceAttempts.studentId, db.select({ id: students.id }).from(students).where(eq(students.classId, classId)))))
    .orderBy(asc(practiceAttempts.finishedAt))
  return roster.map((s) => {
    const mine = rows.filter((r) => r.studentId === s.id)
    return { id: s.id, name: `${s.firstName} ${s.lastName}`.trim(), tries: mine.length, ...firstAndBest(mine), lastAt: mine.at(-1)?.at ?? null }
  })
}

// ---------- ข้อสอบเป็นไฟล์ ----------
const paperRow = (p: PaperInput) => ({ title: p.title, questions: paperQuestions(p.answers, p.choiceCount, p.fills), paper: { pageKeys: p.pageKeys, letters: p.letters, choiceCount: p.choiceCount, ...(p.minutes ? { minutes: p.minutes } : {}) } })

export async function createPaper(db: Db, input: PaperInput, t: number): Promise<string> {
  const id = newId()
  await db.insert(cardQuizzes).values({ id, ...paperRow(input), kind: 'mock', createdAt: t, updatedAt: t })
  return id
}

export async function getPaper(db: Db, id: string): Promise<PaperInput & { id: string }> {
  const q = await getQuiz(db, id)
  if (!q.paper) throw setNotFound()
  return { id, title: q.title, ...q.paper, answers: q.questions.flatMap((x) => (x.fill ? [] : [x.answer])), fills: q.questions.flatMap((x) => (x.fill ? [x.fill] : [])) }
}

/** แก้ข้อสอบไฟล์ (เช่น เฉลยพิมพ์ผิด) → ตรวจรอบที่ส่งแล้วให้ใหม่ · รอบที่ทำค้างอยู่ทำต่อได้ */
export async function updatePaper(db: Db, id: string, input: PaperInput, t: number): Promise<{ regraded: number }> {
  await getPaper(db, id)
  const row = paperRow(input)
  const layout = buildLayout(row.questions, false, secureRandom)
  const rows = await db.select().from(practiceAttempts).where(eq(practiceAttempts.quizId, id))
  await db.update(cardQuizzes).set({ ...row, updatedAt: t }).where(eq(cardQuizzes.id, id))
  let regraded = 0
  const updates = rows.map((a) => {
    // ปรนัยยึดเลขข้อ อัตนัยยึดลำดับในตอนอัตนัย — เพิ่ม/ลดข้อปรนัยแล้วคำตอบอัตนัยไม่เลื่อน
    const old = (fill: boolean) => a.answers.filter((_, i) => (a.layout[i].c.length === 0) === fill)
    const [picks, texts] = [old(false), old(true)]
    const answers = layout.map((l, i) => {
      const ans = (l.c.length ? picks[i] : texts[i - input.answers.length]) ?? null
      return typeof ans === 'number' && ans >= l.c.length ? null : ans
    })
    const marks = answers.map((ans, i) => (ans === null ? null : isRight(layout[i], row.questions[i], ans)))
    const correct = marks.filter((m) => m === true).length
    const done = a.finishedAt !== null
    if (done && (correct !== a.correct || layout.length !== a.total)) regraded++
    return db
      .update(practiceAttempts)
      // รอบที่กำลังทำ: คำตอบไม่ต้องย้ายก็ไม่แตะ (นักเรียนอาจกำลังกดตอบอยู่)
      .set({ layout, total: layout.length, ...(done || JSON.stringify(answers) !== JSON.stringify(a.answers) ? { answers } : {}), ...(done ? { marks, correct } : {}) })
      .where(eq(practiceAttempts.id, a.id))
  })
  for (let i = 0; i < updates.length; i += 40) {
    const [head, ...rest] = updates.slice(i, i + 40)
    await db.batch([head, ...rest])
  }
  return { regraded }
}

/** เปิดให้ห้องลองทำ (opensAt = null → เปิดเลย) */
export async function openPractice(db: Db, quizId: string, classId: string, opensAt: number | null, t: number): Promise<void> {
  await getQuiz(db, quizId)
  const [cls] = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.id, classId), eq(classes.archived, false)))
  if (!cls) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  const at = opensAt ?? t
  await db
    .insert(practiceOpens)
    .values({ id: newId(), quizId, classId, opensAt: at, createdAt: t })
    .onConflictDoUpdate({ target: [practiceOpens.quizId, practiceOpens.classId], set: { opensAt: at } })
}

/** ปิด: นักเรียนเริ่มรอบใหม่ไม่ได้ · ผลเดิมยังอยู่ */
export async function closePractice(db: Db, quizId: string, classId: string): Promise<void> {
  await db.delete(practiceOpens).where(and(eq(practiceOpens.quizId, quizId), eq(practiceOpens.classId, classId)))
}
