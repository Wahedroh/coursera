import { ALL_DOTS, BUBBLE_R, CORNERS, CORNER_SIZE, DOTS, DOT_SIZE, QR_BOX, type Group, type Point } from './layout'

/** ภาพขาวดำ 1 ไบต์ต่อจุด */
export type Gray = { data: Uint8Array; w: number; h: number }

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const data = new Uint8Array(w * h)
  // ให้น้ำหนักช่องแดงมาก: วงพิมพ์สีชมพูจางลง รอยดินสอ/ปากกาดำยังเข้มเท่าเดิม
  for (let i = 0, j = 0; i < data.length; i++, j += 4) data[i] = (rgba[j] * 154 + rgba[j + 1] * 77 + rgba[j + 2] * 25) >> 8
  return { data, w, h }
}

export function pixel({ data, w, h }: Gray, x: number, y: number): number {
  const cx = Math.max(0, Math.min(w - 1.001, x))
  const cy = Math.max(0, Math.min(h - 1.001, y))
  const x0 = cx | 0
  const y0 = cy | 0
  const fx = cx - x0
  const fy = cy - y0
  const i = y0 * w + x0
  return (data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) + (data[i + w] * (1 - fx) + data[i + w + 1] * fx) * fy
}

// ── หาสี่เหลี่ยมดำ ────────────────────────────────────────────
type Blob = Point & { area: number }

/** ก้อนดำทึบรูปสี่เหลี่ยม (เอียงได้) จากการแยกขาวดำแบบเทียบกับแสงรอบ ๆ */
export function findSquares({ data, w, h }: Gray): Blob[] {
  const sum = new Uint32Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += data[y * w + x]
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row
    }
  }
  const half = Math.round(Math.max(w, h) / 22)
  const dark = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half)
    const y1 = Math.min(h, y + half + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half)
      const x1 = Math.min(w, x + half + 1)
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0))
      if (data[y * w + x] < mean * 0.68) dark[y * w + x] = 1
    }
  }
  const out: Blob[] = []
  const stack = new Int32Array(w * h)
  const maxArea = w * h * 0.004
  for (let s = 0; s < dark.length; s++) {
    if (dark[s] !== 1) continue
    let top = 0
    stack[top++] = s
    dark[s] = 2
    let n = 0
    let sx = 0
    let sy = 0
    let sxx = 0
    let syy = 0
    let sxy = 0
    const ox = s % w
    const oy = (s / w) | 0
    while (top) {
      const p = stack[--top]
      const px = p % w
      const py = (p / w) | 0
      const x = px - ox
      const y = py - oy
      n++
      sx += x
      sy += y
      sxx += x * x
      syy += y * y
      sxy += x * y
      if (px > 0 && dark[p - 1] === 1) (dark[p - 1] = 2), (stack[top++] = p - 1)
      if (px < w - 1 && dark[p + 1] === 1) (dark[p + 1] = 2), (stack[top++] = p + 1)
      if (py > 0 && dark[p - w] === 1) (dark[p - w] = 2), (stack[top++] = p - w)
      if (py < h - 1 && dark[p + w] === 1) (dark[p + w] = 2), (stack[top++] = p + w)
    }
    if (n < 40 || n > maxArea) continue
    const mx = sx / n
    const my = sy / n
    const a = sxx / n - mx * mx + 1 / 12
    const b = syy / n - my * my + 1 / 12
    const c = sxy / n - mx * my
    const det = a * b - c * c
    // สี่เหลี่ยมทึบ (เอียง/เฉือนได้) = 1 · วงรี = 1.10 · กรอบกลวง < 0.8
    const solid = (n * n) / (144 * det)
    const spread = Math.sqrt(((a + b) / 2) ** 2 - det)
    const ratio = ((a + b) / 2 + spread) / Math.max(1e-6, (a + b) / 2 - spread)
    if (solid < 0.82 || solid > 1.2 || ratio > 5) continue
    out.push({ x: ox + mx, y: oy + my, area: n })
  }
  return out
}

// ── แปลงพิกัดกระดาษ → ภาพ ─────────────────────────────────────
type H = number[]

/** โฮโมกราฟีจาก 4 คู่จุด */
export function homography(from: Point[], to: Point[]): H | null {
  const m: number[][] = []
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]
    const { x: u, y: v } = to[i]
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v])
  }
  for (let c = 0; c < 8; c++) {
    let p = c
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r
    if (Math.abs(m[p][c]) < 1e-9) return null
    ;[m[c], m[p]] = [m[p], m[c]]
    for (let r = 0; r < 8; r++) {
      if (r === c) continue
      const f = m[r][c] / m[c][c]
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k]
    }
  }
  return [...m.map((r, i) => r[8] / r[i]), 1]
}
const apply = (h: H, x: number, y: number): Point => {
  const d = h[6] * x + h[7] * y + 1
  return { x: (h[0] * x + h[1] * y + h[2]) / d, y: (h[3] * x + h[4] * y + h[5]) / d }
}

export type SheetMap = (x: number, y: number) => Point
export type Located = { map: SheetMap; corners: Point[]; /** จุดภาพต่อ 1 หน่วยกระดาษ */ scale: number; /** จุดเล็กที่เจอ (จาก 10) */ dots: number }

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** หากระดาษในภาพ: จุดมุม 4 จุด + ใช้ตำแหน่ง QR ยืนยันและบอกทิศ (ถ่ายกลับหัว/ตะแคงได้) */
export function locate(squares: Blob[], qrCorners: Point[]): Located | null {
  const qrC = { x: qrCorners.reduce((s, p) => s + p.x, 0) / 4, y: qrCorners.reduce((s, p) => s + p.y, 0) / 4 }
  const qrSide = (dist(qrCorners[0], qrCorners[1]) + dist(qrCorners[1], qrCorners[2]) + dist(qrCorners[2], qrCorners[3]) + dist(qrCorners[3], qrCorners[0])) / 4
  const expected = ((qrSide / QR_BOX.size) * CORNER_SIZE) ** 2
  const big = squares.filter((s) => s.area > expected * 0.3 && s.area < expected * 3.2)
  const small = squares.filter((s) => s.area > expected * 0.08 && s.area < expected * 0.9)
  const qrSheet = [
    { x: QR_BOX.x, y: QR_BOX.y },
    { x: QR_BOX.x + QR_BOX.size, y: QR_BOX.y },
    { x: QR_BOX.x + QR_BOX.size, y: QR_BOX.y + QR_BOX.size },
    { x: QR_BOX.x, y: QR_BOX.y + QR_BOX.size },
  ]
  // QR บอกทิศและขนาดคร่าว ๆ → เดาตำแหน่งมุมแต่ละมุม แล้วเลือกก้อนที่ใกล้
  const ux = { x: (qrCorners[1].x - qrCorners[0].x + qrCorners[2].x - qrCorners[3].x) / 2 / QR_BOX.size, y: (qrCorners[1].y - qrCorners[0].y + qrCorners[2].y - qrCorners[3].y) / 2 / QR_BOX.size }
  const uy = { x: (qrCorners[3].x - qrCorners[0].x + qrCorners[2].x - qrCorners[1].x) / 2 / QR_BOX.size, y: (qrCorners[3].y - qrCorners[0].y + qrCorners[2].y - qrCorners[1].y) / 2 / QR_BOX.size }
  const c0 = { x: QR_BOX.x + QR_BOX.size / 2, y: QR_BOX.y + QR_BOX.size / 2 }
  const guess = (p: Point) => ({ x: qrC.x + ux.x * (p.x - c0.x) + uy.x * (p.y - c0.y), y: qrC.y + ux.y * (p.x - c0.x) + uy.y * (p.y - c0.y) })
  const near = CORNERS.map((c) => {
    const g = guess(c)
    const far = (dist(c, c0) * qrSide) / QR_BOX.size
    return big
      .map((b) => ({ b, d: dist(b, g) }))
      .filter((x) => x.d < Math.max(far * 0.4, qrSide * 0.5))
      .sort((a, b) => a.d - b.d)
      .slice(0, 7)
      .map((x) => x.b)
  })
  let best: { h: H; corners: Point[]; err: number } | null = null
  for (const a of near[0])
    for (const b of near[1])
      for (const c of near[2])
        for (const d of near[3]) {
          if (a === b || a === c || a === d || b === c || b === d || c === d) continue
          const areas = [a.area, b.area, c.area, d.area]
          if (Math.max(...areas) > Math.min(...areas) * 3.5) continue
          const h = homography(CORNERS, [a, b, c, d])
          if (!h) continue
          const err = qrSheet.reduce((s, p, i) => s + dist(apply(h, p.x, p.y), qrCorners[i]), 0) / 4
          if (!best || err < best.err) best = { h, corners: [a, b, c, d], err }
        }
  if (!best || best.err > qrSide * 0.12) return null
  const { h, corners } = best
  const scale = (dist(corners[0], corners[1]) / (CORNERS[1].x - CORNERS[0].x) + dist(corners[3], corners[2]) / (CORNERS[2].x - CORNERS[3].x)) / 2

  // จุดเล็ก: ต่างจากที่คำนวณเท่าไร = กระดาษโค้งตรงนั้นเท่านั้น
  let dots = 0
  const shift = (p: Point): Point | null => {
    const g = apply(h, p.x, p.y)
    let hit: Blob | null = null
    for (const s of small) if (dist(s, g) < 22 * scale && (!hit || dist(s, g) < dist(hit, g))) hit = s
    if (!hit || hit.area < (DOT_SIZE * scale) ** 2 * 0.35) return null
    dots++
    return { x: hit.x - g.x, y: hit.y - g.y }
  }
  const zero = { x: 0, y: 0 }
  const side = (ps: Point[]) => {
    const pts = [{ y: CORNERS[0].y, d: zero }]
    for (const p of ps) {
      const d = shift(p)
      if (d) pts.push({ y: p.y, d })
    }
    pts.push({ y: CORNERS[2].y, d: zero })
    return (y: number): Point => {
      let i = 0
      while (i < pts.length - 2 && y > pts[i + 1].y) i++
      const t = (y - pts[i].y) / (pts[i + 1].y - pts[i].y)
      return { x: pts[i].d.x * (1 - t) + pts[i + 1].d.x * t, y: pts[i].d.y * (1 - t) + pts[i + 1].d.y * t }
    }
  }
  const left = side(DOTS.left)
  const right = side(DOTS.right)
  const top = shift(DOTS.top) ?? zero
  const bottom = shift(DOTS.bottom) ?? zero
  const X0 = CORNERS[0].x
  const X1 = CORNERS[1].x
  const mid = (DOTS.top.x - X0) / (X1 - X0)
  const peak = 1 / (mid * (1 - mid))
  const map: SheetMap = (x, y) => {
    const p = apply(h, x, y)
    const u = (x - X0) / (X1 - X0)
    const v = (y - CORNERS[0].y) / (CORNERS[2].y - CORNERS[0].y)
    const l = left(y)
    const r = right(y)
    const b = peak * u * (1 - u)
    return { x: p.x + l.x * (1 - u) + r.x * u + b * (top.x * (1 - v) + bottom.x * v), y: p.y + l.y * (1 - u) + r.y * u + b * (top.y * (1 - v) + bottom.y * v) }
  }
  return { map, corners, scale, dots }
}

// ── คุณภาพภาพ + วัดความเข้มแต่ละวง ────────────────────────────
export type Problem = 'far' | 'dark' | 'blur' | 'bent'
export const PROBLEM_TEXT: Record<Problem, string> = {
  far: 'ขยับกล้องเข้าใกล้อีกนิด',
  dark: 'มืดไป เปิดไฟเพิ่มหรือหลบเงา',
  blur: 'ภาพยังไม่ชัด ถือนิ่ง ๆ สักครู่',
  bent: 'กระดาษงอหรือมีของบัง วางให้เรียบ',
}

const percentile = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]
}

export function quality(img: Gray, loc: Located): Problem | null {
  if (loc.scale < 0.95) return 'far'
  const whites: number[] = []
  const widths: number[] = []
  for (const c of CORNERS) {
    const black = pixel(img, loc.map(c.x, c.y).x, loc.map(c.x, c.y).y)
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const end = loc.map(c.x + dx * CORNER_SIZE * 0.82, c.y + dy * CORNER_SIZE * 0.82)
      const white = pixel(img, end.x, end.y)
      whites.push(white)
      let grey = 0
      for (let t = 0; t < CORNER_SIZE * 0.82; t += 0.25) {
        const p = loc.map(c.x + dx * t, c.y + dy * t)
        const v = (pixel(img, p.x, p.y) - black) / Math.max(1, white - black)
        if (v > 0.2 && v < 0.8) grey += 0.25
      }
      widths.push(grey)
    }
  }
  if (percentile(whites, 0.5) < 55) return 'dark'
  if (percentile(widths, 0.5) > 4.2) return 'blur'
  if (loc.dots < 7) return 'bent'
  return null
}

/** ความเข้มของทุกวง (0 = ขาวเท่ากระดาษ · 1 = ดำสนิท) เรียงตาม groups ของกระดาษแบบนั้น */
export type Dark = {
  /** เฉลี่ยทั้งวง = ฝนกว้างแค่ไหน */
  mean: number[][]
  /** ส่วนที่เข้มที่สุดในวง = มีเส้นดินสอจริงไหม (รอยลบ/เปื้อนจางเสมอกันทั้งวง) */
  peak: number[][]
  /** เข้มรอบขอบวง = วงกลมล้อมตัวเลือก */
  rim: number[][]
}

export function measure(img: Gray, map: SheetMap, groups: Group[]): Dark {
  const inner = BUBBLE_R * 0.74
  const disc: Point[] = []
  for (let y = -inner; y <= inner; y += 1.1) for (let x = -inner; x <= inner; x += 1.1) if (x * x + y * y <= inner * inner) disc.push({ x, y })
  const circle = (r: number) => Array.from({ length: 24 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 12) * BUBBLE_R * r, y: Math.sin((i * Math.PI) / 12) * BUBBLE_R * r }))
  const ring = circle(1.42)
  const edge = [0.92, 1.04, 1.16].map(circle)
  const top = Math.max(1, Math.round(disc.length * 0.12))
  const out: Dark = { mean: [], peak: [], rim: [] }
  for (const g of groups) {
    const row = g.at.map((p) => {
      const o = map(p.x, p.y)
      const ex = map(p.x + 1, p.y)
      const ey = map(p.x, p.y + 1)
      const at = (q: Point) => pixel(img, o.x + (ex.x - o.x) * q.x + (ey.x - o.x) * q.y, o.y + (ex.y - o.y) * q.x + (ey.y - o.y) * q.y)
      const white = Math.max(20, percentile(ring.map(at), 0.75))
      const dark = disc.map((q) => 1 - Math.min(1, at(q) / white)).sort((a, b) => b - a)
      const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
      // แต่ละมุมเอาจุดเข้มสุดในแนวขอบ (วงที่วาดมือไม่ทับขอบพิมพ์พอดี)
      const rim = edge[0].map((_, i) => Math.max(...edge.map((c) => 1 - Math.min(1, at(c[i]) / white))))
      return { mean: avg(dark), peak: avg(dark.slice(0, top)), rim: percentile(rim, 0.3) }
    })
    out.mean.push(row.map((r) => r.mean))
    out.peak.push(row.map((r) => r.peak))
    out.rim.push(row.map((r) => r.rim))
  }
  return out
}

// ── ตัดสิน ────────────────────────────────────────────────────
export type GroupRead = {
  /** ok = ชัดว่าฝนวงเดียว (เต็มวงหรือไม่เต็มวงก็ได้) · blank = ไม่ได้ฝน · review = ไม่แน่ใจ ให้ครูดู */
  status: 'ok' | 'blank' | 'review'
  /** วงที่เข้มที่สุด (blank = null) */
  pick: number | null
  why?: 'faint' | 'double'
  /** ความเข้มเทียบกับรอยฝนปกติของแผ่นนี้ (0–1) */
  fill: number[]
  /** ทุกวงที่มีรอย (ไว้บอกครูว่าเห็นอะไร) */
  seen: number[]
}

/** ดำทั่ววงขนาดนี้ = ฝนแล้ว ไม่ต้องดูอย่างอื่น */
const FILLED = 0.55
/** ฝนไม่เต็มวง/ติ๊ก/กากบาท: กว้างอย่างน้อยเท่านี้ และเส้นเข้มระดับเดียวกับดินสอของแผ่นนั้น (รอยลบและรอยเปื้อนไม่ถึง) */
const PART = 0.22
const STROKE = 0.4
/** รอยเล็กกว่านั้น เช่น ขีดเส้นเดียว → ไม่เดา แต่ห้ามนับเป็นไม่ตอบเงียบ ๆ */
const HINT = 0.07
const HINT_STROKE = 0.2
/** วงกลมล้อมตัวเลือก */
const CIRCLED = 0.075

/** หักหมึกพิมพ์ออก: ตัวอักษรในวงกินหมึกไม่เท่ากัน (B มากกว่า .) */
function net(dark: number[][], groups: Group[], spread: number): number[][] {
  const base = percentile(dark.flat(), 0.4)
  const byLabel = new Map<string, number[]>()
  groups.forEach((g, i) => g.labels.forEach((l, k) => byLabel.set(l, [...(byLabel.get(l) ?? []), dark[i][k]])))
  const floor = new Map([...byLabel].map(([l, v]) => [l, v.length >= 8 ? Math.min(percentile(v, 0.35), base + spread) : base]))
  return groups.map((g, i) => g.labels.map((l, k) => Math.max(0, dark[i][k] - floor.get(l)!)))
}
/** รอยปกติของแผ่นนี้ (บางคนมือเบา บางคนใช้ปากกาดำ) */
function usual(v: number[][], over: number, least: number, few: number): number {
  const tops = v.map((x) => Math.max(...x)).filter((x) => x > over)
  return Math.max(least, tops.length >= 4 ? percentile(tops, 0.5) : few)
}

export function classify(dark: Dark, groups: Group[]): GroupRead[] {
  const mean = net(dark.mean, groups, 0.07)
  const peak = net(dark.peak, groups, 0.2)
  const rim = net(dark.rim, groups, 0.07)
  const full = usual(mean, 0.14, 0.24, 0.45)
  const pen = usual(peak, 0.12, 0.2, 0.4)
  return mean.map((v, i) => {
    const fill = v.map((x) => Math.min(1, x / full))
    const stroke = peak[i].map((x) => x / pen)
    const seen = fill.flatMap((x, k) => (x >= PART || (x >= HINT && stroke[k] >= HINT_STROKE) || rim[i][k] >= CIRCLED ? [k] : []))
    if (!seen.length) return { status: 'blank', pick: null, fill, seen }
    const pick = seen.reduce((a, k) => (fill[k] > fill[a] ? k : a))
    if (seen.length > 1) return { status: 'review', pick, why: 'double', fill, seen }
    if (fill[pick] >= FILLED || (fill[pick] >= PART && stroke[pick] >= STROKE)) return { status: 'ok', pick, fill, seen }
    return { status: 'review', pick, why: 'faint', fill, seen }
  })
}

/** เฉลี่ยหลายเฟรม (ค่ากลาง) ตัดเฟรมที่สั่น/แสงวูบ */
export function combine(frames: Dark[]): Dark {
  const mid = (of: keyof Dark) => frames[0][of].map((g, i) => g.map((_, k) => percentile(frames.map((f) => f[of][i][k]), 0.5)))
  return { mean: mid('mean'), peak: mid('peak'), rim: mid('rim') }
}

// ── สรุปเป็นคำตอบ ──────────────────────────────────────────────
export type ItemRead = {
  kind: Group['kind']
  q: number
  /** ลำดับใน groups ของกระดาษแบบนั้น */
  groups: number[]
  status: 'ok' | 'blank' | 'review'
  /** ปรนัย = A–E · ตัวเลข = ข้อความ เช่น -12.5 · วิธีทำ = คะแนน · ไม่ได้ฝน = '' */
  value: string
}

export function items(read: GroupRead[], groups: Group[]): ItemRead[] {
  const map = new Map<string, ItemRead>()
  groups.forEach((g, i) => {
    const key = `${g.kind}${g.q}`
    const it = map.get(key) ?? { kind: g.kind, q: g.q, groups: [], status: 'ok' as const, value: '' }
    it.groups.push(i)
    map.set(key, it)
  })
  for (const it of map.values()) {
    const rs = it.groups.map((i) => read[i])
    const chars = rs.map((r, c) => (r.pick === null ? '' : groups[it.groups[c]].labels[r.pick]))
    it.value = chars.join('')
    if (rs.some((r) => r.status === 'review')) it.status = 'review'
    else if (rs.every((r) => r.status === 'blank')) it.status = 'blank'
    else if (it.kind === 'num') {
      // เว้นช่องกลางตัวเลข หรือรูปแบบตัวเลขไม่ครบ → ให้ครูดู
      const last = chars.reduce((n, ch, k) => (ch ? k : n), -1)
      const gap = chars.slice(0, last + 1).some((ch) => !ch)
      it.status = gap || !/^-?(\d+(\.\d+)?|\.\d+)(\/\d+)?$/.test(it.value) ? 'review' : 'ok'
    }
  }
  return [...map.values()]
}
