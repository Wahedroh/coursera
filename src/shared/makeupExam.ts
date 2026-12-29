import { z } from 'zod'
import { fillKeySchema } from './cardgame'
import { checkFill, closeParens, FILL_TEXT_MAX, type FillKey } from './mathAnswer'

/** ออกจากหน้าจอครบกี่ครั้งส่งคำตอบอัตโนมัติ */
export const MAKEUP_LEAVE_LIMIT = 3
export const DEFAULT_MAKEUP_DAYS = 14
export const MAX_EXAM_QUESTIONS = 100
/** เผื่อเวลาส่งคำตอบช่วงท้าย (เน็ตช้า) */
export const ANSWER_GRACE_MS = 5_000
export const EXAM_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const

// ---------- คุมสอบด้วยกล้อง ----------
/** ภาพคุมสอบลบอัตโนมัติหลังนักเรียนส่งข้อสอบกี่วัน (ไม่ว่าครูให้คะแนนแล้วหรือยัง) */
export const PROCTOR_RETENTION_DAYS = 7
export const proctorDeleteAt = (submittedAt: number) => submittedAt + PROCTOR_RETENTION_DAYS * 86400_000
/** ภาพต่อการสอบไม่เกิน (กันพื้นที่เต็ม) */
export const MAX_PROCTOR_PHOTOS = 240
/** สแกนโต๊ะก่อนเริ่มกี่ภาพ */
export const ROOM_SHOTS = 3
/** กล้องหน้าถ่ายสุ่มทุก 20–60 วินาที */
export const FACE_GAP_MS: readonly [number, number] = [20_000, 60_000]
export const PROCTOR_KINDS = ['room', 'face', 'recheck'] as const
export type ProctorKind = (typeof PROCTOR_KINDS)[number]
export const PROCTOR_KIND_LABEL: Record<ProctorKind, string> = { room: 'สแกนโต๊ะ', face: 'กล้องหน้า', recheck: 'สุ่มสแกนโต๊ะซ้ำ' }
/** เวลาสุ่มสแกนโต๊ะซ้ำ: ช่วง 30–70% ของเวลาสอบ (คงที่ต่อการสอบ โหลดหน้าใหม่ไม่เปลี่ยน) */
export function recheckAt(examId: string, startedAt: number, durationMin: number): number {
  let h = 0
  for (const ch of examId) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0
  return startedAt + Math.round((0.3 + (h % 1000) / 2500) * durationMin * 60_000)
}

export type MakeupStatus = 'pending' | 'approved' | 'rejected' | 'in_progress' | 'submitted' | 'graded' | 'expired'
export const MAKEUP_STATUS_LABEL: Record<MakeupStatus, string> = {
  pending: 'รอครูอนุมัติ',
  approved: 'อนุมัติแล้ว รอสอบ',
  rejected: 'ไม่อนุมัติ',
  in_progress: 'กำลังสอบ',
  submitted: 'ส่งแล้ว รอครูตรวจ',
  graded: 'ครูให้คะแนนแล้ว',
  expired: 'หมดสิทธิ์',
}

/** กำหนดสุดท้ายของสิทธิ์สอบย้อนหลัง: สิ้นวัน (เวลาไทย) ของวันสอบ + N วัน · null = ไม่เปิดสอบย้อนหลัง */
export function makeupDeadline(takenOn: string, days: number): number | null {
  if (days <= 0) return null
  return Date.parse(`${takenOn}T23:59:59+07:00`) + days * 86400_000
}

/** เหลือเวลาอีกเท่าไร (ข้อความสั้น) */
export function leftText(ms: number): string {
  if (ms <= 0) return 'หมดเวลาแล้ว'
  const d = Math.floor(ms / 86400_000)
  const h = Math.floor((ms % 86400_000) / 3600_000)
  const m = Math.floor((ms % 3600_000) / 60_000)
  return d ? `${d} วัน ${h} ชม.` : h ? `${h} ชม. ${m} นาที` : `${m} นาที`
}

// ---------- ชุดข้อสอบ ----------
/** เฉลย -1 = ข้อให้คะแนนฟรี (ไม่มีข้อถูก/ผิด ทุกคนได้คะแนนข้อนี้ ตอบหรือไม่ตอบก็ได้) */
export const FREE_ANSWER = -1
export const isFree = (k: number) => k < 0
/** มีเฉลยในระบบไหม · ไม่มีเลย = ตรวจด้วย ZipGrade (ระบบฝนกระดาษคำตอบให้ครูไปสแกน) */
export const hasKey = (key: number[]) => key.some((k) => k >= 0)

export const examQuestionSchema = z
  .object({
    q: z.string().trim().max(1000),
    image: z.string().regex(/^quiz\/[A-Za-z0-9]+\.(jpg|png|webp)$/).optional(),
    choices: z.array(z.string().trim().max(300)).min(2).max(5),
    /** FREE_ANSWER (-1) = ข้อให้คะแนนฟรี ทุกคนได้ */
    answer: z.number().int().min(-1).max(4),
  })
  .refine((x) => x.answer < x.choices.length, { message: 'เฉลยต้องเป็นหนึ่งในตัวเลือก' })
  .refine((x) => x.q.length > 0 || !!x.image, { message: 'ต้องมีโจทย์เป็นข้อความหรือรูป' })
export type ExamQuestion = z.infer<typeof examQuestionSchema>

// ---------- ข้ออัตนัย (ต่อท้ายปรนัย · ไม่สลับข้อ) ----------
export const MAX_WRITTEN = 20
/** รูปวิธีทำต่อข้อไม่เกิน */
export const MAX_WORK_PHOTOS = 4
/** fill = พิมพ์คำตอบสุดท้าย (ระบบเทียบเฉลยให้) · work = ถ่ายรูปวิธีทำส่ง (ครูให้คะแนน) · มีทั้งสองอย่างได้ */
export type WrittenQuestion = { q: string; image?: string; points: number; work: boolean; fill?: FillKey }
export const writtenQuestionSchema = z
  .object({
    q: z.string().trim().max(1000).default(''),
    image: z.string().regex(/^quiz\/[A-Za-z0-9]+\.(jpg|png|webp)$/).optional(),
    points: z.number().positive().max(100),
    work: z.boolean(),
    fill: fillKeySchema.optional(),
  })
  .refine((x) => x.work || !!x.fill, { message: 'ข้ออัตนัยต้องมีคำตอบสุดท้าย หรือให้ส่งรูปวิธีทำ' })
const writtenPart = {
  written: z.array(writtenQuestionSchema).max(MAX_WRITTEN).default([]),
  /** คะแนนต่อข้อของปรนัย (ใช้ชั่งน้ำหนักกับอัตนัย) */
  choicePoints: z.number().positive().max(100).default(1),
}

export const examSetInputSchema = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('typed'), title: z.string().trim().min(1).max(120), questions: z.array(examQuestionSchema).max(MAX_EXAM_QUESTIONS), ...writtenPart })
    .refine((x) => x.questions.length + x.written.length > 0, { message: 'ต้องมีข้อสอบอย่างน้อย 1 ข้อ' })
    .refine((x) => x.written.every((w) => w.q.length > 0 || !!w.image), { message: 'ข้ออัตนัยต้องมีโจทย์เป็นข้อความหรือรูป' }),
  z
    .object({
      kind: z.literal('pages'),
      title: z.string().trim().min(1).max(120),
      pageKeys: z.array(z.string().regex(/^exam\/[A-Za-z0-9]+\.(jpg|png|webp)$/)).min(1).max(40),
      choiceCount: z.number().int().min(2).max(5),
      answers: z.array(z.number().int().min(-1).max(4)).max(MAX_EXAM_QUESTIONS),
      ...writtenPart,
    })
    .refine((x) => x.answers.length + x.written.length > 0, { message: 'ต้องมีข้อสอบอย่างน้อย 1 ข้อ' })
    .refine((x) => x.answers.every((a) => a < x.choiceCount), { message: 'เฉลยเกินจำนวนตัวเลือก' }),
])
export type ExamSetInput = z.infer<typeof examSetInputSchema>
export type ExamSet = { id: string; title: string; kind: 'typed' | 'pages'; questions: ExamQuestion[]; pageKeys: string[]; answers: number[]; choiceCount: number; written: WrittenQuestion[]; choicePoints: number; updatedAt: number }
export type ExamSetSummary = { id: string; title: string; kind: 'typed' | 'pages'; /** จำนวนข้อปรนัย */ count: number; /** จำนวนข้ออัตนัย */ written: number; updatedAt: number; /** ไม่มีเฉลยในระบบ ตรวจด้วย ZipGrade */ zipgrade: boolean }

/** เฉลยต่อข้อ (ลำดับต้นฉบับ) */
export const answerKey = (s: Pick<ExamSet, 'kind' | 'questions' | 'answers'>) => (s.kind === 'typed' ? s.questions.map((q) => q.answer) : s.answers)

// ---------- สลับข้อ/ตัวเลือก (เฉพาะข้อสอบที่พิมพ์ในระบบ) ----------
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function shuffled(n: number, rand: () => number): number[] {
  const xs = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[xs[i], xs[j]] = [xs[j], xs[i]]
  }
  return xs
}
/** ลำดับที่นักเรียนเห็น: order[ตำแหน่ง] = ข้อต้นฉบับ · choices[ตำแหน่ง][ตัวเลือกที่เห็น] = ตัวเลือกต้นฉบับ */
export function examLayout(questions: { choices: string[] }[], seed: number | null): { order: number[]; choices: number[][] } {
  if (seed === null) return { order: questions.map((_, i) => i), choices: questions.map((q) => q.choices.map((_, i) => i)) }
  const rand = mulberry32(seed)
  const order = shuffled(questions.length, rand)
  return { order, choices: order.map((qi) => shuffled(questions[qi].choices.length, rand)) }
}

/** ตรวจ: คะแนน = ถูก/ทั้งหมด × คะแนนเต็ม (ทศนิยม 2 ตำแหน่ง) แล้วไม่เกินเพดาน · ข้อฟรีนับว่าถูกทุกคน */
export function gradeMakeup(answers: number[], key: number[], maxScore: number, capPct: number): { correct: number; total: number; raw: number; capped: number } {
  const correct = key.filter((k, i) => isFree(k) || answers[i] === k).length
  const raw = key.length ? Math.round((correct / key.length) * maxScore * 100) / 100 : 0
  const cap = Math.round(((maxScore * capPct) / 100) * 100) / 100
  return { correct, total: key.length, raw, capped: Math.min(raw, cap) }
}

const round2 = (n: number) => Math.round(n * 100) / 100
export const countLabel = (s: Pick<ExamSetSummary, 'count' | 'written'>) => (!s.written ? `${s.count} ข้อ` : s.count ? `ปรนัย ${s.count} + อัตนัย ${s.written} ข้อ` : `อัตนัย ${s.written} ข้อ`)
/** คะแนนเต็มของชุด = ปรนัย × คะแนนต่อข้อ + คะแนนของข้ออัตนัย */
export const setPoints = (choices: number, choicePoints: number, written: { points: number }[]) => round2(choices * choicePoints + written.reduce((n, w) => n + w.points, 0))

/** รวมปรนัย + อัตนัย แล้วเทียบเป็นคะแนนเต็มของรายการสอบ (ชุดเต็มเท่ารายการสอบ = ไม่ต้องเทียบ) แล้วไม่เกินเพดาน */
export function totalMakeup(p: { correct: number; choices: number; choicePoints: number; written: { points: number }[]; given: number[]; maxScore: number; capPct: number }): { got: number; full: number; raw: number; capped: number } {
  const full = setPoints(p.choices, p.choicePoints, p.written)
  const got = round2(p.correct * p.choicePoints + p.given.reduce((n, x) => n + x, 0))
  const raw = full ? round2((got / full) * p.maxScore) : 0
  return { got, full, raw, capped: Math.min(raw, round2((p.maxScore * p.capPct) / 100)) }
}

/** ตรวจคำตอบสุดท้ายที่พิมพ์: true/false · null = ข้อนี้ไม่มีคำตอบสุดท้าย */
export const fillRight = (w: Pick<WrittenQuestion, 'fill'>, text: string): boolean | null => {
  if (!w.fill) return null
  const r = checkFill(w.fill, closeParens(text))
  return r.ok && r.correct
}
/** คะแนนที่ระบบให้เองได้: ข้อที่มีแต่คำตอบสุดท้าย (ถูก = เต็ม) · null = ครูต้องดูวิธีทำ */
export const autoPoints = (w: WrittenQuestion, text: string): number | null => (w.work ? null : fillRight(w, text) ? w.points : 0)

// ---------- คำขอ / อนุมัติ ----------
export const makeupRequestSchema = z.object({
  scoreItemId: z.string().min(1),
  reason: z.string().trim().min(1, 'กรุณาเขียนเหตุผล').max(300),
  imageKey: z.string().max(200).nullable().default(null),
  /** นักเรียนเลือก: ออนไลน์ หรือ ออนไซต์ (สอบกระดาษต่อหน้าครู) — ครูเปลี่ยนได้ตอนอนุมัติ */
  mode: z.enum(['online', 'paper']).default('online'),
})
const approveBase = z.object({
  mode: z.enum(['online', 'paper']),
  /** ช่วงเวลาที่เปิดให้เริ่มสอบ */
  opensAt: z.number().int().positive(),
  closesAt: z.number().int().positive(),
  durationMin: z.number().int().min(5).max(240),
  capPct: z.number().int().min(0).max(100),
  examSetId: z.string().min(1).nullable().default(null),
  /** สลับข้อ/ตัวเลือกรายคน (ข้อสอบที่พิมพ์ในระบบ) */
  shuffle: z.boolean().default(true),
  /** คุมสอบด้วยกล้อง (เฉพาะออนไลน์) */
  proctor: z.boolean().default(true),
})
export const makeupApproveSchema = approveBase
  .refine((x) => x.closesAt > x.opensAt, { message: 'เวลาปิดต้องหลังเวลาเปิด' })
  .refine((x) => x.mode === 'paper' || !!x.examSetId, { message: 'กรุณาเลือกชุดข้อสอบ' })
export type MakeupApprove = z.infer<typeof makeupApproveSchema>
/** ครูให้สิทธิ์สอบเอง (นักเรียนยังไม่ได้ขอ / ขยายเวลา / คืนสิทธิ์หลังได้ 0) */
export const makeupGrantSchema = approveBase
  .extend({ scoreItemId: z.string().min(1), studentId: z.string().min(1) })
  .refine((x) => x.closesAt > x.opensAt, { message: 'เวลาปิดต้องหลังเวลาเปิด' })
  .refine((x) => x.mode === 'paper' || !!x.examSetId, { message: 'กรุณาเลือกชุดข้อสอบ' })
export const makeupRejectSchema = z.object({ note: z.string().trim().max(200).default('') })
export const makeupGradeSchema = z.object({
  score: z.number().min(0).max(1000),
  note: z.string().trim().max(200).default(''),
  /** คะแนนรายข้ออัตนัย (null = ยังไม่ให้) */
  points: z.array(z.number().min(0).max(100).nullable()).max(MAX_WRITTEN).optional(),
  /** จำนวนข้อปรนัยที่ถูก (ตรวจด้วย ZipGrade) */
  choiceCorrect: z.number().int().min(0).max(MAX_EXAM_QUESTIONS).nullable().optional(),
})
export type MakeupGrade = z.infer<typeof makeupGradeSchema>
export const makeupStartSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'รหัส 6 หลัก'), deviceId: z.string().min(8).max(80), /** ยินยอมให้เก็บภาพตาม PDPA (จำเป็นเมื่อครูเปิดคุมสอบด้วยกล้อง) */ consent: z.boolean().default(false) })
export const makeupAnswersSchema = z.object({ answers: z.array(z.number().int().min(-1).max(4)).max(MAX_EXAM_QUESTIONS), /** คำตอบสุดท้ายของข้ออัตนัย */ texts: z.array(z.string().max(FILL_TEXT_MAX)).max(MAX_WRITTEN).optional() })
export const makeupEventSchema = z.object({ kind: z.enum(['leave', 'return', 'camera-off']), ms: z.number().int().min(0).max(86_400_000).optional() })

// ---------- มุมมองนักเรียน ----------
export type StudentMakeup = {
  scoreItemId: string
  title: string
  maxScore: number
  takenOn: string
  /** ขาดสอบ (ครูบันทึก) · false = ยังไม่มีคะแนน */
  absent: boolean
  /** กำหนดสุดท้าย (ms) · null = ไม่เปิดสอบย้อนหลัง */
  deadline: number | null
  request: {
    id: string
    status: MakeupStatus
    mode: 'online' | 'paper' | null
    opensAt: number | null
    closesAt: number | null
    durationMin: number | null
    proctor: boolean
    /** จำนวนข้อที่ต้องถ่ายรูปวิธีทำส่ง (ให้เตรียมกระดาษก่อนเริ่ม) */
    work: number
    teacherNote: string
  } | null
}
/** ข้อสอบที่ส่งให้เครื่องนักเรียน — ไม่มีเฉลย · ลำดับตามที่สลับแล้ว */
export type StudentExamPaper = {
  id: string
  title: string
  studentName: string
  zipgradeId: string
  kind: 'typed' | 'pages'
  questions: { q: string; image?: string; choices: string[] }[]
  pageKeys: string[]
  count: number
  choiceCount: number
  /** คำตอบที่บันทึกไว้ ตามลำดับที่นักเรียนเห็น */
  answers: number[]
  /** ข้ออัตนัย (เลขข้อต่อจากปรนัย) — ไม่มีเฉลย */
  written: { q: string; image?: string; points: number; work: boolean; fill?: { unit?: string; plain?: boolean } }[]
  texts: string[]
  /** รูปวิธีทำที่ส่งแล้ว ต่อข้อ */
  work: string[][]
  startedAt: number
  durationMin: number
  endsAt: number
  leaves: number
  leaveLimit: number
  status: MakeupStatus
  /** คุมสอบด้วยกล้อง · สแกนโต๊ะก่อนเริ่มแล้วหรือยัง · สุ่มสแกนซ้ำแล้วหรือยัง */
  proctor: boolean
  roomDone: boolean
  recheckDone: boolean
}

// ---------- มุมมองครู ----------
export type TeacherMakeupRow = {
  id: string
  status: MakeupStatus
  student: { id: string; name: string; zipgradeId: string }
  className: string
  item: { id: string; title: string; maxScore: number; takenOn: string; examSetId: string | null }
  deadline: number | null
  reason: string
  imageKey: string | null
  mode: 'online' | 'paper' | null
  opensAt: number | null
  closesAt: number | null
  durationMin: number | null
  capPct: number
  examSetId: string | null
  proctor: boolean
  consentAt: number | null
  code: string | null
  startedAt: number | null
  submittedAt: number | null
  leaves: number
  autoScore: number | null
  finalScore: number | null
  teacherNote: string
  createdAt: number
}
export type TeacherMakeups = {
  pending: TeacherMakeupRow[]
  active: TeacherMakeupRow[]
  toReview: TeacherMakeupRow[]
  recent: TeacherMakeupRow[]
  /** ขาดสอบ/ยังไม่มีคะแนน แต่ยังไม่มีคำขอ (ยังไม่หมดสิทธิ์ หรือหมดแล้วได้ 0 — ครูให้สิทธิ์ใหม่ได้) */
  absent: { student: { id: string; name: string; zipgradeId: string }; className: string; item: { id: string; title: string; maxScore: number; takenOn: string; examSetId: string | null }; deadline: number | null; zeroed: boolean; blank: boolean }[]
}
export type TeacherMakeupDetail = TeacherMakeupRow & {
  examSet: ExamSet | null
  key: number[]
  /** คำตอบตามลำดับต้นฉบับ */
  answers: number[]
  graded: { correct: number; total: number; raw: number; capped: number } | null
  /** ข้ออัตนัย: ที่นักเรียนตอบ + คะแนนที่ครูให้ (null = ยังไม่ให้) */
  written: { text: string; right: boolean | null; photos: string[]; points: number | null }[]
  /** จำนวนข้อปรนัยที่ถูก ที่ครูกรอกจาก ZipGrade */
  choiceCorrect: number | null
  events: { at: number; kind: string; ms: number | null }[]
  photos: { at: number; kind: ProctorKind; key: string }[]
  /** ทุกครั้งของนักเรียนคนนี้ในรายการสอบนี้ (ใหม่ → เก่า) รวมครั้งนี้ */
  attempts: { id: string; status: MakeupStatus; mode: 'online' | 'paper' | null; createdAt: number; startedAt: number | null; autoScore: number | null; finalScore: number | null; teacherNote: string }[]
}

