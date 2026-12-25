import { z } from 'zod'
import { FILL_TEXT_MAX, isPlain, parseAnswer, type FillKey } from './mathAnswer'
import { CHOICE_TEXT_MAX, Q_TEXT_MAX } from './videos'

/** เกมตอบคำถามด้วยการ์ด QR: QR เก็บ "CC:<ZipGrade ID>" · ตัวอักษร A บน · B ขวา · C ล่าง · D ซ้าย
 *  นักเรียนหมุนการ์ดให้ตัวอักษรที่ตอบอยู่ด้านบน */
export const CARD_PREFIX = 'CC:'
export const LETTERS = ['A', 'B', 'C', 'D'] as const
export const MAX_CARD_QUESTIONS = 40
/** EXP: ตอบถูกข้อละ · เข้าร่วม (สแกนได้อย่างน้อย 1 ข้อ) */
export const CARD_EXP = { correct: 1, join: 3 } as const

export const cardPayload = (zipgradeId: string) => `${CARD_PREFIX}${zipgradeId}`
export function parseCard(text: string): string | null {
  return text.startsWith(CARD_PREFIX) && text.length > CARD_PREFIX.length && text.length <= 40 ? text.slice(CARD_PREFIX.length) : null
}

/** มุมของขอบบน QR (จากมุมซ้ายบนไปขวาบน) บนภาพ (องศา, แกน y ชี้ลง) → คำตอบ 0–3
 *  ตั้งตรง = A · หมุนทวนเข็ม 90° (ขอบขวาขึ้นบน) = B · กลับหัว = C · หมุนตามเข็ม 90° (ขอบซ้ายขึ้นบน) = D */
export function answerFromAngle(deg: number): number {
  const a = ((((deg + 180) % 360) + 360) % 360) - 180
  if (a > -45 && a <= 45) return 0
  if (a > -135 && a <= -45) return 1
  if (a > 45 && a <= 135) return 3
  return 2
}

/** โจทย์เป็นข้อความ รูป หรือทั้งสองอย่าง (ต้องมีอย่างน้อย 1) · ตัวเลือกปล่อยว่างได้ถ้าอยู่ในรูปแล้ว (ใช้ A–D แทน) */
export const cardQuestionSchema = z
  .object({
    q: z.string().trim().max(Q_TEXT_MAX),
    image: z.string().regex(/^quiz\/[A-Za-z0-9]+\.(jpg|png|webp)$/).optional(),
    choices: z.array(z.string().trim().max(CHOICE_TEXT_MAX)).min(2).max(4),
    answer: z.number().int().min(0).max(3),
    /** เวลาตอบ (วินาที) · ไม่ใส่/0 = ไม่จำกัด */
    seconds: z.number().int().min(0).max(600).optional(),
    fill: z.undefined().optional(),
  })
  .refine((x) => x.answer < x.choices.length)
  .refine((x) => x.q.length > 0 || !!x.image, { message: 'ต้องมีโจทย์เป็นข้อความหรือรูป' })
  .refine((x) => !!x.image || x.choices.every((c) => c.length > 0), { message: 'กรอกตัวเลือกให้ครบ (หรือใส่รูปโจทย์ที่มีตัวเลือกในรูป)' })
/** เฉลยข้อเติมคำตอบ: ต้องเป็นค่าที่ระบบอ่านออก */
export const fillKeySchema = z
  .object({
    answer: z.string().trim().min(1).max(FILL_TEXT_MAX * 2).refine((a) => parseAnswer(a) !== null),
    unit: z.string().trim().max(40).optional(),
    tol: z.number().min(0).max(1e12).optional(),
    plain: z.boolean().optional(),
  })
  .refine((x) => !x.plain || isPlain(parseAnswer(x.answer)!))
/** ข้อเติมคำตอบ (อัตนัย): ใช้ในสนามลองทำเท่านั้น — เกมการ์ดข้ามข้อนี้ · ไม่มีตัวเลือก (choices ว่าง, answer = -1) */
export const fillQuestionSchema = z
  .object({
    q: z.string().trim().max(Q_TEXT_MAX),
    image: z.string().regex(/^quiz\/[A-Za-z0-9]+\.(jpg|png|webp)$/).optional(),
    choices: z.array(z.string()).length(0),
    answer: z.literal(-1),
    seconds: z.number().int().min(0).max(600).optional(),
    fill: fillKeySchema,
  })
  .refine((x) => x.q.length > 0 || !!x.image)
export const TIME_OPTIONS = [0, 10, 20, 30, 45, 60, 90, 120] as const
/** เผื่อเวลาส่งคำตอบจากมือถือหลังหมดเวลา */
export const TIME_GRACE_MS = 2000
/** สร้างเกม = ห้องรอ (นักเรียนอ่านกฎ ติ๊ก ✓) → ครูกด "เริ่มเกม" → นับถอยหลังก่อนขึ้นข้อแรก */
export const START_COUNTDOWN_MS = 10_000

export const cardQuizInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  questions: z.array(z.union([cardQuestionSchema, fillQuestionSchema])).min(1).max(MAX_CARD_QUESTIONS),
})
export type CardQuizInput = z.infer<typeof cardQuizInputSchema>
export type CardQuestion = { q: string; image?: string; choices: string[]; answer: number; seconds?: number; fill?: FillKey }

export const startGameSchema = z.object({ quizId: z.string(), classId: z.string() })
/** ห้องรอ: การ์ดที่ครูสแกน */
export const lobbyCardsSchema = z.object({ zipgradeIds: z.array(z.string().min(1).max(40)).min(1).max(200) })
export const scanBatchSchema = z.object({
  qIndex: z.number().int().min(0),
  scans: z.array(z.object({ zipgradeId: z.string().min(1).max(40), answer: z.number().int().min(0).max(3) })).max(200),
})
export const endGameSchema = z.object({ saveScore: z.boolean().default(false), attendance: z.boolean().default(false) })

export type CardQuizSummary = { id: string; title: string; count: number; /** ข้อเติมคำตอบ (เล่นเกมการ์ดไม่ได้) */ fill: number; updatedAt: number }
export type CardGameState = {
  id: string
  quizTitle: string
  class: { id: string; name: string }
  questions: CardQuestion[]
  current: number
  /** เวลาเหลือของข้อปัจจุบัน (ms) · null = ไม่จำกัดเวลา · ไม่นับต่อหลังเฉลย */
  remainingMs: number | null
  /** ห้องรอ: ครูยังไม่กดเริ่มเกม */
  lobby: boolean
  /** นับถอยหลังก่อนเริ่มเกม (ms) · 0 = เริ่มแล้ว (หรือยังอยู่ห้องรอ) */
  startsInMs: number
  revealed: boolean
  ended: boolean
  /** นักเรียนที่อ่านกฎแล้ว พร้อมเล่นในเครื่องตัวเอง (พร้อมตัวละคร) */
  ready: { id: string; via: 'card' | 'device'; avatar: Record<string, unknown> | null }[]
  /** เลขที่ = ลำดับในห้อง (เริ่ม 1) */
  roster: { id: string; no: number; zipgradeId: string; name: string }[]
  /** คำตอบของข้อปัจจุบัน */
  answers: Record<string, number>
  /** นักเรียนที่ตอบข้อปัจจุบันในเครื่องตัวเอง (ไม่ใช่การ์ด) */
  devices: string[]
  /** นักเรียนที่ออกจากหน้าเกมระหว่างเล่น (จบเกมของคนนั้นแล้ว) */
  left: string[]
  /** คำอุทธรณ์ขอกลับเข้าเกมที่รอครูตัดสิน */
  appeals: { studentId: string; reason: string; at: number }[]
}

/** เกมที่นักเรียนเข้าร่วมในเครื่องตัวเองได้: เกมที่ยังไม่จบของห้อง ที่เริ่มภายใน 3 ชั่วโมง */
/** กฎก่อนเล่นในเครื่องตัวเอง — ติ๊กครบทุกข้อจึงเข้าห้องรอได้ */
export const CARD_RULES = [
  'อยู่หน้าเกมจนจบ — สลับแอป ปิดหน้า หรือกดออก = จบเกมของฉันทันที ตอบต่อไม่ได้',
  'ดูโจทย์แล้วแตะคำตอบ เปลี่ยนได้จนกว่าหมดเวลาหรือครูเฉลย',
  'คิดเอง ตอบเอง ไม่เปิดหาคำตอบ ไม่บอกคำตอบเพื่อน',
  'ไม่แอบใช้ AI ช่วยตอบ — ถึงครูไม่รู้ แต่อัลลอฮฺทรงรู้ทุกการกระทำของเรา',
  `เล่นได้ ${CARD_EXP.join} EXP + ตอบถูกข้อละ ${CARD_EXP.correct} EXP`,
] as const
export const appealSchema = z.object({ reason: z.string().trim().max(200).default('') })
export const appealDecisionSchema = z.object({ studentId: z.string().min(1), allow: z.boolean() })
export const DEVICE_GAME_WINDOW_MS = 3 * 3600_000
export const deviceAnswerSchema = z.object({ qIndex: z.number().int().min(0), answer: z.number().int().min(0).max(3) })
export type StudentActiveGame = { id: string; quizTitle: string } | null
/** มุมมองเกมในเครื่องนักเรียน — ไม่มีเฉลยจนกว่าครูกดเฉลย */
export type StudentCardGame = {
  id: string
  quizTitle: string
  total: number
  current: number
  /** ระหว่างนับถอยหลังก่อนเริ่มเกม: ยังไม่แสดงโจทย์ (q ว่าง ตัวเลือกว่าง) */
  question: { q: string; image?: string; choices: string[] }
  remainingMs: number | null
  /** ห้องรอ: ครูยังไม่กดเริ่มเกม */
  lobby: boolean
  /** นับถอยหลังก่อนเริ่มเกม (ms) · 0 = เริ่มแล้ว (หรือยังอยู่ห้องรอ) */
  startsInMs: number
  /** ฉันอ่านกฎและติ๊กยอมรับแล้ว (ต้องพร้อมก่อนจึงตอบได้) */
  ready: boolean
  /** จำนวนคนที่พร้อมแล้วในห้อง */
  readyCount: number
  revealed: boolean
  /** เฉลยของข้อปัจจุบัน (เฉพาะหลังเฉลย) */
  correct: number | null
  /** คำตอบของฉันในข้อปัจจุบัน */
  mine: number | null
  ended: boolean
  /** ฉันออกจากหน้าเกมระหว่างเล่นแล้ว → จบเกมของฉัน ตอบต่อไม่ได้ (รอเพื่อนเล่นจบ) */
  left: boolean
  /** อุทธรณ์ขอกลับเข้าเกม: none = ยังไม่ขอ · pending = รอครู · rejected = ครูไม่อนุมัติ */
  appeal: 'none' | 'pending' | 'rejected'
  /** สรุปของฉัน (เมื่อจบเกม) */
  summary: { correct: number; answered: number; exp: number } | null
}
export type CardGameResult = {
  total: number
  players: { id: string; no: number; name: string; correct: number; answered: number; exp: number; avatar: Record<string, unknown> | null; /** ออกจากหน้าเกมกลางคัน */ left: boolean }[]
  /** ต่อข้อ: จำนวนคนที่ตอบแต่ละตัวเลือก */
  perQuestion: { counts: number[]; correct: number; answered: number }[]
  saved?: { scoreItemId: string | null; attendanceDate: string | null }
}
