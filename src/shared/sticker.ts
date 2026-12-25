import { avatarBounds, avatarPixels, HAND_ITEMS, HEADWEAR_COLORS, isSpecialJob, JOBS, OFFHAND_ITEMS, SKINS, type AvatarConfig, type HandItem, type OffhandItem } from './avatar'

/** ภาพ "สติกเกอร์นูน" จากพิกเซลเดิม: มุมมน · แต่ละชิ้นนูนแยกกัน · ขอบขาว/ทอง · เงาใต้ตัว
 *  คำนวณเป็น RGBA เองทั้งหมด (ไม่ใช้ฟิลเตอร์ของเบราว์เซอร์) ภาพจึงเหมือนกันทุกเครื่อง */
export type Border = 'white' | 'gold'
type Cells = Map<string, string>
type Shape = { kind: 'disc'; cx: number; cy: number; r: number; color: string } | { kind: 'star'; cx: number; cy: number; r: number; color: string }
/** ชิ้นที่นูนแยกกัน วาดจากหลังมาหน้า · หน่วย = ช่องพิกเซลเดิม */
type Layer = { cells: Cells; shapes?: Shape[]; /** ไม่มนมุม (ของทรงเหลี่ยม) */ square?: boolean; /** ความเข้มของเงาในตัว */ shade?: number }
/** หน้า (วาดทับด้วยเส้นคม ๆ หลังสุด) */
export type Face = { eyes: boolean; mouth: boolean; cheeks: boolean; glasses: boolean }
export type StickerSpec = { layers: Layer[]; box: { x: number; y: number; w: number; h: number }; border: Border; face: Face | null }

/** ที่ว่างรอบตัวสำหรับขอบและเงา (ช่อง) */
export const STICKER_PAD = 2
/** หน่วยย่อยต่อช่อง (ก่อนขยาย) */
const K = 8
const OUTLINE = 5

const key = (x: number, y: number) => `${x},${y}`
const EYE = '#1E1B2E'
const MOUTH = '#A0523D'
const CHEEK = '#F09A9A'
const GLASS = '#333333'
const STAR = '#FFD54A'

export function avatarSticker(c: AvatarConfig): StickerSpec {
  const px = avatarPixels(c)
  const box = avatarBounds(px)
  const skin = SKINS[c.skin]
  const shirt = c.shirtColor >= 0 ? null : (JOBS[c.job] as { shirt: string }).shirt
  const covered = c.headwear === 'hijab' || c.headwear === 'hijab_long'
  const cloth = HEADWEAR_COLORS[c.headwearColor]
  const m: Cells = new Map(px.map(([x, y, col]) => [key(x, y), col]))
  const has = (x: number, y: number, col: string) => m.get(key(x, y)) === col
  // หน้าเดิมเป็นพิกเซล → ลบออกแล้ววาดใหม่
  const face: Face = { eyes: has(4, 5, EYE) || has(4, 5, GLASS), mouth: has(5, 7, MOUTH), cheeks: covered || has(3, 6, CHEEK), glasses: c.glasses && has(5, 5, GLASS) }
  for (const [x, y, col] of [[4, 5, EYE], [7, 5, EYE], [5, 7, MOUTH], [6, 7, MOUTH], [3, 6, CHEEK], [8, 6, CHEEK]] as const) if (has(x, y, col)) m.set(key(x, y), skin)
  if (face.glasses) for (const [x, y] of [[4, 4], [7, 4], [5, 5], [6, 5], [3, 5], [8, 5]] as const) if (has(x, y, GLASS)) m.set(key(x, y), skin)

  const low: Cells = new Map()
  const mid: Cells = new Map()
  const head: Cells = new Map()
  const hand = c.hand === 'none' ? null : itemLayer(HAND_ITEMS[c.hand as HandItem]?.px ?? [])
  const offhand = c.offhand === 'none' ? null : itemLayer(OFFHAND_ITEMS[c.offhand as OffhandItem]?.px ?? [], c.offhand === 'book')
  const inItem = new Set([...(HAND_ITEMS[c.hand as HandItem]?.px ?? []), ...(OFFHAND_ITEMS[c.offhand as OffhandItem]?.px ?? [])].map(([x, y]) => key(x, y)))
  const veil = c.headwear === 'hijab_long' ? 11 : 8
  for (const [k, col] of m) {
    if (inItem.has(k)) continue
    const [x, y] = k.split(',').map(Number)
    if (y <= 7 || (covered && y <= veil && col === cloth)) head.set(k, col)
    else if (y <= 12) mid.set(k, col)
    else low.set(k, col)
  }
  const hands: Shape[] = []
  for (const x of [2, 9])
    if (mid.get(key(x, 12)) === skin) {
      mid.delete(key(x, 12))
      hands.push({ kind: 'disc', cx: x === 2 ? 2.45 : 9.55, cy: 12.45, r: 0.74, color: skin })
    }
  // แต่ละชิ้นสอดใต้ชิ้นบนอีก 1 แถว รอยต่อจะไม่โหว่
  const body = shirt ?? mid.get(key(3, 10)) ?? skin
  for (let x = 3; x <= 8; x++) {
    const belt = low.get(key(x, 13))
    if (belt) low.set(key(x, 12), belt)
    for (let y = 8; y <= (covered ? veil : 8); y++) if (!mid.has(key(x, y))) mid.set(key(x, y), body)
    mid.set(key(x, 7), mid.get(key(x, 8)) ?? body)
  }
  const layers: Layer[] = [{ cells: low }, { cells: mid }, { cells: new Map(), shapes: hands, shade: 0.4 }, { cells: head }]
  if (offhand) layers.push(offhand)
  if (hand) layers.push(hand)
  return { layers, box, border: isSpecialJob(c.job) ? 'gold' : 'white', face }
}

function itemLayer(px: readonly (readonly [number, number, string])[], square = false): Layer {
  // ไม้กายสิทธิ์: จุดเหลืองรอบปลายไม้ → ดาวดวงเดียว
  const sparkle = px.filter((p) => p[2] === '#FFF59D')
  if (!sparkle.length) return { square, cells: new Map(px.map(([x, y, col]) => [key(x, y), col])) }
  return {
    cells: new Map(px.filter((p) => p[2] !== '#FFF59D').map(([x, y, col]) => [key(x, y), col])),
    shapes: [{ kind: 'star', cx: 10.5, cy: 4.7, r: 1.75, color: STAR }],
  }
}

/** อุปกรณ์อย่างเดียว (ของแถมจากไข่) */
export function itemSticker(px: readonly (readonly [number, number, string])[], square = false): StickerSpec {
  const xs = px.map((p) => p[0])
  const ys = px.map((p) => p[1])
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { layers: [itemLayer(px, square)], box: { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 }, border: 'white', face: null }
}

/** ภาพพิกเซลแบบแถวตัวอักษร (สัตว์วิเศษ · ไข่) */
export function rowsSticker(rows: readonly string[], pal: Record<string, string>): StickerSpec {
  const cells: Cells = new Map()
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && pal[ch] && cells.set(key(x, y), pal[ch])))
  return { layers: [{ cells }], box: { x: 0, y: 0, w: rows[0].length, h: rows.length }, border: 'white', face: null }
}

// ---------- คำนวณภาพ ----------
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** ขยาย 2 เท่าแบบเก็บมุมเฉียง (Scale2x) */
function scale2x(s: Int32Array, w: number, h: number, square: boolean): Int32Array {
  const o = new Int32Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const p = s[i]
      const a = y ? s[i - w] : -1
      const b = x < w - 1 ? s[i + 1] : -1
      const c = x ? s[i - 1] : -1
      const e = y < h - 1 ? s[i + w] : -1
      const j = y * 2 * w * 2 + x * 2
      if (square) {
        o[j] = o[j + 1] = o[j + w * 2] = o[j + w * 2 + 1] = p
        continue
      }
      o[j] = c === a && c !== e && a !== b ? a : p
      o[j + 1] = a === b && a !== c && b !== e ? b : p
      o[j + w * 2] = e === c && e !== b && c !== a ? c : p
      o[j + w * 2 + 1] = b === e && b !== a && e !== c ? e : p
    }
  return o
}

/** เบลอแบบกล่อง 3 รอบ (ใกล้เคียง Gaussian · เวลาไม่ขึ้นกับรัศมี) */
function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2))
  let a = src
  let b = new Float32Array(src.length)
  const n = 1 / (2 * r + 1)
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const o = y * w
      let s = 0
      for (let x = 0; x <= r && x < w; x++) s += a[o + x]
      for (let x = 0; x < w; x++) {
        b[o + x] = s * n
        if (x + r + 1 < w) s += a[o + x + r + 1]
        if (x - r >= 0) s -= a[o + x - r]
      }
    }
    const c = pass === 0 ? new Float32Array(src.length) : a
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let y = 0; y <= r && y < h; y++) s += b[y * w + x]
      for (let y = 0; y < h; y++) {
        c[y * w + x] = s * n
        if (y + r + 1 < h) s += b[(y + r + 1) * w + x]
        if (y - r >= 0) s -= b[(y - r) * w + x]
      }
    }
    a = c
  }
  return a
}

/** เบลอเบา ๆ ด้วยแกน 5 จุด (ลบรอยหยักของขอบ) */
function soften(src: Float32Array, w: number, h: number, k: readonly [number, number, number]): Float32Array {
  const t = new Float32Array(src.length)
  const o = new Float32Array(src.length)
  const at = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[y * w + x] = k[0] * src[y * w + x] + k[1] * (src[y * w + at(x - 1, w)] + src[y * w + at(x + 1, w)]) + k[2] * (src[y * w + at(x - 2, w)] + src[y * w + at(x + 2, w)])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = k[0] * t[y * w + x] + k[1] * (t[at(y - 1, h) * w + x] + t[at(y + 1, h) * w + x]) + k[2] * (t[at(y - 2, h) * w + x] + t[at(y + 2, h) * w + x])
  return o
}

/** ระยะถึงตัวภาพที่ใกล้สุด (แบบยุคลิด · Felzenszwalb) */
function distance(mask: Float32Array, w: number, h: number): Float32Array {
  const INF = 1e9
  const d = new Float32Array(w * h)
  for (let i = 0; i < d.length; i++) d[i] = mask[i] > 0.5 ? 0 : INF
  const n = Math.max(w, h)
  const f = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  const line = (off: number, step: number, len: number) => {
    for (let q = 0; q < len; q++) f[q] = d[off + q * step]
    let k = 0
    v[0] = 0
    z[0] = -INF
    z[1] = INF
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      while (s <= z[k]) {
        k--
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      }
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++
      d[off + q * step] = (q - v[k]) ** 2 + f[v[k]]
    }
  }
  for (let x = 0; x < w; x++) line(x, w, h)
  for (let y = 0; y < h; y++) line(y * w, 1, w)
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i])
  return d
}

const starPoints = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const q = i % 2 ? r * 0.5 : r
    return [cx + Math.cos(a) * q, cy + Math.sin(a) * q] as const
  })
function inside(pts: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let r = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r
  }
  return r
}

/** สีของชิ้นหนึ่งบนตารางย่อย (-1 = ว่าง) */
function rasterLayer(l: Layer, box: StickerSpec['box'], w: number, h: number): Int32Array {
  const [cw, ch] = [w / K, h / K]
  let g: Int32Array = new Int32Array(cw * ch).fill(-1)
  const [ox, oy] = [box.x - STICKER_PAD, box.y - STICKER_PAD]
  for (const [k, col] of l.cells) {
    const [x, y] = k.split(',').map(Number)
    if (x - ox >= 0 && x - ox < cw && y - oy >= 0 && y - oy < ch) g[(y - oy) * cw + x - ox] = parseInt(col.slice(1), 16)
  }
  const sq = !!l.square
  g = scale2x(scale2x(scale2x(g, cw, ch, sq), cw * 2, ch * 2, sq), cw * 4, ch * 4, sq)
  for (const s of l.shapes ?? []) {
    const col = parseInt(s.color.slice(1), 16)
    const pts = s.kind === 'star' ? starPoints(s.cx, s.cy, s.r) : null
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / K + ox
        const v = (y + 0.5) / K + oy
        if (pts ? inside(pts, u, v) : (u - s.cx) ** 2 + (v - s.cy) ** 2 <= s.r ** 2) g[y * w + x] = col
      }
  }
  return g
}

const GOLD: [number, [number, number, number]][] = [[0, rgb('#FFF3B0')], [0.25, rgb('#F5C542')], [0.5, rgb('#B97A0F')], [0.75, rgb('#FFE27A')], [1, rgb('#D99A1C')]]
function gold(t: number): [number, number, number] {
  let i = 0
  while (i < GOLD.length - 2 && t > GOLD[i + 1][0]) i++
  const [a, ca] = GOLD[i]
  const [b, cb] = GOLD[i + 1]
  const f = clamp((t - a) / (b - a))
  return [ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f]
}

/** จุดอ่านค่าแบบไล่ระดับเมื่อขยาย m เท่า: ช่องซ้าย ช่องขวา และน้ำหนักช่องขวา */
function steps(n: number, m: number) {
  const lo = new Int32Array(n * m)
  const hi = new Int32Array(n * m)
  const f = new Float32Array(n * m)
  for (let i = 0; i < n * m; i++) {
    const v = Math.min(n - 1, Math.max(0, (i + 0.5) / m - 0.5))
    lo[i] = v | 0
    hi[i] = Math.min(n - 1, lo[i] + 1)
    f[i] = v - lo[i]
  }
  return { lo, hi, f }
}

/** วาดสติกเกอร์ (ยังไม่มีหน้า) · m = ความละเอียด (ภาพ 8·m พิกเซลต่อช่อง) · ขนาดรวมที่ว่างรอบตัวแล้ว
 *  แสงเงาคิดบนตารางย่อย 8 จุดต่อช่อง แล้วขยายตอนรวมภาพ → เร็ว และขอบยังคม */
export function renderSticker(spec: StickerSpec, m: number): { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const w = (spec.box.w + 2 * STICKER_PAD) * K
  const h = (spec.box.h + 2 * STICKER_PAD) * K
  const n = w * h
  const W = w * m
  const H = h * m

  // แสงจากซ้ายบน
  const [az, el] = [(232 * Math.PI) / 180, (42 * Math.PI) / 180]
  const L = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)]
  const hl = Math.hypot(L[0], L[1], L[2] + 1)
  const [hx, hy, hz] = [L[0] / hl, L[1] / hl, (L[2] + 1) / hl]
  const flat = 1.05 * hz ** 38

  const layers = spec.layers
    .filter((l) => l.cells.size || l.shapes?.length)
    .map((l) => {
      const g = rasterLayer(l, spec.box, w, h)
      const [r, gr, b, solid] = [0, 1, 2, 3].map(() => new Float32Array(n))
      let [x0, y0, x1, y1] = [w, h, 0, 0]
      for (let i = 0; i < n; i++)
        if (g[i] >= 0) {
          r[i] = ((g[i] >> 16) & 255) / 255
          gr[i] = ((g[i] >> 8) & 255) / 255
          b[i] = (g[i] & 255) / 255
          solid[i] = 1
          const x = i % w
          const y = (i / w) | 0
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      const edge = soften(solid, w, h, [0.3, 0.24, 0.11])
      const hill = blur(solid, w, h, 3.2)
      // เงาที่ทาบลงบนชิ้นล่าง · ด้านล่างขวามืดลง · แสงสะท้อน
      const cast = blur(solid, w, h, 1.4)
      const dark = new Float32Array(n)
      const shine = new Float32Array(n)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x
          if (edge[i] <= 0) continue
          const far = x + 4 < w && y + 5 < h ? (hill[i + 3 + 4 * w] + hill[i + 4 + 4 * w] + hill[i + 3 + 5 * w] + hill[i + 4 + 5 * w]) / 4 : 0
          dark[i] = clamp(clamp((edge[i] - 0.5) * 3.2 + 0.5) - Math.min(1, far * 1.3)) * 0.85 * (l.shade ?? 1)
          const gx = (hill[i + 1] - hill[i - 1]) * 4.5
          const gy = (hill[i + w] - hill[i - w]) * 4.5
          shine[i] = gx || gy ? Math.min(1, 1.05 * Math.max(0, (hz - gx * hx - gy * hy) / Math.sqrt(gx * gx + gy * gy + 1)) ** 38) : flat
        }
      const C = [0.44, 0.24, 0.04] as const
      return { r: soften(r, w, h, C), g: soften(gr, w, h, C), b: soften(b, w, h, C), k: soften(solid, w, h, C), edge, cast, dark, shine, box: [Math.max(0, x0 - 6), Math.max(0, y0 - 6), Math.min(w, x1 + 7), Math.min(h, y1 + 9)] }
    })

  // ผลลัพธ์แบบ premultiplied 0–1
  const out = new Float32Array(W * H * 4)
  const over = (i: number, r: number, g: number, b: number, a: number) => {
    const k = 1 - a
    out[i] = r * a + out[i] * k
    out[i + 1] = g * a + out[i + 1] * k
    out[i + 2] = b * a + out[i + 2] * k
    out[i + 3] = a + out[i + 3] * k
  }
  const X = steps(w, m)
  const Y = steps(h, m)

  // ขอบสติกเกอร์ + เงาใต้ตัว
  const union = new Float32Array(n)
  for (const l of layers) for (let i = 0; i < n; i++) if (l.edge[i] > union[i]) union[i] = l.edge[i]
  const near = distance(union, w, h)
  const body = near.map((d) => clamp(OUTLINE - d + 0.5))
  const soft = blur(body, w, h, 2.8)
  const under = new Float32Array(n)
  for (let y = 4; y < h; y++) for (let x = 1; x < w; x++) under[y * w + x] = soft[(y - 4) * w + x - 1] * 0.42
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [a, b, c, d] = [Y.lo[y] * w + X.lo[x], Y.lo[y] * w + X.hi[x], Y.hi[y] * w + X.lo[x], Y.hi[y] * w + X.hi[x]]
      const [fx, fy] = [X.f[x], Y.f[y]]
      const mix = (s: Float32Array) => (s[a] * (1 - fx) + s[b] * fx) * (1 - fy) + (s[c] * (1 - fx) + s[d] * fx) * fy
      const i = (y * W + x) * 4
      const s = mix(under)
      if (s > 0.002) over(i, 0.05, 0.12, 0.09, s)
      const e = clamp((OUTLINE - mix(near)) * m + 0.5)
      if (!e) continue
      if (spec.border === 'gold') {
        const c3 = gold((x / W + y / H) / 2)
        over(i, c3[0] / 255, c3[1] / 255, c3[2] / 255, e)
      } else over(i, 1, 1, 1, e)
    }

  const drop = Math.round(1.6 * m)
  for (const l of layers) {
    const [bx0, by0, bx1, by1] = l.box
    for (let y = by0 * m; y < by1 * m; y++) {
      const [ya, yb, fy] = [Y.lo[y] * w, Y.hi[y] * w, Y.f[y]]
      const sy = y - drop
      const [sa, sb, sf] = sy >= 0 ? [Y.lo[sy] * w, Y.hi[sy] * w, Y.f[sy]] : [0, 0, 0]
      for (let x = bx0 * m; x < bx1 * m; x++) {
        const xa = X.lo[x]
        const xb = X.hi[x]
        const fx = X.f[x]
        const i = (y * W + x) * 4
        const c = l.cast
        const s = sy >= 0 ? ((c[sa + xa] * (1 - fx) + c[sa + xb] * fx) * (1 - sf) + (c[sb + xa] * (1 - fx) + c[sb + xb] * fx) * sf) * 0.38 : 0
        if (s > 0.002) over(i, 0.106, 0.078, 0.25, s * out[i + 3])
        const [p00, p01, p10, p11] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy]
        const [i0, i1, i2, i3] = [ya + xa, ya + xb, yb + xa, yb + xb]
        const e = l.edge
        const al = clamp((e[i0] * p00 + e[i1] * p01 + e[i2] * p10 + e[i3] * p11 - 0.5) * 3.2 * m + 0.5)
        if (al <= 0) continue
        const at = (q: Float32Array) => q[i0] * p00 + q[i1] * p01 + q[i2] * p10 + q[i3] * p11
        const k = at(l.k)
        const q = k > 0.02 ? 1 / k : 0
        const dk = at(l.dark)
        const sp = at(l.shine)
        // คงสีเดิมไว้ ไม่ให้ผิวเป็นสีเทา
        const cr = at(l.r) * q * (1 - dk * 0.55)
        const cg = at(l.g) * q * (1 - dk * 0.62)
        const cb = at(l.b) * q * (1 - dk * 0.45)
        over(i, clamp(cr + (1 - cr) * sp), clamp(cg + (1 - cg) * sp), clamp(cb + (1 - cb) * sp), al)
      }
    }
  }

  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < data.length; i += 4) {
    const a = out[i + 3]
    if (a <= 0) continue
    data[i] = (out[i] / a) * 255
    data[i + 1] = (out[i + 1] / a) * 255
    data[i + 2] = (out[i + 2] / a) * 255
    data[i + 3] = a * 255
  }
  return { w: W, h: H, data }
}
