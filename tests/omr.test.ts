import { describe, expect, it } from 'vitest'
import { ALL_DOTS, BUBBLE_R, CORNERS, CORNER_SIZE, DEFAULT_PARTS, DOT_SIZE, MAX_PARTS, QR_BOX, SHEET_H, SHEET_W, canPrintId, layoutOf, parseSheetQr, roomFor, setFor, spareQr, studentQr, trialQr, type Parts, type Point } from '../src/shared/omr/layout'
import { sheetSvg } from '../src/shared/omr/svg'
import { classify, findSquares, items, locate, measure, quality, type Gray } from '../src/shared/omr/read'
import { judge, trialParts, trialTask, TRIAL_SHEETS } from '../src/shared/omr/trial'

const K = 1.4
type Mark = { kind: string; q: number; col?: number; label: string; grey?: number; /** รอยไม่เต็มวง: จุดไหนในวงที่มีดินสอ (x, y เทียบรัศมีวง −1..1) */ ink?: (x: number, y: number) => boolean }

/** วาดกระดาษแบบง่ายลงภาพ (มีโต๊ะสีเข้มรอบ ๆ) แล้วหมุนตามองศา */
function shoot(marks: Mark[], deg = 0, hideCorner = -1, parts: Parts = DEFAULT_PARTS): { img: Gray; qr: Point[] } {
  const { groups } = layoutOf(parts)!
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
  for (const g of groups) for (const p of g.at) fill(p.x, p.y, 2.2, 190, true)
  for (const m of marks) {
    const g = groups.find((x) => x.kind === m.kind && x.q === m.q && x.col === (m.col ?? 0))!
    const p = g.at[g.labels.indexOf(m.label)]
    if (!m.ink) fill(p.x, p.y, BUBBLE_R * 0.95, m.grey ?? 90, true)
    else for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) if (m.ink(x / BUBBLE_R, y / BUBBLE_R)) page[(Math.round(p.y) + y) * SHEET_W + Math.round(p.x) + x] = m.grey ?? 90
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

function read(marks: Mark[], deg = 0, parts: Parts = DEFAULT_PARTS) {
  const { groups } = layoutOf(parts)!
  const { img, qr } = shoot(marks, deg, -1, parts)
  const loc = locate(findSquares(img), qr)
  if (!loc) throw new Error('หากระดาษไม่เจอ')
  expect(quality(img, loc)).toBeNull()
  const out = items(classify(measure(img, loc.map, groups), groups), groups)
  return (kind: string, q: number) => out.find((i) => i.kind === kind && i.q === q)!
}
const mc = (n: number): Mark[] => Array.from({ length: n }, (_, i) => ({ kind: 'mc', q: i + 1, label: 'ABCDE'[i % 5] }))
const num = (q: number, s: string): Mark[] => [...s].flatMap((label, col) => (label === '_' ? [] : [{ kind: 'num', q, col, label }]))

describe('ตัวอ่านกระดาษคำตอบ', () => {
  // แยกทีละมุม: รวมข้อเดียวใช้เวลาใกล้เพดาน 5 วินาทีบนเครื่อง CI
  it.each([0, 7, 180, 90])('อ่านปรนัย ตัวเลข และคะแนนครู เมื่อกระดาษหมุน %i องศา', (deg) => {
    const marks = [...mc(40), ...num(41, '-12.5'), ...num(42, '3/4'), ...num(43, '1000'), { kind: 'work', q: 46, label: '3' }]
    const at = read(marks, deg)
    expect(Array.from({ length: 40 }, (_, i) => at('mc', i + 1).value).join('')).toBe('ABCDE'.repeat(8))
    expect([at('num', 41).value, at('num', 42).value, at('num', 43).value]).toEqual(['-12.5', '3/4', '1000'])
    expect([at('num', 41).status, at('num', 44).status]).toEqual(['ok', 'blank'])
    expect([at('work', 46).value, at('work', 47).status]).toEqual(['3', 'blank'])
  })

  it('ไม่เดา: ฝนสองวง ฝนจาง เว้นช่องกลางตัวเลข → ให้ครูดู · ไม่ฝน = ว่าง', () => {
    const at = read([...mc(20), { kind: 'mc', q: 21, label: 'A' }, { kind: 'mc', q: 21, label: 'D' }, { kind: 'mc', q: 22, label: 'B', grey: 185 }, ...num(41, '1_5'), ...num(42, '-'), ...num(43, '1.')])
    expect(at('mc', 21).status).toBe('review')
    expect(at('mc', 22)).toMatchObject({ status: 'review', value: 'B' })
    expect(at('mc', 23)).toMatchObject({ status: 'blank', value: '' })
    expect([at('num', 41).status, at('num', 42).status, at('num', 43).status]).toEqual(['review', 'review', 'review'])
  })

  const inside = (x: number, y: number, r = 0.95) => x * x + y * y <= r * r
  const partial: Record<string, (x: number, y: number) => boolean> = {
    ครึ่งวง: (x, y) => inside(x, y) && x < 0,
    จุดเล็กกลางวง: (x, y) => inside(x, y, 0.45),
    กากบาท: (x, y) => inside(x, y) && Math.abs(Math.abs(x) - Math.abs(y)) < 0.18,
    ติ๊กถูก: (x, y) => inside(x, y, 1.2) && (x < -0.1 ? Math.abs(y - (x + 0.6)) < 0.2 : Math.abs(y - (0.4 - 1.5 * (x + 0.1))) < 0.3),
  }
  it.each(Object.keys(partial))('ฝนไม่เต็มวงก็นับเป็นคำตอบ: %s (ปนกับข้อที่ฝนเต็ม และทั้งแผ่น)', (name) => {
    const part: Mark[] = [21, 22, 23, 24, 25].map((q, i) => ({ kind: 'mc', q, label: 'ABCDE'[i], ink: partial[name] }))
    const at = read([...mc(20), ...part, { kind: 'work', q: 46, label: '4', ink: partial[name] }], 4)
    expect([21, 22, 23, 24, 25].map((q) => [at('mc', q).status, at('mc', q).value])).toEqual([...'ABCDE'].map((v) => ['ok', v]))
    expect(at('work', 46)).toMatchObject({ status: 'ok', value: '4' })
    expect(at('mc', 26).status).toBe('blank')
    const only = read(mc(40).map((m) => ({ ...m, ink: partial[name] })))
    expect(Array.from({ length: 40 }, (_, i) => only('mc', i + 1).value).join('')).toBe('ABCDE'.repeat(8))
  })

  it('รอยที่ไม่แน่ว่าเป็นคำตอบ → ถามครู ห้ามนับเป็นไม่ตอบ: ขีดเส้นบาง วงกลมล้อม · ฝนไม่เต็มสองวง · เต็ม 1 กากบาท 1', () => {
    const at = read([
      ...mc(20),
      { kind: 'mc', q: 21, label: 'B', ink: (x, y) => inside(x, y, 0.7) && Math.abs(x + y) < 0.2 },
      { kind: 'mc', q: 22, label: 'C', ink: (x, y) => inside(x, y, 1.15) && !inside(x, y, 0.95) },
      { kind: 'mc', q: 23, label: 'A', ink: partial.ครึ่งวง },
      { kind: 'mc', q: 23, label: 'D', ink: partial.ครึ่งวง },
      { kind: 'mc', q: 24, label: 'A' },
      { kind: 'mc', q: 24, label: 'E', ink: partial.กากบาท },
      // รอยลบจาง ๆ ทั่ววง และจุดเปื้อนเล็ก = ไม่ใช่คำตอบ
      { kind: 'mc', q: 25, label: 'B', grey: 222 },
      { kind: 'mc', q: 26, label: 'B', ink: (x, y) => x > 0.3 && x < 0.5 && y > 0.3 && y < 0.5 },
    ])
    // เส้นเดียวที่เข้มพอ อ่านเองได้ แต่ต้องไม่หายไปเงียบ ๆ
    expect(at('mc', 21).status).not.toBe('blank')
    expect([22, 23, 24, 25, 26].map((q) => at('mc', q).status)).toEqual(['review', 'review', 'review', 'blank', 'blank'])
    expect([at('mc', 21).value, at('mc', 22).value]).toEqual(['B', 'C'])
  })

  it('ปรนัยล้วน 100 ข้อ', () => {
    const at = read(mc(100), 3, { mc: 100, num: 0, work: 0 })
    expect(Array.from({ length: 100 }, (_, i) => at('mc', i + 1).value).join('')).toBe('ABCDE'.repeat(20))
  })

  it('อัตนัยล้วน 15 ข้อ: เริ่มข้อ 1', () => {
    const want = Array.from({ length: 15 }, (_, i) => ['-12.5', '3/4', '1000', '0.25', '7'][i % 5])
    const at = read(want.flatMap((s, i) => num(i + 1, s)), -4, { mc: 0, num: 15, work: 0 })
    expect(want.map((_, i) => at('num', i + 1).value)).toEqual(want)
  })

  it.each([1, 3, 8])('แสดงวิธีทำล้วน %i ข้อ', (n) => {
    const at = read(Array.from({ length: n }, (_, i) => ({ kind: 'work', q: i + 1, label: String(i % 6) })), 2, { mc: 0, num: 0, work: n })
    expect(Array.from({ length: n }, (_, i) => at('work', i + 1).value)).toEqual(Array.from({ length: n }, (_, i) => String(i % 6)))
  })

  it.each([{ mc: 1, num: 0, work: 0 }, { mc: 0, num: 1, work: 0 }, { mc: 0, num: 0, work: 1 }])('ข้อน้อยมากและยังไม่ได้ฝน → ว่าง ไม่เดา (%o)', (parts) => {
    const kind = parts.mc ? 'mc' : parts.num ? 'num' : 'work'
    expect(read([], 0, parts)(kind, 1)).toMatchObject({ status: 'blank', value: '' })
  })

  it('กระดาษเปล่าไม่มีคำตอบใดเลย', () => {
    const at = read([])
    for (let q = 1; q <= 40; q++) expect(at('mc', q).status).toBe('blank')
  })

  it('มุมกระดาษหายไป 1 มุม → ไม่ยอมอ่าน', () => {
    for (const corner of [0, 1, 2, 3]) {
      const { img, qr } = shoot(mc(40), 3, corner)
      expect(locate(findSquares(img), qr)).toBeNull()
    }
  })
})

describe('จัดหน้ากระดาษตามจำนวนข้อ', () => {
  const only = (kind: keyof Parts, n: number): Parts => ({ mc: 0, num: 0, work: 0, [kind]: n })

  it('จำนวนข้อสูงสุดต่อ 1 หน้า และค่าที่ใช้ไม่ได้', () => {
    for (const kind of ['mc', 'num', 'work'] as const) {
      expect(roomFor(only(kind, 0), kind)).toBe(MAX_PARTS[kind])
      expect(layoutOf(only(kind, MAX_PARTS[kind]))).not.toBeNull()
      expect(layoutOf(only(kind, MAX_PARTS[kind] + 1))).toBeNull()
    }
    expect(roomFor({ mc: 0, num: 5, work: 2 }, 'mc')).toBe(70)
    // ลดปรนัยจนหมดก็ยังไม่พอ
    expect(roomFor({ mc: 40, num: 15, work: 2 }, 'mc')).toBeNull()
    for (const bad of [only('mc', 0), only('mc', -1), only('mc', 2.5), only('mc', NaN)]) expect(layoutOf(bad)).toBeNull()
  })

  it('ทุกแบบที่พิมพ์ได้: วงไม่ซ้อนกัน อยู่ในกรอบ ไม่ทับจุดดำ เลขข้อเรียงต่อกัน', () => {
    let seen = 0
    const squares = [...CORNERS.map((c) => ({ ...c, r: CORNER_SIZE / 2 })), ...ALL_DOTS.map((d) => ({ ...d, r: DOT_SIZE / 2 }))]
    const problems: string[] = []
    for (let mc = 0; mc <= 100; mc++)
      for (let num = 0; num <= 15; num++)
        for (let work = 0; work <= 8; work++) {
          const l = layoutOf({ mc, num, work })
          if (!l) continue
          seen++
          const name = `${mc}-${num}-${work}`
          const at = l.groups.flatMap((g) => g.at)
          if (at.some((p) => p.x - BUBBLE_R < 60 || p.x + BUBBLE_R > 734 || p.y - BUBBLE_R < 162 || p.y + BUBBLE_R > 1062)) problems.push(`${name} ล้นกรอบ`)
          if (at.some((p) => squares.some((s) => Math.abs(p.x - s.x) < s.r + BUBBLE_R && Math.abs(p.y - s.y) < s.r + BUBBLE_R))) problems.push(`${name} ทับจุดดำ`)
          // วงที่ชิดกัน: ดูเฉพาะช่องใกล้เคียงด้วยตาราง 16 หน่วย
          const grid = new Map<string, Point[]>()
          for (const p of at) {
            const [i, j] = [Math.floor(p.x / 16), Math.floor(p.y / 16)]
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (grid.get(`${i + a},${j + b}`)?.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < BUBBLE_R * 2 + 2)) problems.push(`${name} วงซ้อน`)
            grid.set(`${i},${j}`, [...(grid.get(`${i},${j}`) ?? []), p])
          }
          for (const h of l.heads) if (at.some((p) => p.y + BUBBLE_R > h.y && p.y - BUBBLE_R < h.y + 22)) problems.push(`${name} ทับหัวข้อ`)
          if ([...new Set(l.groups.map((g) => g.q))].some((q, i) => q !== i + 1)) problems.push(`${name} เลขข้อ`)
        }
    expect(problems.slice(0, 5)).toEqual([])
    expect(seen).toBeGreaterThan(1000)
  }, 60_000)

  it('QR ของนักเรียน: รหัส 1–5 หลักและรูปแบบกระดาษไปกลับครบ · ไม่มีชื่อ', () => {
    for (const id of ['7', '42', '137', '4821', '10375']) {
      const text = studentQr(id, { mc: 100, num: 0, work: 0 })
      expect(text).toBe(`OMR2:S:${id}:100-0-0`)
      expect(parseSheetQr(text)).toMatchObject({ type: 'student', id, layout: { parts: { mc: 100, num: 0, work: 0 } } })
    }
    expect([canPrintId('137'), canPrintId('a_b'), canPrintId('')]).toEqual([true, false, false])
    // กระดาษรุ่นเก่า การ์ดเกม และแบบที่ใส่ไม่พอหน้า
    for (const bad of ['OMR1:T:07', 'CC:1234', 'OMR2:S:137:100-15-8', 'OMR2:S:137:0-0-0']) expect(parseSheetQr(bad)).toBeNull()
  })

  it('ชุดข้อสอบใน QR: มีชุดก็ได้ไม่มีก็ได้ (กระดาษที่พิมพ์ไปแล้วใช้ต่อได้) · แผ่นสำรองมีเลขประจำแผ่น ไม่มีรหัสนักเรียน', () => {
    const p = { mc: 30, num: 0, work: 4 }
    expect(studentQr('137', p, 'B')).toBe('OMR2:B:137:30-0-4')
    expect(parseSheetQr(studentQr('137', p, 'B'))).toMatchObject({ type: 'student', id: '137', set: 'B' })
    expect(parseSheetQr(studentQr('137', p))).not.toHaveProperty('set')
    expect(parseSheetQr(spareQr('K3A9', p, 'A'))).toMatchObject({ type: 'spare', serial: 'K3A9', set: 'A', layout: { parts: p } })
    expect(parseSheetQr(spareQr('K3A9', p))).toMatchObject({ type: 'spare', serial: 'K3A9' })
    expect(parseSheetQr(spareQr('K3A9', p))).not.toHaveProperty('set')
    // เกิน 20 ตัว QR จะถี่ขึ้นและกล้องอ่านยาก: รหัส 5 หลักมีชุดด้วยก็ยังต้องไม่เกิน
    for (const q of [studentQr('10375', { mc: 100, num: 0, work: 0 }, 'D'), spareQr('K3A9', { mc: 100, num: 0, work: 0 }, 'D'), spareQr('K3A9', { mc: 40, num: 10, work: 1 }, 'D')]) expect(q.length).toBeLessThanOrEqual(20)
    for (const bad of ['OMR2:E:137:30-0-4', 'OMR2:N:K3:30-0-4', 'OMR2:S:137:30-0-4:B']) expect(parseSheetQr(bad)).toBeNull()
    expect([1, 2, 3, 4, 5].map((no) => setFor(no, 2))).toEqual(['A', 'B', 'A', 'B', 'A'])
    expect(setFor(3, 1)).toBeUndefined()
  })

  it('หัวกระดาษ: ชุดข้อสอบและช่องเขียนชื่ออยู่ในส่วนหัว ไม่ทับวงฝนและ QR', () => {
    const base = { layout: layoutOf(DEFAULT_PARTS)!, detail: '', qr: [[true]], qrCaption: 'แผ่นสำรอง' }
    const svg = sheetSvg({ ...base, name: null, set: 'B' })
    expect(svg).toContain('>B<')
    expect(svg).toContain('>ชื่อ–สกุล<')
    const below = (s: string) => [...s.matchAll(/<(?:circle|rect|text|path)[^>]*?(?: c?y="|d="M[\d.]+ )([\d.]+)[^>]*>/g)].filter((m) => Number(m[1]) >= 136).map((m) => m[0])
    expect(below(svg).length).toBeGreaterThan(100)
    expect(below(svg)).toEqual(below(sheetSvg({ ...base, name: 'สมชาย' })))
  })

  it('หัวกระดาษ: ชื่อมีอักขระพิเศษไม่ทำให้พัง · ชื่อยาวตัวเล็กลง', () => {
    const svg = (name: string) => sheetSvg({ layout: layoutOf(DEFAULT_PARTS)!, name, detail: 'ห้อง ม.5/7', qr: [[true]], qrCaption: '137' })
    expect(svg('ก <b>&"')).toContain('ก &lt;b&gt;&amp;&quot;')
    expect(svg('สมชาย ใจดี')).toContain('font-size="17"')
    expect(svg('ก'.repeat(80))).not.toContain('font-size="17"')
    expect(svg('สมชาย')).toContain('font-size="22" text-anchor="start" font-weight="800" fill="#111">กระดาษคำตอบ<')
  })

  it('ชื่อการสอบบนหัวกระดาษ: ยาวมากตัดท้าย ไม่เล็กจนอ่านไม่ออก · วงฝนและจุดดำอยู่ที่เดิม', () => {
    const svg = (exam?: string) => sheetSvg({ layout: layoutOf(DEFAULT_PARTS)!, name: 'สมชาย ใจดี', exam, detail: 'ม.5/7', qr: [[true]], qrCaption: '137' })
    expect(svg('กลางภาค <ฟิสิกส์>')).toContain('font-size="18" text-anchor="start" font-weight="800" fill="#111">กลางภาค &lt;ฟิสิกส์&gt;<')
    const long = svg('ก'.repeat(200))
    const [, size, title] = long.match(/font-size="([\d.]+)"[^>]*font-weight="800"[^>]*>(ก+…)</)!
    expect(Number(size)).toBeGreaterThanOrEqual(11)
    expect(title.length).toBeGreaterThan(60)
    const marks = (s: string) => s.match(/<(circle|rect)[^>]*>/g)
    expect(marks(long)).toEqual(marks(svg()))
  })
})

describe('ชุดทดลอง', () => {
  it('QR แยกแผ่นได้ และบอกรูปแบบกระดาษ', () => {
    for (let n = 1; n <= TRIAL_SHEETS; n++) expect(parseSheetQr(trialQr(n, trialParts(n)))).toMatchObject({ type: 'trial', sheet: n, layout: { parts: trialParts(n) } })
  })

  it('โจทย์ทุกแผ่นคงที่ ฝนได้จริงบนกระดาษ และมีกรณียากครบ', () => {
    for (let n = 1; n <= TRIAL_SHEETS; n++) {
      const t = trialTask(n)
      expect(trialTask(n)).toEqual(t)
      const { groups } = layoutOf(t.parts)!
      expect([t.mc.length, t.num.length, t.work.length]).toEqual([t.parts.mc, t.parts.num, t.parts.work])
      if (t.mc.length) expect(t.mc.filter((m) => m.do !== 'fill').map((m) => m.do).sort()).toEqual(['blank', 'double', 'erase', 'light'])
      for (const s of t.num) {
        expect(s.length).toBeLessThanOrEqual(5)
        ;[...s].forEach((ch, c) => expect(groups.find((g) => g.kind === 'num' && g.col === c)!.labels).toContain(ch))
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
