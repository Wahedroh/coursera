import { CHOICES, MC_COUNT, NUM_COUNT, WORK_COUNT, WORK_MAX } from './layout'
import type { ItemRead } from './read'

/** กระดาษทดลอง 10 แผ่น: ใบโจทย์บอกว่าให้ฝนอะไร ระบบจึงเทียบได้เองว่าอ่านถูกไหม */
export const TRIAL_SHEETS = 10

export type McTask =
  | { do: 'fill'; a: string }
  | { do: 'blank' }
  /** ฝนสองวง → ต้องเตือนครู */
  | { do: 'double'; a: string; b: string }
  /** ฝน b แล้วลบ แล้วฝน a */
  | { do: 'erase'; a: string; b: string }
  /** ฝนจาง ๆ */
  | { do: 'light'; a: string }
export type TrialTask = { sheet: number; id: string; mc: McTask[]; num: string[]; work: string[] }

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
  const rnd = random(9176 + sheet * 7919)
  const int = (n: number) => Math.floor(rnd() * n)
  const letter = (not?: string) => {
    const from = CHOICES.filter((c) => c !== not)
    return from[int(from.length)]
  }
  const mc: McTask[] = Array.from({ length: MC_COUNT }, () => ({ do: 'fill', a: letter() }))
  const spots: number[] = []
  while (spots.length < 4) {
    const i = int(MC_COUNT)
    if (!spots.includes(i)) spots.push(i)
  }
  const a = [letter(), letter(), letter()]
  mc[spots[0]] = { do: 'blank' }
  mc[spots[1]] = { do: 'double', a: a[0], b: letter(a[0]) }
  mc[spots[2]] = { do: 'erase', a: a[1], b: letter(a[1]) }
  mc[spots[3]] = { do: 'light', a: a[2] }
  const d = (from: number, to: number) => from + int(to - from + 1)
  const kinds = [() => `${d(1, 99)}.${d(1, 9)}`, () => `-${d(1, 999)}`, () => `${d(1, 9)}/${d(2, 9)}`, () => `0.${d(1, 9)}${d(1, 9)}`, () => `${d(100, 9999)}`]
  return {
    sheet,
    // แผ่นคี่รหัส 5 หลัก · แผ่นคู่ 4 หลัก (นักเรียนมีทั้งสองแบบ)
    id: Array.from({ length: 4 }, () => int(10)).join('') + (sheet % 2 ? String((sheet * 7) % 10) : ''),
    mc,
    num: Array.from({ length: NUM_COUNT }, (_, i) => kinds[(i + sheet) % kinds.length]()),
    work: Array.from({ length: WORK_COUNT }, () => String(int(WORK_MAX + 1))),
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
    const want = item.kind === 'id' ? t.id : item.kind === 'num' ? t.num[item.q - MC_COUNT - 1] : t.work[item.q - MC_COUNT - NUM_COUNT - 1]
    return { item, want, verdict: item.status === 'review' ? 'ask' : item.value === want ? 'right' : 'wrong' }
  })
}

export const itemName = (it: Pick<ItemRead, 'kind' | 'q'>) => (it.kind === 'id' ? 'รหัสนักเรียน' : `ข้อ ${it.q}`)
