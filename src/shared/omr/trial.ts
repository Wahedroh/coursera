import { CHOICES, DEFAULT_PARTS, WORK_MAX, type Parts } from './layout'
import type { ItemRead } from './read'

/** กระดาษทดลอง 10 แผ่น: ใบโจทย์บอกว่าให้ฝนอะไร ระบบจึงเทียบได้เองว่าอ่านถูกไหม */
export const TRIAL_SHEETS = 10
/** แต่ละแผ่นเป็นแบบไหน: ผสม 4 · ปรนัยล้วน 2 · อัตนัยล้วน 2 · แสดงวิธีทำล้วน 2 */
export function trialParts(sheet: number): Parts {
  if (sheet <= 4) return DEFAULT_PARTS
  if (sheet <= 6) return { mc: 100, num: 0, work: 0 }
  if (sheet <= 8) return { mc: 0, num: 15, work: 0 }
  return { mc: 0, num: 0, work: sheet === 9 ? 4 : 8 }
}

export type McTask =
  | { do: 'fill'; a: string }
  | { do: 'blank' }
  /** ฝนสองวง → ต้องเตือนครู */
  | { do: 'double'; a: string; b: string }
  /** ฝน b แล้วลบ แล้วฝน a */
  | { do: 'erase'; a: string; b: string }
  /** ฝนจาง ๆ */
  | { do: 'light'; a: string }
export type TrialTask = { sheet: number; parts: Parts; mc: McTask[]; num: string[]; work: string[] }

function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function trialTask(sheet: number): TrialTask {
  const parts = trialParts(sheet)
  const rnd = random(9176 + sheet * 7919)
  const int = (n: number) => Math.floor(rnd() * n)
  const letter = (not?: string) => {
    const from = CHOICES.filter((c) => c !== not)
    return from[int(from.length)]
  }
  const mc: McTask[] = Array.from({ length: parts.mc }, () => ({ do: 'fill', a: letter() }))
  if (mc.length) {
    const spots: number[] = []
    while (spots.length < 4) {
      const i = int(mc.length)
      if (!spots.includes(i)) spots.push(i)
    }
    const a = [letter(), letter(), letter()]
    mc[spots[0]] = { do: 'blank' }
    mc[spots[1]] = { do: 'double', a: a[0], b: letter(a[0]) }
    mc[spots[2]] = { do: 'erase', a: a[1], b: letter(a[1]) }
    mc[spots[3]] = { do: 'light', a: a[2] }
  }
  const d = (from: number, to: number) => from + int(to - from + 1)
  const kinds = [() => `${d(1, 99)}.${d(1, 9)}`, () => `-${d(1, 999)}`, () => `${d(1, 9)}/${d(2, 9)}`, () => `0.${d(1, 9)}${d(1, 9)}`, () => `${d(100, 9999)}`]
  return {
    sheet,
    parts,
    mc,
    num: Array.from({ length: parts.num }, (_, i) => kinds[(i + sheet) % kinds.length]()),
    work: Array.from({ length: parts.work }, () => String(int(WORK_MAX + 1))),
  }
}

/** right = อ่านถูกเอง · ask = ถามครู · wrong = อ่านผิดโดยไม่เตือน (ห้ามเกิด) */
export type Verdict = 'right' | 'ask' | 'wrong'
export type Judged = { item: ItemRead; want: string; verdict: Verdict }

export function wantText(t: McTask): string {
  if (t.do === 'blank') return 'เว้นว่าง'
  if (t.do === 'double') return `ฝนทั้ง ${t.a} และ ${t.b}`
  if (t.do === 'erase') return `ฝน ${t.b} แล้วลบ เปลี่ยนเป็น ${t.a}`
  if (t.do === 'light') return `${t.a} (ฝนจาง ๆ)`
  return t.a
}

export function judge(sheet: number, read: ItemRead[]): Judged[] {
  const t = trialTask(sheet)
  return read.map((item) => {
    if (item.kind === 'mc') {
      const task = t.mc[item.q - 1]
      const want = wantText(task)
      // ฝนสองวง: ที่ถูกคือต้องเตือนครู
      if (task.do === 'double') return { item, want, verdict: item.status === 'review' ? 'right' : 'wrong' }
      if (item.status === 'review') return { item, want, verdict: 'ask' }
      return { item, want, verdict: item.value === (task.do === 'blank' ? '' : task.a) ? 'right' : 'wrong' }
    }
    const want = item.kind === 'num' ? t.num[item.q - t.parts.mc - 1] : t.work[item.q - t.parts.mc - t.parts.num - 1]
    return { item, want, verdict: item.status === 'review' ? 'ask' : item.value === want ? 'right' : 'wrong' }
  })
}

export const itemName = (it: Pick<ItemRead, 'q'>) => `ข้อ ${it.q}`
