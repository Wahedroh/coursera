import { z } from 'zod'
import { fillKeySchema } from './cardgame'
import { FILL_TEXT_MAX, type FillKey } from './mathAnswer'

/** สนามลองทำ: ข้อสอบจำลองให้นักเรียนลองทำเองก่อนเรียน — ใช้ชุดคำถามเกมการ์ด · ไม่เก็บคะแนน ไม่กระทบเกรด */
export const PRACTICE_LETTERS = ['ก', 'ข', 'ค', 'ง'] as const
/** EXP ครั้งเดียวต่อชุด เมื่อตอบครบทุกข้อ (ไม่ดูว่าถูกกี่ข้อ) */
export const PRACTICE_EXP = 5
/** เวลาต่อข้อของแบบ "เหมือนสอบจริง" เมื่อข้อนั้นไม่ได้ตั้งเวลาไว้ */
export const DEFAULT_SECONDS = 90
/** เผื่อเวลาส่งคำตอบสุดท้ายจากมือถือหลังหมดเวลา */
export const EXAM_GRACE_MS = 5000

/** step = ฝึกทีละข้อ (รู้ผลทันที) · exam = เหมือนสอบจริง (จับเวลา สลับข้อ รู้ผลตอนส่ง) · redo = ทำเฉพาะข้อที่ผิด */
export type PracticeMode = 'step' | 'exam' | 'redo'
export type PracticeQuestion = { q: string; image?: string; choices: string[]; answer: number; seconds?: number; /** ข้อเติมคำตอบ (choices ว่าง) */ fill?: FillKey }
/** คำตอบ 1 ข้อ: ปรนัย = ตำแหน่งตัวเลือกที่เห็น · เติมคำตอบ = ข้อความที่พิมพ์ */
export type PracticeAnswer = number | string
/** 1 ข้อที่นักเรียนเห็น: i = ลำดับในชุดต้นฉบับ · k = ลายนิ้วมือของโจทย์ (รู้ว่าครูแก้ข้อนี้แล้วหรือยัง) · c[ที่เห็น] = ตัวเลือกต้นฉบับ */
export type LayoutItem = { i: number; k: string; c: number[] }

export const practiceStartSchema = z.object({ mode: z.enum(['step', 'exam']) })
const answerIndex = z.number().int().min(0).max(200)
export const practiceAnswerSchema = z.union([
  z.object({ index: answerIndex, choice: z.number().int().min(0).max(4) }),
  z.object({ index: answerIndex, text: z.string().trim().max(FILL_TEXT_MAX) }),
])

// ---------- ข้อสอบเป็นไฟล์ (PDF/รูป) ----------
/** ตัวอักษรของตัวเลือก ให้ตรงกับที่พิมพ์ในไฟล์ข้อสอบ */
export const PAPER_LETTERS = { th: ['ก', 'ข', 'ค', 'ง', 'จ'], en: ['A', 'B', 'C', 'D', 'E'] } as const
export type PaperLetters = keyof typeof PAPER_LETTERS
export const MAX_PAPER_QUESTIONS = 100
/** หน้าข้อสอบ + รูปแบบคำตอบ · minutes ไม่ใส่ = ไม่จับเวลา */
export type PracticePaper = { pageKeys: string[]; letters: PaperLetters; choiceCount: number; minutes?: number }
export const paperInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    pageKeys: z.array(z.string().regex(/^quiz\/[A-Za-z0-9]+\.(jpg|png|webp)$/)).min(1).max(40),
    letters: z.enum(['th', 'en']),
    choiceCount: z.number().int().min(2).max(5),
    minutes: z.number().int().min(1).max(300).optional(),
    /** เฉลยข้อปรนัย (ข้อ 1 เป็นต้นไป) — ต้องครบทุกข้อ */
    answers: z.array(z.number().int().min(0).max(4)),
    /** เฉลยข้ออัตนัย (คำตอบสุดท้าย) — เลขข้อต่อจากปรนัย */
    fills: z.array(fillKeySchema).default([]),
  })
  .refine((x) => x.answers.length + x.fills.length >= 1 && x.answers.length + x.fills.length <= MAX_PAPER_QUESTIONS)
  .refine((x) => x.answers.every((a) => a < x.choiceCount))
export type PaperInput = z.infer<typeof paperInputSchema>
/** ข้อสอบไฟล์เก็บเป็นชุดคำถามที่ไม่มีข้อความ (โจทย์และตัวเลือกอยู่ในรูปหน้าข้อสอบ): ปรนัยก่อน แล้วต่อด้วยอัตนัย */
export const paperQuestions = (answers: number[], choiceCount: number, fills: FillKey[] = []): PracticeQuestion[] => [
  ...answers.map((answer, i) => ({ q: `ข้อ ${i + 1}`, choices: Array.from({ length: choiceCount }, () => ''), answer })),
  ...fills.map((fill, i) => ({ q: `ข้อ ${answers.length + i + 1}`, choices: [], answer: -1, fill })),
]
/** อ่านเฉลยที่วางทั้งชุด: "1.ก 2.ข" · "กขคง" · "A B C" · null = มีอย่างอื่นปน */
export function parseKeyText(text: string): number[] | null {
  const s = text.replace(/เฉลย|ข้อ(?:ที่)?|ตอบ/g, ' ').replace(/[\d\s.,:;()\-=/|]/g, '').toUpperCase()
  const out = [...s].map((c) => Math.max((PAPER_LETTERS.th as readonly string[]).indexOf(c), (PAPER_LETTERS.en as readonly string[]).indexOf(c)))
  return out.length && out.length <= MAX_PAPER_QUESTIONS && out.every((x) => x >= 0) ? out : null
}

// ---------- ความพร้อมสอบจริง ----------
/** ความพร้อม = ร้อยละที่ตอบถูกของชุดนั้น (ไม่ตอบ = ไม่ถูก) · ใช้ครั้งแรกเป็นหลัก เพราะยังไม่เคยเห็นเฉลย */
export const READY_LEVELS = [
  { min: 80, label: 'พร้อมสอบแล้ว', tone: 'green' },
  { min: 50, label: 'เกือบพร้อม', tone: 'amber' },
  { min: 0, label: 'ยังไม่พร้อม', tone: 'red' },
] as const
export function readiness(s: Score) {
  const pct = s.total ? Math.round((s.correct / s.total) * 100) : 0
  const level = READY_LEVELS.findIndex((l) => pct >= l.min)
  return { pct, level, ...READY_LEVELS[level] }
}

/** null = เปิดเลย · ตัวเลข = ตั้งวันเปิด */
export const practiceOpenSchema = z.object({ opensAt: z.number().int().positive().nullable().default(null) })

/** ลายนิ้วมือของโจทย์ (FNV-1a) — ครูแก้โจทย์/ตัวเลือก/เฉลย = เปลี่ยน · แก้แค่เวลาไม่เปลี่ยน */
export function questionKey(q: PracticeQuestion): string {
  let h = 0x811c9dc5
  for (const ch of JSON.stringify([q.q, q.image ?? '', q.choices, q.answer, ...(q.fill ? [q.fill.answer, q.fill.unit ?? '', q.fill.tol ?? null, !!q.fill.plain] : [])])) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0
  return h.toString(36)
}

/** สลับตัวเลือกได้ไหม: โจทย์รูป (ตัวเลือกอาจอยู่ในรูป) และตัวเลือกที่อ้างถึงข้ออื่น ("ถูกทุกข้อ" "ข้อ ก และ ข") ห้ามสลับ */
export const canShuffleChoices = (q: PracticeQuestion) =>
  !q.image && q.choices.every((c) => c.length > 0 && !/(ทุกข้อ|ทั้งหมด|ไม่มีข้อ|ข้อใด|ข้อ\s*[กขคงA-D](?![ก-๙A-Za-z])|(^|\s)[กขคง]\.?\s*(และ|กับ|หรือ)|all of|none of)/i.test(c))

function shuffled(n: number, rand: () => number): number[] {
  const xs = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[xs[i], xs[j]] = [xs[j], xs[i]]
  }
  return xs
}

/** จัดข้อที่นักเรียนเห็น · only = เฉพาะข้อ (ลำดับต้นฉบับ) สำหรับทำข้อที่ผิด */
export function buildLayout(questions: PracticeQuestion[], shuffle: boolean, rand: () => number, only?: number[]): LayoutItem[] {
  const idx = only ?? questions.map((_, i) => i)
  const order = shuffle ? shuffled(idx.length, rand).map((p) => idx[p]) : idx
  return order.map((i) => {
    const q = questions[i]
    return { i, k: questionKey(q), c: shuffle && canShuffleChoices(q) ? shuffled(q.choices.length, rand) : q.choices.map((_, c) => c) }
  })
}

/** หาโจทย์ปัจจุบันของข้อที่จัดไว้ (ครูเพิ่ม/ลบ/สลับข้อได้) · null = ครูแก้หรือลบข้อนี้แล้ว */
export function resolveLayout(layout: LayoutItem[], questions: PracticeQuestion[]): ({ i: number; q: PracticeQuestion } | null)[] {
  const keys = questions.map(questionKey)
  return layout.map((l) => {
    const i = keys[l.i] === l.k ? l.i : keys.indexOf(l.k)
    return i < 0 ? null : { i, q: questions[i] }
  })
}

export const examDurationMs = (questions: PracticeQuestion[]) => questions.reduce((n, q) => n + (q.seconds || DEFAULT_SECONDS), 0) * 1000

export type Score = { correct: number; total: number }

// ---------- มุมมองนักเรียน ----------
export type PracticeSet = {
  id: string
  title: string
  count: number
  /** เวลาของแบบเหมือนสอบจริง (นาที) */
  examMinutes: number
  /** ข้อสอบเป็นไฟล์: จำนวนหน้า · มีแบบเดียว (ทำทั้งชุดแล้วส่ง) */
  paper: { pages: number } | null
  tries: number
  first: Score | null
  best: Score | null
  unfinished: { id: string; mode: 'step' | 'exam'; answered: number } | null
}
export type PracticeAttempt = {
  id: string
  quizId: string
  title: string
  mode: PracticeMode
  /** ข้อสอบเป็นไฟล์ */
  paper: PracticePaper | null
  /** null = ครูแก้หรือลบข้อนี้หลังทำไปแล้ว */
  questions: ({ q: string; image?: string; choices: string[]; fill?: { unit?: string; plain?: boolean } } | null)[]
  answers: (PracticeAnswer | null)[]
  /** ถูก/ผิดต่อข้อ · แบบสอบจริงเป็น null จนกว่าจะส่ง */
  marks: (boolean | null)[]
  /** เฉลย (ตำแหน่งที่เห็น) — เฉพาะเมื่อส่งแล้วและตอบครบทุกข้อ (ข้อสอบไฟล์: ส่งแล้วเห็นเลย) */
  solutions: (PracticeAnswer | null)[] | null
  finished: boolean
  complete: boolean
  correct: number
  /** เวลาเหลือ (ms) · null = ไม่จับเวลา */
  remainingMs: number | null
  /** ส่งแล้ว: ทำครั้งที่เท่าไร และผลครั้งแรก (ไม่นับทำเฉพาะข้อที่ผิด) */
  history: { tryNo: number; first: Score } | null
  /** EXP ที่ได้จากการส่งครั้งนี้ (เฉพาะคำตอบของปุ่มส่ง) */
  exp: number
}

// ---------- มุมมองครู ----------
/** ป้ายหน้าชื่อชุด (ครูเลือกเอง) */
export const SET_KINDS = [
  { kind: 'mock', icon: '🎯', label: 'ข้อสอบจำลอง' },
  { kind: 'real', icon: '📝', label: 'ข้อสอบจริง' },
] as const
export type SetKind = (typeof SET_KINDS)[number]['kind']
export const setKindSchema = z.object({ kind: z.enum(['mock', 'real']).nullable() })
export type TeacherPracticeSet = { id: string; title: string; count: number; openClasses: number; tried: number; paper: boolean; kind: SetKind | null }
export type TeacherPracticeDetail = {
  id: string
  title: string
  count: number
  paper: boolean
  /** ความพร้อมจากครั้งแรกของแต่ละคน: เฉลี่ย (%) และจำนวนคนต่อระดับ (ตาม READY_LEVELS) */
  ready: { avg: number; levels: number[] } | null
  classes: { id: string; name: string; students: number; tried: number; opensAt: number | null }[]
  /** ต่อข้อ (ลำดับต้นฉบับ): จากการทำครั้งแรกของแต่ละคน */
  items: { index: number; q: string; image?: string; answered: number; wrong: number; /** ข้อเติมคำตอบ/ข้อสอบไฟล์: เฉลย + คำตอบผิดที่พบบ่อย */ fill?: { answer: string; unit?: string; common: { text: string; n: number }[] } }[]
  /** จำนวนคนที่ใช้คิดสถิติรายข้อ */
  sample: number
}
export type TeacherPracticeStudent = { id: string; name: string; tries: number; first: Score | null; best: Score | null; lastAt: number | null }
