/**
 * แยกข้อสอบปรนัยจากข้อความที่ครูวาง (Word / Google Docs / ข้อความจาก Claude)
 * - ขึ้นข้อใหม่: `1.` `1)` `ข้อ 1` · ถ้าทั้งชุดไม่มีเลขข้อ ใช้บรรทัดว่างคั่นข้อ
 * - ตัวเลือก: `ก.` `ข)` `(ค)` `A.` `b)` · หลายตัวเลือกในบรรทัดเดียวได้ (ต้องเรียงตัวอักษร)
 * - เฉลย: `*` ท้ายตัวเลือก · บรรทัด `เฉลย ข` / `ตอบ ข` / `Answer: C` ใต้ข้อ · ตารางเฉลยท้ายชุด `เฉลย 1.ข 2.ค`
 */
import { splitAnswerUnit } from './mathAnswer'
import { CHOICE_TEXT_MAX, Q_TEXT_MAX } from './videos'

export type ParsedQuestion = {
  /** เลขข้อตามที่พิมพ์ (ถ้ามี) */
  no: number | null
  q: string
  choices: string[]
  /** null = หาเฉลยไม่เจอ */
  answer: number | null
  /** ข้อเติมคำตอบ (ไม่มีตัวเลือก มีบรรทัด "ตอบ 9 J") — เฉพาะชุดที่รองรับ */
  fill?: { answer: string; unit?: string }
  /** ปัญหาที่ครูต้องแก้ก่อนเพิ่ม (ไม่รวมเรื่องเฉลย — ขึ้นกับว่าชุดนั้นต้องมีเฉลยไหม) */
  problems: string[]
}

export const PASTE_LIMITS = { maxChoices: 4, q: Q_TEXT_MAX, choice: CHOICE_TEXT_MAX }

const TH = ['ก', 'ข', 'ค', 'ง', 'จ']
const EN = ['A', 'B', 'C', 'D', 'E']
const letterIndex = (l: string) => {
  const i = TH.indexOf(l)
  return i >= 0 ? i : EN.indexOf(l.toUpperCase())
}

const Q_START = /^(?:ข้อ(?:ที่)?\s*(\d{1,3})\s*[.):]?|(\d{1,3})\s*[.)](?!\d))\s*(.*)$/
/** ตัวเลือกที่ต้นบรรทัด: ก. ข) (ค) A. b) */
const CHOICE_START = /^\(?([ก-จ]|[A-Ea-e])\s*[.)]\s*(.*)$/
const ANSWER_LINE = /^(?:เฉลย|ตอบ|คำตอบ|answer|ans|key)\s*(?:คือ)?\s*[:：.=]?\s*(?:ข้อ\s*)?\(?([ก-จ]|[A-Ea-e])\)?\s*[.)]?\s*(?:\s.*)?$/i
const FILL_LINE = /^(?:เฉลย|ตอบ|คำตอบ|answer|ans|key)\s*(?:คือ)?\s*[:：.=]?\s*(\S.*)$/i
const KEY_HEADER = /^(?:เฉลย|คำตอบ|answers?|answer key|key)\s*[:：]?\s*$/i
const KEY_PAIR = /(\d{1,3})\s*[.)\-:=]?\s*\(?([ก-จ]|[A-Ea-e])\)?(?![ก-๙A-Za-z])/g
const CORRECT_MARK = /\s*(?:\*+|✓|✔|✅|\(ถูก\))\s*$/

function clean(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ')
    .split('\n')
    .filter((l) => !/^\s*```/.test(l))
    .map((l) => l.replace(/\*\*(.*?)\*\*/g, '$1').replace(/^\s*[-•]\s+(?=\S)/, '').trim())
}

/** แยกบรรทัดตัวเลือก: คืนตัวเลือกที่เจอ (เริ่มที่ตัวอักษรลำดับ `next`) หรือ null ถ้าบรรทัดนี้ไม่ใช่ตัวเลือก */
function splitChoices(line: string, next: number): { idx: number; text: string }[] | null {
  const m = CHOICE_START.exec(line)
  if (!m) return null
  const first = letterIndex(m[1])
  // ตัวพิมพ์เล็ก a–e ต้องเป็นตัวที่คาดไว้พอดี (กันคำอย่าง "a. ..." ในโจทย์ภาษาอังกฤษ)
  if (/[a-e]/.test(m[1]) && first !== next) return null
  if (first !== next && first !== 0) return null
  const out: { idx: number; text: string }[] = []
  let idx = first
  let rest = m[2]
  for (;;) {
    const want = idx + 1
    if (want >= 5) break
    const letters = `${TH[want]}|${EN[want]}|${EN[want].toLowerCase()}`
    const re = new RegExp(`\\s+\\(?(?:${letters})\\s*[.)]\\s+`)
    const n = re.exec(rest)
    if (!n) break
    out.push({ idx, text: rest.slice(0, n.index) })
    rest = rest.slice(n.index + n[0].length)
    idx = want
  }
  out.push({ idx, text: rest })
  return out
}

type Draft = { no: number | null; stem: string[]; choices: string[]; answer: number | null; fill?: { answer: string; unit?: string } }

/** allowFill = ข้อที่ไม่มีตัวเลือกแต่มีคำตอบเป็นตัวเลข ถือเป็นข้อเติมคำตอบ */
export function parseQuestions(text: string, allowFill = false): ParsedQuestion[] {
  const lines = clean(text)
  const numbered = lines.some((l) => Q_START.test(l))
  const out: Draft[] = []
  const key = new Map<number, number>()
  let cur = null as Draft | null
  let inKey = false
  const start = (no: number | null, stem: string) => {
    cur = { no, stem: stem ? [stem] : [], choices: [], answer: null }
    out.push(cur)
  }

  for (const line of lines) {
    if (!line) {
      if (!numbered) cur = null
      continue
    }
    if (KEY_HEADER.test(line)) {
      inKey = true
      continue
    }
    const open = cur as Draft | null
    const fill = allowFill && open?.stem.length && !open.choices.length ? FILL_LINE.exec(line) : null
    // "เฉลย 1 ข 2 ค" = ตารางเฉลยของทั้งชุด ไม่ใช่คำตอบของข้อนี้
    const filled = fill && !(KEY_PAIR_ONLY(fill[1]) && [...fill[1].matchAll(KEY_PAIR)].length > 1) ? splitAnswerUnit(fill[1]) : null
    if (open && filled) {
      open.fill = filled
      continue
    }
    // ตารางเฉลย: "เฉลย 1.ข 2.ค" หรือบรรทัดคู่เลข-ตัวอักษรหลังหัวข้อเฉลย
    const keyLine = /^(?:เฉลย|คำตอบ|answers?|answer key|key)\s*[:：]?\s*(.*)$/i.exec(line)
    if ((keyLine && /\d/.test(keyLine[1])) || (inKey && KEY_PAIR_ONLY(line))) {
      for (const p of (keyLine && /\d/.test(keyLine[1]) ? keyLine[1] : line).matchAll(KEY_PAIR)) key.set(Number(p[1]), letterIndex(p[2]))
      inKey = true
      continue
    }
    inKey = false
    const c = cur as Draft | null
    const ans = ANSWER_LINE.exec(line)
    if (ans && c) {
      c.answer = letterIndex(ans[1])
      continue
    }
    const qs = numbered ? Q_START.exec(line) : null
    if (qs) {
      start(Number(qs[1] ?? qs[2]), qs[3].trim())
      continue
    }
    const ch = splitChoices(line, c?.choices.length ?? 0)
    if (ch && c && (c.stem.length > 0 || c.choices.length > 0)) {
      for (const { idx, text: t } of ch) {
        let body = t.trim()
        if (CORRECT_MARK.test(body) || /^\*\s*/.test(body)) {
          c.answer = idx
          body = body.replace(CORRECT_MARK, '').replace(/^\*\s*/, '').trim()
        }
        c.choices[idx] = body
      }
      continue
    }
    if (!c) {
      // ข้อความนำหน้าเลขข้อแรก (เช่น "นี่คือข้อสอบ 11 ข้อ") — ข้าม · ไม่มีเลขข้อ = บรรทัดแรกของข้อใหม่
      if (!numbered) start(null, line)
      continue
    }
    if (c.choices.length) c.choices[c.choices.length - 1] = `${c.choices[c.choices.length - 1]} ${line}`.trim()
    else c.stem.push(line)
  }

  return out.map((d, i) => {
    const no = d.no ?? i + 1
    const choices = Array.from({ length: d.choices.length }, (_, k) => d.choices[k] ?? '')
    const answer = d.answer ?? key.get(no) ?? null
    const q = d.stem.join(' ').replace(/\s+/g, ' ').trim()
    const problems: string[] = []
    if (!q) problems.push('ไม่มีโจทย์')
    const fill = choices.length === 0 ? d.fill : undefined
    if (!fill && choices.length < 2) problems.push(allowFill && !choices.length ? 'ไม่มีตัวเลือก (ถ้าเป็นข้อเติมคำตอบ ใส่บรรทัด เช่น "ตอบ 9 J")' : 'ตัวเลือกไม่ถึง 2 ข้อ')
    if (choices.length > PASTE_LIMITS.maxChoices) problems.push(`ตัวเลือกเกิน ${PASTE_LIMITS.maxChoices} ข้อ`)
    if (choices.some((x) => !x)) problems.push('มีตัวเลือกว่าง (ตัวอักษรข้าม)')
    if (q.length > PASTE_LIMITS.q) problems.push(`โจทย์ยาวเกิน ${PASTE_LIMITS.q} ตัวอักษร`)
    if (choices.some((x) => x.length > PASTE_LIMITS.choice)) problems.push(`ตัวเลือกยาวเกิน ${PASTE_LIMITS.choice} ตัวอักษร`)
    return { no: d.no, q, choices, answer: answer !== null && answer < choices.length ? answer : null, ...(fill ? { fill } : {}), problems }
  })
}

/** บรรทัดที่มีแต่คู่ "เลข-ตัวอักษร" เช่น "1. B" หรือ "1.ข 2.ค 3.ก" */
function KEY_PAIR_ONLY(line: string): boolean {
  return line.replace(KEY_PAIR, '').replace(/[\s,;|/]/g, '') === ''
}
