import { z } from 'zod'
import { parseAnswer, sameAnswer } from './mathAnswer'
import { CHOICES, layoutOf, MAX_PARTS, SET_NAMES, WORK_MAX, type Parts, type PartKind, type SetName } from './omr/layout'

/**
 * สแกนกระดาษคำตอบลงคะแนน: เฉลย 1 ชุดต่อรายการคะแนน + คำตอบที่อ่านได้รายคน
 * เซิร์ฟเวอร์คิดคะแนนเองจากคำตอบเสมอ · แก้เฉลยแล้วคิดใหม่ได้โดยไม่ต้องสแกนซ้ำ
 */
export type NumKey = { answer: string; /** คลาดเคลื่อนได้ ± */ tol?: number }
/** เฉลยของข้อสอบชุด B ขึ้นไป (จำนวนข้อและคะแนนต่อข้อเท่ากับชุด A) */
export type SetKey = { mc: string[]; num: (NumKey | null)[]; work: number[] }
export type ScanKey = {
  /** จำนวนข้อต้องตรงกับกระดาษที่พิมพ์ (เลขข้อบนกระดาษขึ้นกับค่านี้) */
  parts: Parts
  /** ปรนัย: ตัวเลือกที่ถูก เช่น 'B' · 'BD' = ถูกทั้งสอง · ครบ 5 ตัว = ให้คะแนนทุกคน · '' = ไม่นับข้อนี้ */
  mc: string[]
  /** null = ไม่นับข้อนี้ */
  num: (NumKey | null)[]
  /** คะแนนเต็มต่อข้อของแสดงวิธีทำ (0 = ไม่นับข้อนี้) */
  work: number[]
  mcPoints: number
  numPoints: number
  /** ชุด B, C, D ตามลำดับ · ไม่มี = ข้อสอบชุดเดียว */
  sets?: SetKey[]
}

const ALL = CHOICES.join('')
/** ตัวเลขที่ฝนบนกระดาษได้: ไม่เกิน 5 ช่อง ลบอยู่ช่องแรก */
export const canBubble = (s: string) => s.length <= 5 && /^-?(\d+(\.\d+)?|\.\d+)(\/\d+)?$/.test(s) && parseAnswer(s) !== null
const points = z.number().min(0).max(100).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6)
const setFields = {
  mc: z.array(z.string().regex(/^A?B?C?D?E?$/)).max(MAX_PARTS.mc),
  num: z.array(z.object({ answer: z.string().max(5).refine(canBubble), tol: z.number().min(0).max(1e5).optional() }).nullable()).max(MAX_PARTS.num),
  // ทีละ 0.5 → วงละ 1 ใน 5 ของคะแนนเต็มเป็นทศนิยมไม่เกิน 1 ตำแหน่ง
  work: z.array(z.number().min(0).max(100).multipleOf(0.5)).max(MAX_PARTS.work),
}
export const scanKeySchema = z
  .object({
    parts: z.object({ mc: z.number().int().min(0).max(MAX_PARTS.mc), num: z.number().int().min(0).max(MAX_PARTS.num), work: z.number().int().min(0).max(MAX_PARTS.work) }),
    ...setFields,
    mcPoints: points,
    numPoints: points,
    sets: z.array(z.object(setFields)).min(1).max(SET_NAMES.length - 1).optional(),
  })
  .refine((k) => layoutOf(k.parts) !== null && [k, ...(k.sets ?? [])].every((s) => s.mc.length === k.parts.mc && s.num.length === k.parts.num && s.work.length === k.parts.work))
  .refine((k) => setNames(k).every((s) => totalOf(keyFor(k, s)) > 0))

/** ชุดที่มีเฉลยแล้ว เช่น ['A', 'B'] */
export const setNames = (k: ScanKey): SetName[] => SET_NAMES.slice(0, 1 + (k.sets?.length ?? 0))
/** เฉลยของชุดเดียว · ฟังก์ชันคิดคะแนนทุกตัวรับค่านี้ ไม่รับเฉลยรวมหลายชุด */
export function keyFor({ sets, ...a }: ScanKey, set: SetName): ScanKey {
  const s = set === 'A' ? null : sets?.[SET_NAMES.indexOf(set) - 1]
  return s ? { ...a, ...s } : a
}

export const questionCount = (p: Parts) => p.mc + p.num + p.work
export const sameParts = (a: Parts, b: Parts) => a.mc === b.mc && a.num === b.num && a.work === b.work
export const partsText = (p: Parts) => [p.mc && `ปรนัย ${p.mc}`, p.num && `อัตนัย ${p.num}`, p.work && `แสดงวิธีทำ ${p.work}`].filter(Boolean).join(' · ')

/** ข้อที่ (เลขบนกระดาษ) อยู่ส่วนไหน ลำดับที่เท่าไร */
export function slotOf(p: Parts, q: number): { kind: PartKind; i: number } {
  if (q <= p.mc) return { kind: 'mc', i: q - 1 }
  if (q <= p.mc + p.num) return { kind: 'num', i: q - p.mc - 1 }
  return { kind: 'work', i: q - p.mc - p.num - 1 }
}
/** คะแนนเต็มของข้อนี้ (0 = ไม่นับ) */
export function fullOf(k: ScanKey, q: number): number {
  const { kind, i } = slotOf(k.parts, q)
  if (kind === 'mc') return k.mc[i] ? k.mcPoints : 0
  if (kind === 'num') return k.num[i] ? k.numPoints : 0
  return k.work[i]
}
const round2 = (v: number) => Math.round(v * 100) / 100
export const totalOf = (k: ScanKey) => round2(Array.from({ length: questionCount(k.parts) }, (_, i) => fullOf(k, i + 1)).reduce((a, b) => a + b, 0))

/** วงคะแนนครู 0–5: เต็มเป็นจำนวนเต็มไม่เกิน 5 → วงละ 1 คะแนน · นอกนั้นวง 5 = เต็ม (เช่น เต็ม 2.5 → วงละ 0.5) */
export const workStep = (full: number) => (Number.isInteger(full) && full <= WORK_MAX ? 1 : full / WORK_MAX)
/** คะแนนของแต่ละวงที่ใช้ได้ */
export const workValues = (full: number) => Array.from({ length: WORK_MAX + 1 }, (_, k) => round2(k * workStep(full))).filter((v) => v <= full)

// ---------- คำตอบที่อ่านได้ ----------
export type AskWhy = 'faint' | 'double' | 'format' | 'empty'
/** ข้อที่ตัวอ่านไม่แน่ใจ ครูต้องตัดสิน · q = 0 คือทั้งแผ่นไม่ได้ฝนเลย · read = ที่ระบบเห็น */
export type Ask = { q: number; why: AskWhy; read: string }
export type SheetAnswers = { answers: string[]; asks: Ask[] }
const answerOk = (kind: PartKind, a: string) => a === '' || (kind === 'mc' ? /^[A-E]$/.test(a) : kind === 'num' ? canBubble(a) : /^[0-5]$/.test(a))
export const answersOk = (p: Parts, answers: string[]) => answers.length === questionCount(p) && answers.every((a, i) => answerOk(slotOf(p, i + 1).kind, a))
export const sheetInputSchema = z.object({
  answers: z.array(z.string().max(5)).max(130),
  asks: z.array(z.object({ q: z.number().int().min(0).max(130), why: z.enum(['faint', 'double', 'format', 'empty']), read: z.string().max(10) })).max(131),
  set: z.enum(SET_NAMES).default('A'),
  /** สแกนใหม่ (ไม่ใช่ครูแก้คำตอบ) → รูปเดิมไม่ใช่แผ่นนี้แล้ว */
  scanned: z.boolean().default(false),
  /** แทนคะแนนที่มีอยู่แล้ว (ครูกดยืนยัน) */
  overwrite: z.boolean().default(false),
})
export type SheetInput = z.infer<typeof sheetInputSchema>

export type Todo = { q: number; why: AskWhy | 'unmarked' | 'over'; read: string }
/** ข้อที่ครูต้องดูก่อนลงคะแนน (นับเฉพาะข้อที่มีเฉลย) · ช่องคะแนนครูที่ยังไม่ฝนไม่นับเป็น 0 เอง */
export function todoOf(k: ScanKey, s: SheetAnswers): Todo[] {
  const out: Todo[] = s.asks.filter((a) => a.q === 0 || fullOf(k, a.q) > 0)
  s.answers.forEach((a, i) => {
    const q = i + 1
    const full = fullOf(k, q)
    if (slotOf(k.parts, q).kind !== 'work' || !full || out.some((o) => o.q === q)) return
    if (a === '') out.push({ q, why: 'unmarked', read: '' })
    else if (round2(Number(a) * workStep(full)) > full) out.push({ q, why: 'over', read: a })
  })
  return out.sort((a, b) => a.q - b.q)
}
export const TODO_TEXT: Record<Todo['why'], string> = {
  faint: 'รอยจาง เล็ก หรือลบไม่สะอาด',
  double: 'ฝนมากกว่า 1 วง',
  format: 'ฝนตัวเลขไม่ครบหรือเว้นช่อง',
  empty: 'ไม่ได้ฝนเลยทั้งแผ่น',
  unmarked: 'ยังไม่ได้ฝนคะแนนครู',
  over: 'ฝนเกินคะแนนเต็ม',
}

/** ได้กี่คะแนนในข้อนี้ · null = ไม่นับ */
export function earnedAt(k: ScanKey, answers: string[], q: number): number | null {
  const full = fullOf(k, q)
  if (!full) return null
  const { kind, i } = slotOf(k.parts, q)
  const a = answers[q - 1] ?? ''
  if (kind === 'mc') return k.mc[i] === ALL || (a !== '' && k.mc[i].includes(a)) ? full : 0
  if (kind === 'work') return Math.min(full, round2(Number(a || 0) * workStep(full)))
  const want = parseAnswer(k.num[i]!.answer)
  const got = a ? parseAnswer(a) : null
  return want && got && sameAnswer(want, got, k.num[i]!.tol) ? full : 0
}
export const rawOf = (k: ScanKey, answers: string[]) => round2(answers.reduce((s, _, i) => s + (earnedAt(k, answers, i + 1) ?? 0), 0))
/** คะแนนในกระดาษ → คะแนนของรายการ (เทียบสัดส่วนเมื่อคะแนนเต็มไม่เท่ากัน) */
export const itemScore = (k: ScanKey, answers: string[], max: number) => round2((rawOf(k, answers) / totalOf(k)) * max)
export const sameScore = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 0.005)

export type ScanStudent = { id: string; zipgradeId: string; name: string; /** คะแนนสอบจริงในสมุดคะแนน (ไม่รวมโบนัส) */ score: number | null; absent: boolean }
/** applied = คะแนนล่าสุดที่การสแกนลงให้ (null = ยังไม่ได้ลง) */
export type ScanSheet = SheetAnswers & { studentId: string; set: SetName; applied: number | null; /** รูปกระดาษ (ลบเองเมื่อครบกำหนด) */ photo: string | null }
/** เก็บรูปกระดาษไว้กี่วันหลังสแกน */
export const SHEET_PHOTO_DAYS = 30
/** นักเรียนดูผลรายข้อ: off = ไม่เห็น · marks = เห็นถูก/ผิด · answers = เห็นเฉลยด้วย */
export const SHARE_LEVELS = ['off', 'marks', 'answers'] as const
export type ShareLevel = (typeof SHARE_LEVELS)[number]
export const shareSchema = z.object({ share: z.enum(SHARE_LEVELS) })
export type ScanBook = {
  item: { id: string; title: string; maxScore: number; published: boolean }
  class: { id: string; name: string }
  key: ScanKey | null
  share: ShareLevel
  students: ScanStudent[]
  sheets: ScanSheet[]
  /** รายการอื่นที่มีเฉลยแล้ว (ใช้เฉลยเดียวกันได้) */
  others: { id: string; title: string; className: string }[]
}
export type SheetSaved = { sheet: ScanSheet; student: { score: number | null; absent: boolean } }

/** none = ยังไม่สแกน · todo = รอครูดู · differs = คะแนนในสมุดไม่ตรงกับกระดาษ (ไม่ทับให้เอง) · done = ลงคะแนนแล้ว */
export type SheetState = { kind: 'none' } | { kind: 'todo'; todo: Todo[] } | { kind: 'differs'; paper: number } | { kind: 'done'; paper: number }
export function stateOf(k: ScanKey, max: number, st: { score: number | null; absent: boolean }, s: SheetAnswers | undefined): SheetState {
  if (!s) return { kind: 'none' }
  const todo = todoOf(k, s)
  if (todo.length) return { kind: 'todo', todo }
  const paper = itemScore(k, s.answers, max)
  return { kind: !st.absent && sameScore(paper, st.score) ? 'done' : 'differs', paper }
}
/** ลงคะแนนเองได้ไหม: ยังไม่มีคะแนน หรือคะแนนที่มีมาจากการสแกนครั้งก่อน (ครูยังไม่ได้แก้เอง) */
export const mayWrite = (st: { score: number | null; absent: boolean }, applied: number | null, next: number) =>
  !st.absent && (st.score === null || sameScore(st.score, next) || (applied !== null && sameScore(st.score, applied)))

/** "ABCDE", "a b c", "กขคง", "1 2 3" → ['A','B',…] · null = มีอักขระที่ไม่รู้จัก */
export function parseKeyText(text: string): string[] | null {
  const out: string[] = []
  for (const ch of text.replace(/[\s,.;:|-]+/g, '')) {
    const i = Math.max('ABCDE'.indexOf(ch.toUpperCase()), 'กขคงจ'.indexOf(ch), '12345'.indexOf(ch))
    if (i < 0) return null
    out.push(CHOICES[i])
  }
  return out
}

/** เฉลยข้อ q เป็นข้อความ ('' = ไม่มีเฉลยให้เทียบ เช่น แสดงวิธีทำ) */
export function keyTextOf(k: ScanKey, q: number): string {
  const { kind, i } = slotOf(k.parts, q)
  if (kind === 'mc') return k.mc[i] === ALL ? 'ให้ทุกคน' : k.mc[i].split('').join(' หรือ ')
  return kind === 'num' ? (k.num[i]?.answer ?? '').replace('-', '−') : ''
}

// ---------- นักเรียนดูผลรายข้อของตัวเอง ----------
/** got = null → ข้อนี้ไม่นับคะแนน · key = null → ครูไม่ได้เปิดเฉลย */
export type PaperRow = { q: number; kind: PartKind; mine: string; got: number | null; full: number; key: string | null }
export type StudentPaper = { title: string; set: SetName | null; raw: number; total: number; photo: string | null; rows: PaperRow[] }
export function paperOf(key: ScanKey, s: { answers: string[]; set: SetName }, share: Exclude<ShareLevel, 'off'>): Pick<StudentPaper, 'set' | 'raw' | 'total' | 'rows'> {
  const k = keyFor(key, s.set)
  return {
    set: key.sets ? s.set : null,
    raw: rawOf(k, s.answers),
    total: totalOf(k),
    rows: s.answers.map((mine, i) => {
      const q = i + 1
      return { q, kind: slotOf(k.parts, q).kind, mine, got: earnedAt(k, s.answers, q), full: fullOf(k, q), key: share === 'answers' ? keyTextOf(k, q) : null }
    }),
  }
}
