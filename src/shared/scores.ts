import { z } from 'zod'
import { dateSchema } from './attendance'

export const SCORE_CATEGORIES = ['quiz', 'midterm', 'final', 'other'] as const
export type ScoreCategory = (typeof SCORE_CATEGORIES)[number]
export const CATEGORY_LABEL: Record<ScoreCategory, string> = { quiz: 'สอบย่อย', midterm: 'กลางภาค', final: 'ปลายภาค', other: 'อื่น ๆ' }

/** ทศนิยมไม่เกิน 2 ตำแหน่ง (เผื่อ error ของ floating point) */
const twoDecimals = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6

export const scoreItemInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(SCORE_CATEGORIES),
  maxScore: z.number().positive().max(1000).refine(twoDecimals),
  takenOn: dateSchema,
  /** สอบย้อนหลังได้ภายในกี่วันหลังวันสอบ (0 = ไม่เปิด) */
  makeupDays: z.number().int().min(0).max(120).default(14),
  /** ชุดข้อสอบสอบย้อนหลัง · ไม่ส่ง = คงเดิม · null = ไม่ระบุ */
  examSetId: z.string().min(1).max(40).nullable().optional(),
})
export type ScoreItemInput = z.infer<typeof scoreItemInputSchema>

export const createScoreItemsSchema = scoreItemInputSchema.extend({ classIds: z.array(z.string()).min(1).max(50) })
export const publishInputSchema = z.object({ published: z.boolean() })

export const scoreInputSchema = z.object({
  score: z.number().nullable(),
  absent: z.boolean(),
  note: z.string().max(500),
})
export type ScoreInput = z.infer<typeof scoreInputSchema>

export function validScore(v: number, max: number): boolean {
  return Number.isFinite(v) && v >= 0 && v <= max && twoDecimals(v)
}

/** แปลงข้อความในช่องกรอก: ว่าง = ยังไม่กรอก; รับคอมมาเป็นจุดทศนิยม */
export function parseScore(text: string, max: number): { ok: true; value: number | null } | { ok: false } {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  // "1,000" คือคั่นหลักพัน ไม่ใช่ทศนิยม — ไม่เดา ให้ครูแก้
  if (/,\d{3}$/.test(trimmed)) return { ok: false }
  const t = trimmed.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false }
  const v = Number(t)
  return validScore(v, max) ? { ok: true, value: v } : { ok: false }
}

/** ข้อความที่วางจาก Excel/Google Sheets → ค่าต่อบรรทัด (คอลัมน์แรก) เรียงตามลำดับรายชื่อ */
export function parsePastedColumn(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines.map((l) => l.split('\t')[0].trim())
}

export function scoreStats(values: (number | null)[]): { filled: number; avg: number | null; max: number | null; min: number | null } {
  const v = values.filter((x): x is number => x !== null)
  if (v.length === 0) return { filled: 0, avg: null, max: null, min: null }
  return { filled: v.length, avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100, max: Math.max(...v), min: Math.min(...v) }
}

export type ScoreItemSummary = {
  id: string
  title: string
  category: ScoreCategory
  maxScore: number
  takenOn: string
  published: boolean
  filled: number
  total: number
}

export type ScoreRow = {
  id: string
  zipgradeId: string
  title: string | null
  firstName: string
  lastName: string
  score: number | null
  absent: boolean
  note: string
  /** โบนัสพัฒนาการที่รวมอยู่ใน score */
  bonus: number
}

export type ScoreSheet = {
  item: { id: string; classId: string; title: string; category: ScoreCategory; maxScore: number; takenOn: string; published: boolean; makeupDays: number; examSetId: string | null; improvementBonus: boolean }
  class: { id: string; name: string }
  students: ScoreRow[]
  /** โบนัสพัฒนาการรายคน (เมื่อเปิดไว้) · คนที่ไม่มีครั้งก่อนจะไม่อยู่ในนี้ */
  bonusInfo?: Record<string, BonusInfo>
}

/** หมายเหตุเป็นของครูเท่านั้น ไม่ส่งให้นักเรียน */
export type StudentScore = { id: string; title: string; category: ScoreCategory; maxScore: number; takenOn: string; score: number | null; absent: boolean; bonus: number; /** มีผลรายข้อจากกระดาษคำตอบให้ดู */ paper: boolean }

export type ScoreBook = {
  items: { id: string; title: string; maxScore: number; takenOn: string }[]
  cells: Record<string, Record<string, { score: number | null; absent: boolean }>>
}

// ---------- โบนัสพัฒนาการ ----------
/** กติกา: ได้ 25% ของส่วนที่ขึ้น (จุด %) · ต้องขึ้นอย่างน้อย 10 จุด % · สูงสุด 10% ของคะแนนเต็ม · ได้ ≥ 80% ทั้งสองครั้ง (รักษาระดับ) ได้ 5% · ปัดลงทีละ 0.5 · รวมไม่เกินคะแนนเต็ม */
export const IMPROVEMENT_BONUS = { share: 0.25, minGain: 10, capPct: 10, keepPct: 80, keepBonusPct: 5 } as const
export function improvementBonus(prevPct: number | null, raw: number, max: number): number {
  if (prevPct === null || max <= 0) return 0
  const nowPct = (raw / max) * 100
  const gain = nowPct - prevPct
  const B = IMPROVEMENT_BONUS
  let pct = gain >= B.minGain ? Math.min(B.capPct, gain * B.share) : 0
  if (prevPct >= B.keepPct && nowPct >= B.keepPct) pct = Math.max(pct, B.keepBonusPct)
  const pts = Math.floor(((pct / 100) * max + 1e-9) * 2) / 2
  return Math.max(0, Math.min(pts, max - raw))
}
/** ข้อมูลโบนัสต่อคน (หน้ากรอกคะแนนของครู) */
export type BonusInfo = { prevTitle: string; prevPct: number; nowPct: number; bonus: number }

export type TopScorer = { rank: number; name: string; score: number }
const MEDAL = ['🥇', '🥈', '🥉']

/** อันดับคะแนนสูงสุด (เท่ากัน = อันดับเดียวกัน แบบ 1,2,2,4) · ไม่นับขาดสอบ/ยังไม่กรอก · คืนทุกคนที่อันดับ ≤ n */
export function topScorers(rows: ScoreRow[], n = 3): TopScorer[] {
  const sorted = rows
    .filter((r): r is ScoreRow & { score: number } => !r.absent && r.score !== null)
    .map((r) => ({ name: `${r.title ?? ''}${r.firstName} ${r.lastName}`.trim(), score: r.score }))
    .sort((a, b) => b.score - a.score)
  return sorted.map((x) => ({ ...x, rank: sorted.findIndex((y) => y.score === x.score) + 1 })).filter((x) => x.rank <= n)
}

/** ข้อความพร้อมแชร์ (LINE/Facebook) */
export function topScorersText(top: TopScorer[], info: { title: string; className: string; maxScore: number }): string {
  return [`🏆 3 อันดับแรก · ${info.title}`, `${info.className} · คะแนนเต็ม ${info.maxScore}`, ...top.map((t) => `${MEDAL[t.rank - 1]} ${t.name} — ${t.score}`)].join('\n')
}
