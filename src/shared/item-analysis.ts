import Papa from 'papaparse'
import { canonicalZipgradeId } from './zipgrade'

/**
 * วิเคราะห์ข้อสอบรายข้อจากไฟล์ export ของ ZipGrade ที่มีคำตอบรายข้อ
 * (คอลัมน์ Stu1 / PriKey1 / Points1 / Mark1, Stu2 … — "Full export" ของแบบทดสอบ)
 * คำนวณในเครื่องครูทั้งหมด ไม่ส่งคำตอบรายคนขึ้นเซิร์ฟเวอร์
 */
export type ItemSheetRow = { zipgradeId: string; answers: string[]; correct: boolean[] }
export type ItemSheet = { questions: number; keys: string[]; rows: ItemSheetRow[] }
export type ItemFlag = 'hard' | 'easy' | 'low-r' | 'check-key' | 'unused'
export type ItemStat = {
  q: number
  key: string
  /** สัดส่วนคนตอบถูก (ความยาก) */
  p: number
  /** อำนาจจำแนก = p กลุ่มสูง − p กลุ่มต่ำ (27%) */
  r: number
  /** จำนวนคนเลือกแต่ละตัวเลือก ('' = ไม่ตอบ) */
  choices: Record<string, number>
  /** ตัวลวงที่ถูกเลือกมากที่สุด */
  topWrong: string | null
  unused: string[]
  flags: ItemFlag[]
}
export type ItemAnalysis = { n: number; groupSize: number; options: string[]; items: ItemStat[] }

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s_-]+/g, '')
const ID_COLS = ['zipgradeid', 'studentid', 'externalid', 'id', 'รหัสนักเรียน']
const clean = (v: string | undefined) => (v ?? '').trim().toUpperCase()

/** null = ไฟล์ไม่มีคำตอบรายข้อ */
export function parseZipgradeItems(text: string): ItemSheet | null {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() })
  const fields = parsed.meta.fields ?? []
  const idCol = ID_COLS.map((n) => fields.find((f) => norm(f) === n)).find(Boolean)
  const col = (prefix: string, i: number) => fields.find((f) => norm(f) === `${prefix}${i}`)
  let questions = 0
  while (col('stu', questions + 1)) questions++
  if (!idCol || questions === 0) return null
  const byId = new Map<string, ItemSheetRow>()
  const keyCount: Record<string, number>[] = Array.from({ length: questions }, () => ({}))
  for (const r of parsed.data) {
    const raw = (r[idCol] ?? '').trim()
    if (!raw) continue
    const answers: string[] = []
    const correct: boolean[] = []
    for (let i = 1; i <= questions; i++) {
      const stu = clean(r[col('stu', i)!])
      const keyCol = col('prikey', i)
      const markCol = col('mark', i)
      const key = keyCol ? clean(r[keyCol]) : ''
      if (key) keyCount[i - 1][key] = (keyCount[i - 1][key] ?? 0) + 1
      const mark = markCol ? clean(r[markCol]) : ''
      answers.push(stu)
      // ZipGrade: Mark C = ถูก · ไม่มีคอลัมน์ Mark ให้เทียบกับเฉลย (เฉลยหลายตัวเลือกได้ เช่น "AB")
      correct.push(mark ? mark === 'C' : stu !== '' && key !== '' && [...stu].every((ch) => key.includes(ch)))
    }
    // สแกนซ้ำใช้ใบล่างสุด (เหมือนการนำเข้าคะแนน)
    byId.set(canonicalZipgradeId(raw), { zipgradeId: canonicalZipgradeId(raw), answers, correct })
  }
  const keys = keyCount.map((c) => Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '')
  return { questions, keys, rows: [...byId.values()] }
}

const round = (x: number) => Math.round(x * 100) / 100

/** ค่า p, r (กลุ่มสูง/ต่ำ 27%), การกระจายตัวเลือก และข้อที่ควรดู */
export function analyzeItems(sheet: ItemSheet): ItemAnalysis {
  const rows = sheet.rows
  const n = rows.length
  const totals = rows.map((r) => r.correct.filter(Boolean).length)
  const order = rows.map((_, i) => i).sort((a, b) => totals[b] - totals[a])
  const groupSize = n >= 2 ? Math.max(1, Math.round(n * 0.27)) : 0
  const upper = order.slice(0, groupSize)
  const lower = order.slice(n - groupSize)
  const letters = new Set<string>(['A', 'B', 'C', 'D'])
  for (const r of rows) for (const a of r.answers) for (const ch of a) if (/^[A-Z]$/.test(ch)) letters.add(ch)
  for (const k of sheet.keys) for (const ch of k) if (/^[A-Z]$/.test(ch)) letters.add(ch)
  const options = [...letters].sort()
  const items: ItemStat[] = []
  for (let q = 0; q < sheet.questions; q++) {
    const ok = (i: number) => (rows[i].correct[q] ? 1 : 0)
    const p = n ? rows.reduce((s, _, i) => s + ok(i), 0) / n : 0
    const r = groupSize ? (upper.reduce((s, i) => s + ok(i), 0) - lower.reduce((s, i) => s + ok(i), 0)) / groupSize : 0
    const choices: Record<string, number> = Object.fromEntries(options.map((o) => [o, 0]))
    for (const row of rows) {
      const a = row.answers[q]
      choices[a] = (choices[a] ?? 0) + 1
    }
    const key = sheet.keys[q]
    const wrong = Object.entries(choices).filter(([c, k]) => c !== '' && !key.includes(c) && k > 0)
    const topWrong = wrong.sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    const unused = options.filter((o) => !key.includes(o) && !choices[o])
    const flags: ItemFlag[] = []
    if (p < 0.2) flags.push('hard')
    if (p > 0.8) flags.push('easy')
    if (groupSize && r < 0) flags.push('check-key')
    else if (groupSize && r < 0.2) flags.push('low-r')
    if (n >= 10 && unused.length) flags.push('unused')
    items.push({ q: q + 1, key, p: round(p), r: round(r), choices, topWrong, unused, flags })
  }
  return { n, groupSize, options, items }
}

export const FLAG_LABEL: Record<ItemFlag, string> = {
  hard: 'ยากมาก (p < 0.20)',
  easy: 'ง่ายมาก (p > 0.80)',
  'low-r': 'จำแนกต่ำ (r < 0.20)',
  'check-key': 'r ติดลบ — ตรวจเฉลย',
  unused: 'มีตัวลวงไม่มีใครเลือก',
}

/** ข้อที่ผิดมากที่สุด (p < 0.5) เรียงจากยากสุด — ใช้ทำงานซ่อมเสริม */
export function weakestItems(a: ItemAnalysis, limit = 5): ItemStat[] {
  return a.items
    .filter((x) => x.p < 0.5)
    .sort((x, y) => x.p - y.p || x.q - y.q)
    .slice(0, limit)
}

export function remedialInstructions(title: string, weak: ItemStat[]): string {
  const lines = weak.map((x) => `- ข้อ ${x.q} (ตอบถูก ${Math.round(x.p * 100)}%${x.topWrong ? ` · ส่วนใหญ่เลือก ${x.topWrong}` : ''})`)
  return [`ทบทวนข้อที่ผิดบ่อยจาก "${title}"`, ...lines, '', 'ทำใหม่ทีละข้อ แสดงวิธีคิด และเขียนว่าทำไมตัวเลือกที่เคยเลือกถึงผิด'].join('\n')
}
