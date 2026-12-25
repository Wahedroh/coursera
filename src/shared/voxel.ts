import { avatarBounds, avatarPixels, HAIR_COLORS, HAND_ITEMS, HEADWEAR_COLORS, JOBS, OFFHAND_ITEMS, OUTFIT_COLORS, SKINS, type AvatarConfig, type HandItem, type OffhandItem } from './avatar'

/** ตัวละคร "บล็อก 3 มิติ" จากพิกเซลเดิม — คำนวณรูปสี่เหลี่ยมที่ต้องวาดเอง ไม่ใช้ไลบรารี 3 มิติ
 *  แกน: x ไปทางขวา · y ลงล่าง (เหมือนพิกเซลเดิม) · z เข้าหาคนดู (z=0 คือครึ่งหน้า, z=-1 คือครึ่งหลัง) */
type Px = readonly [x: number, y: number, color: string]
type Side = 'front' | 'back' | 'left' | 'right' | 'top'
/** ลายบนผิว (ตา ปาก แว่น) · หน่วยเป็นช่อง · u = x ของด้านหน้า หรือ z ของด้านข้าง */
type Decal = { side: Side; u0: number; v0: number; u1: number; v1: number; color: string; alpha?: number }
type Box = { x: number; y: number; w: number; h: number }
type Model = { cells: Map<string, string>; decals: Decal[]; box: Box; /** ขนาดเท้าสำหรับเงาที่พื้น */ shadow: Shadow | null }
type Shadow = { rx: number; rz: number }
type Face = { x: number; y: number; z: number; side: Side; color: string; open: number; marks: Decal[] }
/** พร้อมวาด: ผิวที่มองเห็นได้ทั้งหมด (คิดเงาซอกไว้แล้ว) */
export type VoxelArt = { faces: Face[]; box: Box; shadow: Shadow | null }
export type Quad = { p: [number, number][]; color: string; alpha: number; block: boolean }

/** มุมมองปกติ: หันหน้าเยื้องซ้ายเล็กน้อย มองจากด้านบนนิดหน่อย */
export const YAW = -0.42
const PITCH = 0.3

const key = (x: number, y: number, z: number) => `${x},${y},${z}`
const EYE = '#1E1B2E'
const MOUTH = '#A0523D'
const CHEEK = '#F09A9A'
const GLASS = '#333333'
const STAR = '#FFD54A'

class Builder {
  cells = new Map<string, string>()
  decals: Decal[] = []
  put(x: number, y: number, z0: number, z1: number, c: string) {
    for (let z = z0; z <= z1; z++) this.cells.set(key(x, y, z), c)
  }
  /** ด้านหน้าสีหนึ่ง ข้างหลังอีกสี */
  slab(x: number, y: number, z0: number, z1: number, front: string, rest: string) {
    this.put(x, y, z0, z1 - 1, rest)
    this.put(x, y, z1, z1, front)
  }
  mark(side: Side, u0: number, v0: number, u1: number, v1: number, color: string, alpha = 1) {
    this.decals.push({ side, u0, v0, u1, v1, color, alpha })
  }
}

/** ช่วงที่ติดกันในแถวเดียวกัน */
function runs(row: [number, string][]): [number, string][][] {
  const out: [number, string][][] = []
  for (const c of row.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last && last[last.length - 1][0] === c[0] - 1) last.push(c)
    else out.push([c])
  }
  return out
}
const common = (cs: string[]) => {
  const n = new Map<string, number>()
  for (const c of cs) n.set(c, (n.get(c) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0][0]
}
/** ความลึกของส่วนที่ทรงเท่ากันรอบตัว (หมวก ร่ม) จากความกว้าง */
const around = (w: number): [number, number] => [-Math.ceil(w / 2), Math.floor(w / 2) - 1]

function handItem(b: Builder, id: HandItem, z: number) {
  const px: readonly Px[] = HAND_ITEMS[id].px
  if (id === 'umbrella' || id === 'balloon') {
    const rows = new Map<number, [number, string][]>()
    for (const [x, y, c] of px) rows.set(y, [...(rows.get(y) ?? []), [x, c]])
    for (const [y, r] of rows)
      for (const run of runs(r)) {
        const half = (run.length - 1) >> 1
        // ลูกโป่ง: จุดขาวคือแสงสะท้อน อยู่ด้านหน้าอย่างเดียว
        for (const [x, c] of run) b.slab(x, y, z - half, z + half, c, common(run.map((q) => q[1])))
      }
    return
  }
  if (id === 'wand') {
    for (const [x, y, c] of px) if (x === 10 && y >= 6) b.put(x, y, z, z, c)
    for (const [x, y] of [[10, 2], [9, 3], [10, 3], [11, 3], [10, 4], [10, 5]] as const) b.put(x, y, z, z, y === 5 ? '#6D4C41' : STAR)
    b.put(10, 3, z - 1, z + 1, STAR)
    return
  }
  for (const [x, y, c] of px) b.put(x, y, z, z, c)
}
function offhandItem(b: Builder, id: OffhandItem, z: number) {
  const px: readonly Px[] = OFFHAND_ITEMS[id].px
  for (const [x, y, c] of px) {
    if (id === 'book') {
      b.put(x, y, z - 2, z - 2, '#6A1B9A')
      b.put(x, y, z - 1, z - 1, '#F7F7F7')
      b.put(x, y, z, z, c === '#F7F7F7' ? '#6A1B9A' : c)
    } else b.put(x, y, z, z, c)
  }
}

function drawFace(b: Builder, f: { eyes: boolean; mouth: boolean; cheeks: boolean; covered: boolean; glasses: boolean }) {
  if (f.cheeks)
    for (const [u0, u1] of f.covered ? [[4, 4.55], [7.45, 8]] : [[3.1, 3.95], [8.05, 8.9]]) b.mark('front', u0, 6.45, u1, 6.95, '#F0797D', 0.6)
  if (f.eyes)
    for (const x of [4.05, 7.05]) {
      b.mark('front', x, 4.95, x + 0.9, 6.35, '#231A33')
      b.mark('front', x + 0.1, 5.08, x + 0.5, 5.5, '#FFFFFF')
      b.mark('front', x + 0.55, 5.95, x + 0.78, 6.2, '#FFFFFF', 0.75)
    }
  if (f.mouth) {
    b.mark('front', 5.25, 6.9, 6.75, 7.15, '#7A2B2B')
    b.mark('front', 5.5, 7.15, 6.5, 7.48, '#C24A45')
  }
  if (f.glasses) {
    const t = 0.24
    for (const [x0, x1] of [[3.5, 5.5], [6.5, 8.5]]) {
      b.mark('front', x0, 4.65, x1, 6.65, '#CFE8FF', 0.28)
      b.mark('front', x0, 4.65, x1, 4.65 + t, '#26222F')
      b.mark('front', x0, 6.65 - t, x1, 6.65, '#26222F')
      b.mark('front', x0, 4.65, x0 + t, 6.65, '#26222F')
      b.mark('front', x1 - t, 4.65, x1, 6.65, '#26222F')
    }
    b.mark('front', 5.5, 5.35, 6.5, 5.35 + t, '#26222F')
    b.mark('front', 3, 5.2, 3.5, 5.2 + t, '#26222F')
    b.mark('front', 8.5, 5.2, 9, 5.2 + t, '#26222F')
    for (const s of ['left', 'right'] as const) b.mark(s, 0, 5.2, 3, 5.2 + t, '#26222F')
  }
}

export function avatarModel(c: AvatarConfig): Model {
  const b = new Builder()
  const px = avatarPixels(c)
  const box = avatarBounds(px)
  const job = JOBS[c.job] as { shirt: string; hat?: unknown; hidesHair?: boolean; robe?: boolean }
  const skin = SKINS[c.skin]
  const covered = c.headwear === 'hijab' || c.headwear === 'hijab_long'
  const cloth = HEADWEAR_COLORS[c.headwearColor]
  const shirt = c.shirtColor >= 0 ? OUTFIT_COLORS[c.shirtColor] : job.shirt
  const f = c.gender === 'f'
  const items = new Set([...(HAND_ITEMS[c.hand as HandItem]?.px ?? []), ...(OFFHAND_ITEMS[c.offhand as OffhandItem]?.px ?? [])].map(([x, y]) => `${x},${y}`))
  const m = new Map<string, string>()
  // ใต้อุปกรณ์ยังมีตัวละครอยู่ → ใช้พิกเซลที่ไม่ถืออุปกรณ์
  for (const [x, y, col] of items.size ? avatarPixels({ ...c, hand: 'none', offhand: 'none' }) : px) m.set(`${x},${y}`, col)
  const at = (x: number, y: number) => m.get(`${x},${y}`)
  const hairShown = !covered && !job.hidesHair
  const hair = covered ? cloth : job.hidesHair ? (at(2, 5) ?? skin) : HAIR_COLORS[c.hairColor]

  // ผมที่ชี้ขึ้น/มวยผม ไม่ทะลุหมวก
  if (c.headwear !== 'none' || (job.hat && c.job !== 'hero' && c.job !== 'musician')) for (const [k, col] of m) if (Number(k.split(',')[1]) <= 1 && col === hair && hairShown) m.delete(k)

  // ---------- หน้า: ลบพิกเซลเดิมแล้ววาดใหม่ ----------
  const face = { eyes: at(4, 5) === EYE || at(4, 5) === GLASS, mouth: at(5, 7) === MOUTH, cheeks: covered || at(3, 6) === CHEEK, covered, glasses: c.glasses && at(5, 5) === GLASS }
  const side = covered || c.hair === 'long' || c.hair === 'bob' ? hair : skin
  for (const [x, y, col] of [[4, 5, EYE], [7, 5, EYE], [5, 7, MOUTH], [6, 7, MOUTH], [3, 6, CHEEK], [8, 6, CHEEK]] as const) if (at(x, y) === col) m.set(`${x},${y}`, skin)
  if (c.glasses)
    for (const [x, y] of [[4, 4], [7, 4], [5, 5], [6, 5], [3, 5], [8, 5]] as const) if (at(x, y) === GLASS) m.set(`${x},${y}`, x === 3 || x === 8 ? (hairShown || covered ? side : skin) : skin)
  drawFace(b, face)

  // ---------- ขา กระโปรง รองเท้า ----------
  for (let y = 13; y <= 18; y++)
    for (let x = 2; x <= 9; x++) {
      const col = at(x, y)
      if (!col) continue
      const bare = f && !c.longSkirt && !job.robe
      if (y === 18) b.put(x, y, bare ? -1 : -2, bare ? 1 : 2, col)
      else if (bare && y >= 15) b.put(x, y, -1, 0, col)
      else if (f && y >= 14) b.put(x, y, -3, 2, col)
      else b.slab(x, y, -2, 1, col, at(3, y) ?? col)
    }

  // ---------- ตัวและแขน ----------
  const longHair = hairShown && c.hair === 'long'
  for (let y = 8; y <= 12; y++) {
    const line = [3, 4, 5, 6, 7, 8].map((x) => at(x, y) ?? shirt)
    const back = new Set(line).size === 1 ? line[0] : shirt
    line.forEach((col, i) => b.slab(3 + i, y, -2, 1, col, back))
    for (const x of [2, 9]) {
      const lock = longHair && y <= 9
      b.put(x, y, -1, 0, lock ? shirt : (at(x, y) ?? shirt))
      if (lock) b.put(x, y, 1, 1, hair)
    }
    if (longHair && y <= 10) for (let x = 2; x <= 9; x++) b.put(x, y, -3, -3, hair)
  }
  if (covered)
    for (let y = 8; y <= (c.headwear === 'hijab_long' ? 11 : 8); y++) for (let x = y === 11 ? 3 : 2; x <= (y === 11 ? 8 : 9); x++) b.put(x, y, -3, 2, cloth)
  if (c.job === 'hero') for (let y = 8; y <= 16; y++) for (let x = 1; x <= 10; x++) b.put(x, y, -4, -4, at(1, 12) ?? '#E53935')

  // ---------- หัว ----------
  for (let y = 3; y <= 7; y++) {
    const nape = y === 7 && hairShown && !['long', 'bob'].includes(c.hair)
    for (let x = 3; x <= 8; x++) {
      const front = at(x, y) ?? skin
      const inner = hairShown ? (y === 3 ? (front === skin ? hair : front) : skin) : hair
      b.slab(x, y, -3, 2, front, inner)
      if (hairShown && y > 3 && !nape) b.put(x, y, -3, -1, hair)
    }
    for (const x of [2, 9]) {
      const col = at(x, y)
      if (!col) continue
      const tail = hairShown && c.hair === 'ponytail' && x === 9 && y <= 5 && col === hair
      if (c.job === 'musician' && c.headwear === 'none' && y >= 4 && y <= 6) b.put(x, y, -1, 1, col)
      else if (tail) b.put(x, y, -3, -2, col)
      else b.put(x, y, -3, hairShown ? 1 : 2, col)
    }
    // ปีกหมวกนิรภัย
    if (y === 3 && c.headwear === 'none' && (c.job === 'engineer' || c.job === 'firefighter')) for (let x = 2; x <= 9; x++) b.put(x, 3, -4, 3, at(x, 3)!)
    // หางม้า · ปลายผ้าคาดหัวนินจา
    for (const x of [10, 11]) if (at(x, y)) b.put(x, y, -3, -2, at(x, y)!)
  }
  for (let y = -2; y <= 2; y++) {
    const row = [...m].map(([k, col]) => [...k.split(',').map(Number), col] as [number, number, string]).filter((q) => q[1] === y).map((q): [number, string] => [q[0], q[2]])
    if (c.job === 'musician' && c.headwear === 'none') {
      // หูฟัง: สายคาดพาดบนผม
      if (y === 2) for (let x = 3; x <= 8; x++) b.put(x, 2, -3, 2, hair)
      if (y === 1) for (let x = 2; x <= 9; x++) b.put(x, 1, -1, 0, '#333333')
      if (y >= 1) for (const x of [2, 9]) b.put(x, y, -1, 0, '#333333')
      if (y === 2) for (const x of [2, 9]) b.put(x, 3, -1, 0, '#333333')
      continue
    }
    if (c.job === 'royal' && c.headwear === 'none' && y <= 1) {
      // มงกุฎเป็นวง มียอดรอบด้าน
      for (let x = 3; x <= 8; x++)
        for (let z = -3; z <= 2; z++) {
          if (x > 3 && x < 8 && z > -3 && z < 2) continue
          if (y === 1) b.put(x, 1, z, z, z === 2 && x === 5 ? '#E53935' : '#F2C14E')
          if (y === 0 && (x + z) % 2 === 0) b.put(x, 0, z, z, '#F2C14E')
        }
      continue
    }
    for (const run of runs(row)) {
      const base = common(run.map((q) => q[1]))
      const spike = run.length < 2 && c.hair === 'spiky' && run[0][1] === hair
      const [z0, z1] = spike ? [-2, 1] : run.length < 4 ? [-1, 0] : around(Math.min(run.length, (base === hair && hairShown) || (job.hidesHair && c.headwear === 'none') ? 6 : 10))
      for (const [x, col] of run) b.slab(x, y, z0, z1, col, base)
    }
  }

  // ---------- อุปกรณ์: ยื่นมือมาข้างหน้า ----------
  if (c.hand !== 'none') {
    b.put(9, 12, 1, 2, skin)
    handItem(b, c.hand as HandItem, 2)
  }
  if (c.offhand !== 'none') {
    b.put(2, 12, 1, 2, skin)
    offhandItem(b, c.offhand as OffhandItem, 2)
  }
  return { cells: b.cells, decals: b.decals, box, shadow: f && (c.longSkirt || job.robe) ? { rx: 4, rz: 3 } : { rx: 3.3, rz: 2.6 } }
}

/** อุปกรณ์อย่างเดียว (ของแถมจากไข่) */
export function itemModel(id: HandItem | OffhandItem): Model {
  const b = new Builder()
  if (id in HAND_ITEMS) handItem(b, id as HandItem, 0)
  else offhandItem(b, id as OffhandItem, 1)
  const at = [...b.cells.keys()].map((k) => k.split(',').map(Number))
  const [x, y] = [Math.min(...at.map((q) => q[0])), Math.min(...at.map((q) => q[1]))]
  return { cells: b.cells, decals: [], box: { x, y, w: Math.max(...at.map((q) => q[0])) - x + 1, h: Math.max(...at.map((q) => q[1])) - y + 1 }, shadow: null }
}

/** ส่วนที่แตะพื้น (2 แถวล่าง) */
function footing(b: Builder, rows: readonly string[]): Shadow {
  const s = { rx: 1, rz: 1 }
  for (const k of b.cells.keys()) {
    const [x, y, z] = k.split(',').map(Number)
    if (y < rows.length - 2) continue
    s.rx = Math.max(s.rx, Math.abs(x + 0.5 - rows[0].length / 2) + 0.5)
    s.rz = Math.max(s.rz, Math.abs(z + 0.5) + 0.5)
  }
  return s
}

/** สัตว์วิเศษจากภาพแถวตัวอักษร: ตัวหนากลาง ขอบบางกว่า 1 ช่อง */
export function rowsModel(rows: readonly string[], pal: Record<string, string>): Model {
  const b = new Builder()
  const on = (x: number, y: number) => !!pal[rows[y]?.[x] ?? '.']
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (!on(x, y)) return
      const n = [on(x - 1, y), on(x + 1, y), on(x, y - 1), on(x, y + 1)].filter(Boolean).length
      const speck = n === 0
      const half = speck ? 0 : n === 4 ? 2 : 1
      b.put(x, y, -half, half, pal[ch])
    }),
  )
  return { cells: b.cells, decals: [], box: { x: 0, y: 0, w: rows[0].length, h: rows.length }, shadow: footing(b, rows) }
}

/** ทรงกลมรอบแกนตั้ง (ไข่) */
export function roundModel(rows: readonly string[], pal: Record<string, string>, base: string): Model {
  const b = new Builder()
  rows.forEach((r, y) => {
    const xs = [...r].map((ch, x) => (ch === '.' ? -1 : x)).filter((x) => x >= 0)
    const mid = (xs[0] + xs[xs.length - 1] + 1) / 2
    const rad = xs.length / 2
    for (const x of xs)
      for (let z = -Math.ceil(rad); z < rad; z++) {
        if ((x + 0.5 - mid) ** 2 + (z + 0.5) ** 2 > rad * rad + 0.3) continue
        // จุดบนเปลือก: ด้านหน้าตามภาพ ด้านข้างหมุนภาพไป
        const ch = z >= 0 ? r[x] : r[xs[0] + ((x + z + 40) % xs.length)]
        b.put(x, y, z, z, pal[ch] && ch !== 'k' ? pal[ch] : base)
      }
  })
  return { cells: b.cells, decals: [], box: { x: 0, y: 0, w: rows[0].length, h: rows.length }, shadow: footing(b, rows) }
}

// ---------- แสงและการฉายภาพ ----------
const SIDES: Record<Side, readonly [number, number, number]> = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, -1, 0] }
const ALL = Object.keys(SIDES) as Side[]

/** ทิศสุ่มคงที่ครึ่งทรงกลม ใช้วัดว่าผิวอยู่ในซอกแค่ไหน */
const RAYS = Array.from({ length: 48 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 48
  const r = Math.sqrt(1 - y * y)
  const a = i * 2.399963
  return [Math.cos(a) * r, y, Math.sin(a) * r] as const
})

/** หาผิวด้านนอกทั้งหมด + ความโล่งของแต่ละผิว (0–1) */
export function bake(m: Model): VoxelArt {
  const pos = [...m.cells].map(([k, color]) => ({ q: k.split(',').map(Number), color }))
  // ตารางเลขแทน Map ตอนยิงรังสี (เร็วกว่ามาก)
  const lo = [0, 1, 2].map((i) => Math.min(...pos.map((p) => p.q[i])) - 1)
  const n = [0, 1, 2].map((i) => Math.max(...pos.map((p) => p.q[i])) + 2 - lo[i])
  const solid = new Uint8Array(n[0] * n[1] * n[2])
  const hit = (x: number, y: number, z: number) => {
    const [a, b, c] = [x - lo[0], y - lo[1], z - lo[2]]
    return a >= 0 && b >= 0 && c >= 0 && a < n[0] && b < n[1] && c < n[2] && solid[(b * n[2] + c) * n[0] + a] === 1
  }
  for (const { q } of pos) solid[((q[1] - lo[1]) * n[2] + q[2] - lo[2]) * n[0] + q[0] - lo[0]] = 1

  const faces: Face[] = []
  for (const { q, color } of pos) {
    const [x, y, z] = q
    for (const side of ALL) {
      const d = SIDES[side]
      if (hit(x + d[0], y + d[1], z + d[2])) continue
      let open = 0
      let all = 0
      const [ox, oy, oz] = [x + 0.5 + d[0] * 0.52, y + 0.5 + d[1] * 0.52, z + 0.5 + d[2] * 0.52]
      for (const r of RAYS) {
        const w = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]
        if (w <= 0.05) continue
        all += w
        let free = 1
        for (let t = 0.7; t < 5; t += 0.7)
          if (hit(Math.floor(ox + r[0] * t), Math.floor(oy + r[1] * t), Math.floor(oz + r[2] * t))) {
            free = t / 7
            break
          }
        open += w * free
      }
      faces.push({ x, y, z, side, color, open: open / all, marks: [] })
    }
  }
  // ลายบนผิวหน้า: ตัดตามช่องที่อยู่ (ด้านหน้าใช้เฉพาะช่องหน้าสุดของหัว)
  for (const face of faces) {
    if (!m.decals.length || face.side === 'back' || face.side === 'top') continue
    if (face.side === 'front' ? face.z !== 2 : face.x !== (face.side === 'left' ? 3 : 8) && face.x !== (face.side === 'left' ? 2 : 9)) continue
    if (face.side === 'front' && (face.x < 3 || face.x > 8)) continue
    const u = face.side === 'front' ? face.x : face.z
    for (const d of m.decals) {
      if (d.side !== face.side) continue
      const [u0, u1, v0, v1] = [Math.max(d.u0, u), Math.min(d.u1, u + 1), Math.max(d.v0, face.y), Math.min(d.v1, face.y + 1)]
      if (u1 > u0 && v1 > v0) face.marks.push({ ...d, u0, u1, v0, v1 })
    }
  }
  return { faces, box: m.box, shadow: m.shadow }
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** ปรับสว่าง: >1 เข้าหาขาว · <1 เข้าหาน้ำเงินเข้ม (เงาไม่เป็นสีเทา) */
export function lit(hex: string, k: number): string {
  const c = rgb(hex)
  const to = k > 1 ? [255, 255, 255] : [30, 22, 66]
  const t = k > 1 ? Math.min(1, k - 1) : Math.min(1, 1 - k)
  return `rgb(${c.map((v, i) => Math.round(v + (to[i] - v) * t)).join(',')})`
}

/** จุดบนจอ (หน่วยช่อง · แกนกลางตัวที่พื้น = 0,0 · y ลงล่าง) */
export function project(box: Box, yaw: number, x: number, y: number, z: number): [number, number] {
  const px = x - box.x - box.w / 2
  const up = box.y + box.h - y
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
  const zz = z * c - px * s
  return [px * c + z * s, -(up * Math.cos(PITCH) - zz * Math.sin(PITCH))]
}

/** สี่เหลี่ยมทั้งหมดที่เห็นจากมุมนี้ เรียงจากไกลมาใกล้ (วาดตามลำดับได้เลย) */
export function quads(art: VoxelArt, yaw: number): Quad[] {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
  // ช่องขนาดเท่ากันบนตาราง: เรียงตามแกนทีละแกนตามทิศที่เข้าหาคนดู = ลำดับบังกันถูกต้องเสมอ
  const [dx, dz] = [-s >= 0 ? 1 : -1, c >= 0 ? 1 : -1]
  const seen = art.faces.filter((f) => {
    const d = SIDES[f.side]
    return f.side === 'top' || d[2] * c - d[0] * s > 1e-6
  })
  seen.sort((a, b) => b.y - a.y || (a.x - b.x) * dx || (a.z - b.z) * dz)
  const bright: Record<Side, number> = { front: 0, back: 0, left: 0, right: 0, top: 1.1 }
  for (const side of ['front', 'back', 'left', 'right'] as const) {
    const d = SIDES[side]
    const n = [d[0] * c + d[2] * s, d[2] * c - d[0] * s]
    // แสงจากซ้ายบนด้านหน้า
    bright[side] = 0.76 + 0.33 * Math.max(0, -0.5 * n[0] + 0.62 * n[1])
  }
  const out: Quad[] = []
  const P = (x: number, y: number, z: number) => project(art.box, yaw, x, y, z)
  for (const f of seen) {
    const { x, y, z } = f
    const k = bright[f.side] * (0.62 + 0.38 * f.open)
    const at = (u: number, v: number) => (f.side === 'front' ? P(u, v, z + 1) : f.side === 'back' ? P(u, v, z) : f.side === 'left' ? P(x, v, u) : f.side === 'right' ? P(x + 1, v, u) : P(u, y, v))
    const u = f.side === 'left' || f.side === 'right' ? z : x
    const v = f.side === 'top' ? z : y
    out.push({ p: [at(u, v), at(u + 1, v), at(u + 1, v + 1), at(u, v + 1)], color: lit(f.color, k), alpha: 1, block: true })
    for (const m of f.marks) out.push({ p: [at(m.u0, m.v0), at(m.u1, m.v0), at(m.u1, m.v1), at(m.u0, m.v1)], color: lit(m.color, Math.min(1, k + 0.05)), alpha: m.alpha ?? 1, block: false })
  }
  return out
}

/** กรอบภาพบนจอ (หน่วยช่อง) รวมเงาที่พื้น */
export function extent(art: VoxelArt, yaw: number): { x0: number; y0: number; x1: number; y1: number } {
  let [x0, y0, x1, y1] = [0, 0, 0, 0]
  for (const f of art.faces)
    for (const [i, j, k] of [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [0, 1, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]] as const) {
      const [a, b] = project(art.box, yaw, f.x + i, f.y + j, f.z + k)
      x0 = Math.min(x0, a)
      x1 = Math.max(x1, a)
      y0 = Math.min(y0, b)
      y1 = Math.max(y1, b)
    }
  if (art.shadow) {
    const r = shadowOf(art.shadow)
    x0 = Math.min(x0, r.x - r.rx)
    x1 = Math.max(x1, r.x + r.rx)
    y1 = Math.max(y1, r.y + r.ry)
  }
  return { x0: x0 - 0.2, y0: y0 - 0.2, x1: x1 + 0.2, y1: y1 + 0.2 }
}
/** เงาที่พื้น: วงรีเยื้องขวาเล็กน้อย */
export const shadowOf = (s: Shadow) => ({ x: 0.7, y: 0, rx: s.rx + 1.9, ry: (Math.max(s.rx, s.rz) + 1.9) * Math.sin(PITCH) })
