/** วัดรอยฝนไม่เต็มวงแบบต่าง ๆ (รันผ่าน partial.mjs) */
import { BUBBLE_R, SHEET_H, SHEET_W, layoutOf, parseSheetQr, trialQr } from '../../src/shared/omr/layout'
import { sheetSvg } from '../../src/shared/omr/svg'
import { classify, combine, findSquares, locate, measure, quality, toGray } from '../../src/shared/omr/read'
import { SHOTS, jpeg, photo, qrMatrix, reseed, scene } from './browser'
import { readBarcodes } from 'zxing-wasm/reader'
export { init } from './browser'

const S = 3
type G = CanvasRenderingContext2D
const R = BUBBLE_R
const line = (g: G, pts: number[][], w: number) => {
  g.lineWidth = w
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.stroke()
}
/** ขีดไปมาในกรอบ x0..x1 ภายในวงรัศมี r */
const hatch = (g: G, r: number, x0 = -1, x1 = 1) => {
  g.lineWidth = 1.7
  for (let t = -r; t <= r; t += 1.3) {
    const w = Math.sqrt(Math.max(0, r * r - t * t))
    line(g, [[Math.max(-w, x0 * r), t], [Math.min(w, x1 * r), t]], 1.7)
  }
}
export const KINDS: Record<string, (g: G) => void> = {
  full: (g) => hatch(g, R * 0.95),
  'three-quarter': (g) => hatch(g, R * 0.95, -1, 0.4),
  half: (g) => hatch(g, R * 0.95, -1, 0),
  'small-disc': (g) => hatch(g, R * 0.6),
  dot: (g) => hatch(g, R * 0.38),
  tick: (g) => line(g, [[-R * 0.55, 0], [-R * 0.1, R * 0.55], [R * 0.75, -R * 0.8]], 1.6),
  cross: (g) => (line(g, [[-R * 0.7, -R * 0.7], [R * 0.7, R * 0.7]], 1.6), line(g, [[-R * 0.7, R * 0.7], [R * 0.7, -R * 0.7]], 1.6)),
  slash: (g) => line(g, [[-R * 0.6, R * 0.6], [R * 0.6, -R * 0.6]], 1.6),
  ring: (g) => ((g.lineWidth = 1.6), g.beginPath(), g.arc(0, 0, R * 1.05, 0, 7), g.stroke()),
  scribble: (g) => line(g, [[-R * 0.7, -R * 0.3], [R * 0.6, -R * 0.5], [-R * 0.6, R * 0.1], [R * 0.7, 0], [-R * 0.4, R * 0.5]], 1.6),
  // ห้ามนับเป็นคำตอบเอง
  blank: () => {},
  erased: (g) => {
    hatch(g, R * 0.95)
    g.fillStyle = 'rgba(250,250,250,.82)'
    g.beginPath()
    g.arc(0, 0, R * 1.35, 0, 7)
    g.fill()
  },
  smudge: (g) => ((g.fillStyle = 'rgba(120,120,125,.22)'), g.beginPath(), g.arc(R * 0.3, 0, R * 1.1, 0, 7), g.fill()),
  speck: (g) => ((g.fillStyle = 'rgba(70,70,75,.8)'), g.beginPath(), g.arc(R * 0.3, R * 0.2, 0.9, 0, 7), g.fill()),
}

/** share = สัดส่วนข้อที่ฝนเต็มวง (0 = ทั้งแผ่นไม่มีฝนเต็มเลย ใช้แบบ only แบบเดียว) */
export async function partial(shotName: string, grey: number, bw: boolean, share: number, s: number, only?: string) {
  reseed(s)
  let k = s
  const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647)
  const layout = layoutOf({ mc: 100, num: 0, work: 0 })!
  const svg = sheetSvg({ layout, name: 'ทดสอบ', detail: '-', qr: qrMatrix(trialQr(5, layout.parts)), qrCaption: '-' }).replace('style="display:block;width:100%;height:100%;', `width="${SHEET_W * S}" height="${SHEET_H * S}" style="`)
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await img.decode()
  const c = document.createElement('canvas')
  c.width = SHEET_W * S
  c.height = SHEET_H * S
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  if (bw) g.filter = 'grayscale(1)'
  g.drawImage(img, 0, 0)
  g.filter = 'none'
  g.scale(S, S)
  g.lineCap = 'round'
  const names = Object.keys(KINDS).filter((n) => n !== 'full')
  const plan = layout.groups.map(() => {
    const kind = rnd() < share ? 'full' : only && rnd() < 0.85 ? only : names[Math.floor(rnd() * names.length)]
    return { kind, at: Math.floor(rnd() * 5) }
  })
  layout.groups.forEach((gr, i) => {
    const p = gr.at[plan[i].at]
    g.save()
    g.translate(p.x + (rnd() - 0.5) * 2, p.y + (rnd() - 0.5) * 2)
    g.rotate((rnd() - 0.5) * 0.9)
    const v = grey + (rnd() - 0.5) * 24
    g.strokeStyle = `rgba(${v},${v},${v + 4},.87)`
    KINDS[plan[i].kind](g)
    g.restore()
  })
  const shot = SHOTS[shotName]()
  const still = scene(g.getImageData(0, 0, c.width, c.height), shot)
  const got: ReturnType<typeof measure>[] = []
  for (let f = 0; f < 4 && got.length < 2; f++) {
    const j = await jpeg(photo(still, shot), 0.85)
    const qr = (await readBarcodes(j.data, { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true }))[0]
    if (!qr || !parseSheetQr(qr.text)) continue
    const gray = toGray(j.data.data, j.data.width, j.data.height)
    const { topLeft, topRight, bottomRight, bottomLeft } = qr.position
    const loc = locate(findSquares(gray), [topLeft, topRight, bottomRight, bottomLeft])
    if (!loc || quality(gray, loc)) continue
    got.push(measure(gray, loc.map, layout.groups))
  }
  if (!got.length) return null
  const dark = combine(got)
  const read = classify(dark, layout.groups)
  return read.map((r, i) => ({ ...plan[i], status: r.status, pick: r.pick, why: r.why, fill: r.fill, raw: { mean: dark.mean[i], peak: dark.peak[i], rim: dark.rim[i] } }))
}
