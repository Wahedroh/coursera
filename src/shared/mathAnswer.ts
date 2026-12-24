/**
 * คำตอบแบบเติม (ตัวเลข/เวกเตอร์): อ่านที่นักเรียนพิมพ์หรือที่ครูวางเป็น LaTeX แล้วเทียบด้วย "ค่า"
 * รองรับ + − × ÷ เศษส่วน ราก ยกกำลัง π วงเล็บ และเวกเตอร์ (3, 4) — ไม่ใช้ eval
 */
type Node =
  | { t: 'num'; s: string }
  | { t: 'pi' }
  | { t: 'neg'; a: Node }
  | { t: 'sqrt'; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node }

/** คำตอบที่อ่านได้: ตัวเลข = 1 ค่า · เวกเตอร์/คู่อันดับ = หลายค่า */
export type MathAnswer = { parts: { node: Node; value: number }[]; tuple: boolean }
export type FillKey = {
  answer: string
  /** หน่วยที่แสดงให้ในช่องคำตอบ (นักเรียนไม่ต้องพิมพ์) */
  unit?: string
  /** คลาดเคลื่อนได้ ± · ไม่ใส่ = ค่าเท่ากัน หรือปัดทศนิยมถูกตั้งแต่ 2 ตำแหน่ง */
  tol?: number
  /** ต้องคิดเป็นตัวเลขแล้ว: รับเฉพาะตัวเลข/เศษส่วน ไม่รับ 2^5 หรือ 3+4 */
  plain?: boolean
}
export const FILL_TEXT_MAX = 80

const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }

function normalize(text: string): string {
  return text
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/\\begin\{[bpv]?matrix\}([\s\S]*?)\\end\{[bpv]?matrix\}/g, (_, x: string) => `(${x.trim().replace(/\\\\\s*$/, '').replace(/\\\\|&/g, ',')})`)
    .replace(/\$|\\left|\\right|\\displaystyle/g, '')
    .replace(/\\[,;:! ]|~/g, ' ')
    .replace(/[−–—]/g, '-')
    .replace(/\\times|\\cdot|[×·⋅]/g, '*')
    .replace(/\\div|÷/g, '/')
    .replace(/\\pi(?![a-zA-Z])/g, 'π')
    .replace(/\\[dt]?frac(?![a-zA-Z])/g, 'F')
    .replace(/\\sqrt(?![a-zA-Z])|sqrt/g, '√')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (s) => `^(${[...s].map((c) => SUP[c]).join('')})`)
    .replace(/[{[<⟨]/g, '(')
    .replace(/[}\]>⟩]/g, ')')
    .trim()
}

class Unreadable extends Error {}

class Parser {
  private pos = 0
  private tokens: string[]
  constructor(text: string) {
    this.tokens = []
    const re = /\s*(\d+(?:\.\d+)?|\.\d+|[-+*/^()√πF])/y
    let last = 0
    const s = text.trimEnd()
    while (last < s.length) {
      re.lastIndex = last
      const m = re.exec(s)
      if (!m) throw new Unreadable()
      this.tokens.push(m[1])
      last = re.lastIndex
    }
  }
  parse(): Node {
    const n = this.expr()
    if (this.pos < this.tokens.length) throw new Unreadable()
    return n
  }
  private peek = () => this.tokens[this.pos]
  private take(t: string) {
    if (this.tokens[this.pos] !== t) return false
    this.pos++
    return true
  }
  private expr(): Node {
    let a = this.term()
    for (;;) {
      if (this.take('+')) a = { t: 'bin', op: '+', a, b: this.term() }
      else if (this.take('-')) a = { t: 'bin', op: '-', a, b: this.term() }
      else return a
    }
  }
  private term(): Node {
    let a = this.factor()
    for (;;) {
      if (this.take('*')) a = { t: 'bin', op: '*', a, b: this.factor() }
      else if (this.take('/')) a = { t: 'bin', op: '/', a, b: this.factor() }
      // คูณแบบไม่เขียนเครื่องหมาย: 2√3 · 2π · 2(3) — แต่ "3 1/2" (จำนวนคละ) กำกวม ไม่รับ
      else if (['(', '√', 'π', 'F'].includes(this.peek())) a = { t: 'bin', op: '*', a, b: this.power() }
      else return a
    }
  }
  private factor(): Node {
    if (this.take('-')) return { t: 'neg', a: this.factor() }
    if (this.take('+')) return this.factor()
    return this.power()
  }
  private power(): Node {
    const a = this.atom()
    return this.take('^') ? { t: 'bin', op: '^', a, b: this.factor() } : a
  }
  private group(): Node {
    if (!this.take('(')) throw new Unreadable()
    const n = this.expr()
    if (!this.take(')')) throw new Unreadable()
    return n
  }
  private atom(): Node {
    const t = this.peek()
    if (t === '(') return this.group()
    if (this.take('√')) return { t: 'sqrt', a: this.atom() }
    if (this.take('π')) return { t: 'pi' }
    if (this.take('F')) return { t: 'bin', op: '/', a: this.group(), b: this.group() }
    if (t !== undefined && /^[\d.]/.test(t)) {
      this.pos++
      return { t: 'num', s: t }
    }
    throw new Unreadable()
  }
}

function valueOf(n: Node): number {
  switch (n.t) {
    case 'num':
      return Number(n.s)
    case 'pi':
      return Math.PI
    case 'neg':
      return -valueOf(n.a)
    case 'sqrt':
      return Math.sqrt(valueOf(n.a))
    case 'bin': {
      const [a, b] = [valueOf(n.a), valueOf(n.b)]
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : a ** b
    }
  }
}

/** แยกด้วยจุลภาคที่อยู่นอกวงเล็บ */
function splitTop(s: string): string[] {
  const out = ['']
  let depth = 0
  for (const c of s) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === ',' && depth === 0) out.push('')
    else out[out.length - 1] += c
  }
  return out
}
/** วงเล็บเปิดตัวแรกคู่กับวงเล็บปิดตัวสุดท้าย */
function wrapped(s: string): boolean {
  if (!s.startsWith('(') || !s.endsWith(')')) return false
  let depth = 0
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++
    if (s[i] === ')' && --depth === 0) return i === s.length - 1
  }
  return false
}

/** อ่านคำตอบ · null = อ่านไม่ออก */
export function parseAnswer(text: string): MathAnswer | null {
  if (text.length > FILL_TEXT_MAX * 2) return null
  let s = normalize(text)
  // "x = 5" → 5
  const eq = s.lastIndexOf('=')
  if (eq >= 0) s = s.slice(eq + 1).trim()
  // 1,200 = หนึ่งพันสองร้อย
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '')
  const inner = wrapped(s) ? s.slice(1, -1) : s
  const pieces = splitTop(inner)
  const tuple = pieces.length > 1
  if (pieces.length > 4) return null
  try {
    const parts = (tuple ? pieces : [s]).map((p) => {
      const node = new Parser(p).parse()
      return { node, value: valueOf(node) }
    })
    return parts.every((p) => Number.isFinite(p.value)) ? { parts, tuple } : null
  } catch (e) {
    if (e instanceof Unreadable) return null
    throw e
  }
}

const isNumber = (n: Node): boolean => n.t === 'num' || (n.t === 'neg' && n.a.t === 'num')
/** เป็นตัวเลขสำเร็จแล้ว (จำนวน หรือเศษส่วนของจำนวน) */
export const isPlain = (a: MathAnswer) =>
  a.parts.every(({ node }) => {
    const n = node.t === 'neg' ? node.a : node
    return isNumber(node) || (n.t === 'bin' && n.op === '/' && isNumber(n.a) && isNumber(n.b))
  })

/** นักเรียนตอบเป็นทศนิยมที่ปัดถูก (อย่างน้อย 2 ตำแหน่ง และมีเลขนัยสำคัญ 2 ตัว) เช่น √2 → 1.41 */
function roundedRight(key: number, node: Node, value: number): boolean {
  const raw = node.t === 'num' ? node.s : node.t === 'neg' && node.a.t === 'num' ? node.a.s : null
  const dec = raw?.split('.')[1]?.length ?? 0
  if (!raw || dec < 2 || raw.replace('.', '').replace(/^0+/, '').length < 2) return false
  return Math.abs(value - key) <= 0.5 * 10 ** -dec * (1 + 1e-6)
}

export function sameAnswer(key: MathAnswer, got: MathAnswer, tol?: number): boolean {
  if (key.parts.length !== got.parts.length) return false
  return key.parts.every((k, i) => {
    const g = got.parts[i]
    const diff = Math.abs(g.value - k.value)
    if (tol !== undefined) return diff <= tol + 1e-9 * Math.max(Math.abs(k.value), tol)
    return diff <= 1e-6 * Math.abs(k.value) || (k.value === 0 && diff < 1e-9) || roundedRight(k.value, g.node, g.value)
  })
}

/** เติมวงเล็บปิดที่ลืม (แป้น √ ใส่ "√(" ให้) — ใช้ฝั่งหน้าเว็บก่อนส่ง */
export function closeParens(text: string): string {
  const open = [...text].reduce((n, c) => (c === '(' ? n + 1 : c === ')' ? n - 1 : n), 0)
  return open > 0 ? text + ')'.repeat(open) : text
}

/** ตัดหน่วยท้ายคำตอบ (นักเรียนพิมพ์ "9 J" ทั้งที่มีหน่วยให้แล้ว) */
const stripUnit = (text: string, unit?: string) => {
  const u = unit?.replace(/\$/g, '').trim()
  const t = text.trim()
  return u && t.endsWith(u) ? t.slice(0, -u.length) : t
}

export type FillCheck = { ok: true; correct: boolean } | { ok: false; reason: 'unreadable' | 'not_plain' }
export function checkFill(key: FillKey, text: string): FillCheck {
  const got = parseAnswer(stripUnit(text, key.unit))
  if (!got) return { ok: false, reason: 'unreadable' }
  if (key.plain && !isPlain(got)) return { ok: false, reason: 'not_plain' }
  const want = parseAnswer(key.answer)
  return { ok: true, correct: !!want && sameAnswer(want, got, key.tol) }
}
export const FILL_ERROR = {
  unreadable: 'อ่านคำตอบไม่ออก ลองดูวงเล็บหรือเครื่องหมายอีกครั้ง',
  not_plain: 'ข้อนี้ต้องคิดให้เป็นตัวเลขก่อน (ตอบเป็นจำนวนหรือเศษส่วน)',
} as const

/** แยก "9 J" → คำตอบ 9 หน่วย J (ใช้ตอนครูวางข้อสอบ) · null = ไม่ใช่ตัวเลข */
export function splitAnswerUnit(text: string): { answer: string; unit?: string } | null {
  const t = text.trim().replace(/[.。]$/, '')
  if (!t) return null
  if (parseAnswer(t)) return { answer: t }
  for (let i = t.length - 1; i > 0; i--) {
    const rest = t.slice(i).trim()
    if (rest.length > 40) break
    if (!/^[$\\]?[a-zA-Zก-๙°%Ωµμ]/.test(rest) || /^(\\pi|\\times|\\cdot)/.test(rest)) continue
    // ตัดกลางคำสั่ง LaTeX/หน่วยไม่ได้ — ต้องเป็นจุดที่ข้างหน้าเป็นเลข/วงเล็บปิด/ช่องว่าง
    if (!/[\d)}\s]$/.test(t.slice(0, i))) continue
    const answer = t.slice(0, i).trim()
    if (parseAnswer(answer)) return { answer, unit: rest }
  }
  return null
}

// ---------- แสดงผล ----------
const prec = (n: Node): number => (n.t === 'bin' ? (n.op === '+' || n.op === '-' ? 1 : n.op === '*' ? 2 : 4) : n.t === 'neg' ? 1 : 5)
function latex(n: Node): string {
  const wrap = (x: Node, min: number) => (prec(x) < min ? `\\left(${latex(x)}\\right)` : latex(x))
  switch (n.t) {
    case 'num':
      return n.s
    case 'pi':
      return '\\pi'
    case 'neg':
      return `-${wrap(n.a, 2)}`
    case 'sqrt':
      return `\\sqrt{${latex(n.a)}}`
    case 'bin':
      if (n.op === '/') return `\\frac{${latex(n.a)}}{${latex(n.b)}}`
      if (n.op === '^') return `${n.a.t === 'num' || n.a.t === 'pi' ? latex(n.a) : `\\left(${latex(n.a)}\\right)`}^{${latex(n.b)}}`
      if (n.op === '*') return /^[\d.]/.test(wrap(n.b, 2)) || (n.b.t === 'bin' && n.b.op === '/') ? `${wrap(n.a, 2)}\\times ${wrap(n.b, 2)}` : `${wrap(n.a, 2)}${wrap(n.b, 2)}`
      return `${latex(n.a)}${n.op}${wrap(n.b, 2)}`
  }
}
/** สูตรสำหรับ MathText ($...$) · อ่านไม่ออก = ข้อความเดิม */
export function prettyAnswer(text: string): string {
  const a = parseAnswer(text)
  if (!a) return text
  // ตัวเลขล้วนไม่ต้องใช้สูตร
  const only = a.parts[0].node
  if (!a.tuple && isNumber(only)) return latex(only).replace('-', '−')
  const xs = a.parts.map((p) => latex(p.node))
  return a.tuple ? `$\\left(${xs.join(',\\,')}\\right)$` : `$${xs[0]}$`
}
/** หน่วยสำหรับ MathText: "m/s^2" → สูตรตัวตรง */
export const prettyUnit = (unit: string) => (unit.includes('$') ? unit : /[\^\\]/.test(unit) ? `$\\mathrm{${unit}}$` : unit)
/** ค่าเดียวกัน = คีย์เดียวกัน (รวมคำตอบผิดที่ซ้ำกัน) */
export function answerKeyOf(text: string, unit?: string): string {
  const a = parseAnswer(stripUnit(text, unit))
  return a ? a.parts.map((p) => Number(p.value.toPrecision(6))).join(',') : text.trim()
}
