import { describe, expect, it } from 'vitest'
import { ALL_DOTS, BUBBLE_R, CORNERS, CORNER_SIZE, DOT_SIZE, GROUPS, MC_COUNT, parseTrialQr, QR_BOX, SHEET_H, SHEET_W, trialQr, type Point } from '../src/shared/omr/layout'
import { classify, findSquares, items, locate, measure, quality, type Gray } from '../src/shared/omr/read'
import { judge, trialTask, TRIAL_SHEETS } from '../src/shared/omr/trial'

const K = 1.4
type Mark = { kind: string; q: number; col?: number; label: string; grey?: number }

/** วาดกระดาษแบบง่ายลงภาพ (มีโต๊ะสีเข้มรอบ ๆ) แล้วหมุนตามองศา */
function shoot(marks: Mark[], deg = 0, hideCorner = -1): { img: Gray; qr: Point[] } {
  const w = 1760
  const h = 1760
  const a = (deg * Math.PI) / 180
  const to = (p: Point): Point => {
    const x = (p.x - SHEET_W / 2) * K
    const y = (p.y - SHEET_H / 2) * K
    return { x: w / 2 + x * Math.cos(a) - y * Math.sin(a), y: h / 2 + x * Math.sin(a) + y * Math.cos(a) }
  }
  const page = new Uint8Array(SHEET_W * SHEET_H).fill(235)
  const fill = (cx: number, cy: number, r: number, v: number, round: boolean) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (!round || (x - cx) ** 2 + (y - cy) ** 2 <= r * r) page[y * SHEET_W + x] = v
  }
  CORNERS.forEach((c, i) => i !== hideCorner && fill(c.x, c.y, CORNER_SIZE / 2, 15, false))
  for (const d of ALL_DOTS) fill(d.x, d.y, DOT_SIZE / 2, 15, false)
  for (const g of GROUPS) for (const p of g.at) fill(p.x, p.y, 2.2, 190, true)
  for (const m of marks) {
    const g = GROUPS.find((x) => x.kind === m.kind && x.q === m.q && x.col === (m.col ?? 0))!
    const p = g.at[g.labels.indexOf(m.label)]
    fill(p.x, p.y, BUBBLE_R * 0.95, m.grey ?? 90, true)
  }
  const data = new Uint8Array(w * h).fill(70)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / K
      const dy = (y - h / 2) / K
      const sx = Math.round(dx * Math.cos(a) + dy * Math.sin(a) + SHEET_W / 2)
      const sy = Math.round(-dx * Math.sin(a) + dy * Math.cos(a) + SHEET_H / 2)
      if (sx >= 0 && sy >= 0 && sx < SHEET_W && sy < SHEET_H) data[y * w + x] = page[sy * SHEET_W + sx]
    }
  const { x, y, size } = QR_BOX
  return { img: { data, w, h }, qr: [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }].map(to) }
}

function read(marks: Mark[], deg = 0) {
  const { img, qr } = shoot(marks, deg)
  const loc = locate(findSquares(img), qr)
  if (!loc) throw new Error('หากระดาษไม่เจอ')
  expect(quality(img, loc)).toBeNull()
  const out = items(classify(measure(img, loc.map)))
  return (kind: string, q: number) => out.find((i) => i.kind === kind && i.q === q)!
}
const mc = (n: number): Mark[] => Array.from({ length: n }, (_, i) => ({ kind: 'mc', q: i + 1, label: 'ABCDE'[i % 5] }))
const num = (q: number, s: string): Mark[] => [...s].flatMap((label, col) => (label === '_' ? [] : [{ kind: 'num', q, col, label }]))

describe('ตัวอ่านกระดาษคำตอบ', () => {
  // แยกทีละมุม: รวมข้อเดียวใช้เวลาใกล้เพดาน 5 วินาทีบนเครื่อง CI
  it.each([0, 7, 180, 90])('อ่านปรนัย ตัวเลข คะแนนครู และรหัส เมื่อกระดาษหมุน %i องศา', (deg) => {
    const marks = [...mc(40), ...num(41, '-12.5'), ...num(42, '3/4'), ...num(43, '1000'), { kind: 'work', q: 46, label: '3' }, ...[...'10375'].map((label, col) => ({ kind: 'id', q: 0, col, label }))]
    const at = read(marks, deg)
    expect(Array.from({ length: 40 }, (_, i) => at('mc', i + 1).value).join('')).toBe('ABCDE'.repeat(8))
    expect([at('num', 41).value, at('num', 42).value, at('num', 43).value]).toEqual(['-12.5', '3/4', '1000'])
    expect([at('num', 41).status, at('num', 44).status]).toEqual(['ok', 'blank'])
    expect([at('work', 46).value, at('work', 47).status, at('id', 0).value]).toEqual(['3', 'blank', '10375'])
  })

  it('ไม่เดา: ฝนสองวง ฝนจาง เว้นช่องกลางตัวเลข → ให้ครูดู · ไม่ฝน = ว่าง', () => {
    const at = read([...mc(20), { kind: 'mc', q: 21, label: 'A' }, { kind: 'mc', q: 21, label: 'D' }, { kind: 'mc', q: 22, label: 'B', grey: 185 }, ...num(41, '1_5'), ...num(42, '-'), ...num(43, '1.')])
    expect(at('mc', 21).status).toBe('review')
    expect(at('mc', 22)).toMatchObject({ status: 'review', value: 'B' })
    expect(at('mc', 23)).toMatchObject({ status: 'blank', value: '' })
    expect([at('num', 41).status, at('num', 42).status, at('num', 43).status]).toEqual(['review', 'review', 'review'])
  })

  it('รหัสนักเรียน 3–5 หลัก: เว้นท้ายหรือเว้นหัวได้ เว้นกลาง → ให้ครูดู', () => {
    const id = (s: string) => {
      const r = read([...mc(20), ...[...s].flatMap((label, col) => (label === '_' ? [] : [{ kind: 'id', q: 0, col, label }]))])('id', 0)
      return [r.status, r.value]
    }
    expect(id('10375')).toEqual(['ok', '10375'])
    expect(id('4821_')).toEqual(['ok', '4821'])
    expect(id('__137')).toEqual(['ok', '137'])
    expect(id('12_45')[0]).toBe('review')
    expect(id('_____')[0]).toBe('blank')
  })

  it('กระดาษเปล่าไม่มีคำตอบใดเลย', () => {
    const at = read([])
    for (let q = 1; q <= MC_COUNT; q++) expect(at('mc', q).status).toBe('blank')
  })

  it('มุมกระดาษหายไป 1 มุม → ไม่ยอมอ่าน', () => {
    for (const corner of [0, 1, 2, 3]) {
      const { img, qr } = shoot(mc(40), 3, corner)
      expect(locate(findSquares(img), qr)).toBeNull()
    }
  })
})

describe('ชุดทดลอง', () => {
  it('QR แยกแผ่นได้ และไม่รับข้อความอื่น', () => {
    expect(parseTrialQr(trialQr(7))).toBe(7)
    expect(parseTrialQr('CC:1234')).toBeNull()
  })

  it('โจทย์ทุกแผ่นคงที่ ฝนได้จริงบนกระดาษ และมีกรณียากครบ', () => {
    for (let n = 1; n <= TRIAL_SHEETS; n++) {
      const t = trialTask(n)
      expect(trialTask(n)).toEqual(t)
      expect(t.mc.filter((m) => m.do !== 'fill').map((m) => m.do).sort()).toEqual(['blank', 'double', 'erase', 'light'])
      expect(t.id).toHaveLength(n % 2 ? 5 : 4)
      for (const s of t.num) {
        expect(s.length).toBeLessThanOrEqual(5)
        ;[...s].forEach((ch, c) => expect(GROUPS.find((g) => g.kind === 'num' && g.q === 41 && g.col === c)!.labels).toContain(ch))
      }
    }
  })

  it('ตัดสิน: ฝนสองวงต้องเตือน · อ่านไม่ตรงโจทย์ = ผิด', () => {
    const t = trialTask(1)
    const at = (q: number, value: string, status: 'ok' | 'review' | 'blank' = 'ok') => judge(1, [{ kind: 'mc', q, groups: [], status, value }])[0].verdict
    const d = t.mc.findIndex((m) => m.do === 'double') + 1
    expect([at(d, 'A', 'review'), at(d, 'A')]).toEqual(['right', 'wrong'])
    const f = t.mc.findIndex((m) => m.do === 'fill')
    const a = (t.mc[f] as { a: string }).a
    expect([at(f + 1, a), at(f + 1, a === 'A' ? 'B' : 'A'), at(f + 1, a, 'review')]).toEqual(['right', 'wrong', 'ask'])
  })
})
