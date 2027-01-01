/** จำลองภาพถ่ายกระดาษคำตอบ (รันในเบราว์เซอร์ผ่าน run.mjs) แล้ววัดความแม่นของตัวอ่าน */
import qrcode from 'qrcode-generator'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import { SHEET_H, SHEET_W, BUBBLE_R, layoutOf, parseSheetQr, trialQr, studentQr, type SetName, type Parts } from '../../src/shared/omr/layout'
import { sheetSvg } from '../../src/shared/omr/svg'
import { classify, combine, findSquares, items, locate, measure, quality, toGray, type Dark } from '../../src/shared/omr/read'
import { judge, trialParts, trialTask, type McTask } from '../../src/shared/omr/trial'

const S = 3
let seed = 1
export const reseed = (s: number) => void (seed = s)
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd())
const NOISE = Float32Array.from({ length: 1 << 17 }, gauss)
const between = (a: number, b: number) => a + (b - a) * rnd()

export function init(wasm: Uint8Array) {
  prepareZXingModule({ overrides: { wasmBinary: wasm.buffer as ArrayBuffer }, fireImmediately: true })
}

export function qrMatrix(text: string) {
  const q = qrcode(0, 'M')
  q.addData(text, 'Alphanumeric')
  q.make()
  const n = q.getModuleCount()
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)))
}

/** ชื่อการสอบบนหัวกระดาษ (EXAM=… node run.mjs) */
let exam: string | undefined
export const setExam = (s: string) => void (exam = s || undefined)
/** ใช้ QR ของนักเรียนแทน QR แผ่นทดลอง: รหัส หรือ รหัส:ชุด เช่น 10375:B (STUDENT=… node run.mjs) */
let student: [string, SetName?] | undefined
export const setStudent = (s: string) => void (student = s ? (s.split(':') as [string, SetName?]) : undefined)
const qrText = (sheet: number, p: Parts) => (student ? studentQr(student[0], p, student[1]) : trialQr(sheet, p))

type Pen = { grey: number; cover: number; mess: number }
async function paper(sheet: number, pen: Pen, bw: boolean, demo = false) {
  const layout = layoutOf(trialParts(sheet))!
  const svg = sheetSvg({ layout, exam, name: `แผ่นทดลองที่ ${sheet}`, detail: demo ? 'ฝนตัวอย่างแล้ว พร้อมสแกน' : 'ทดลอง', set: student?.[1], qr: qrMatrix(qrText(sheet, layout.parts)), qrCaption: `แผ่นทดลอง ${sheet}` }).replace('style="display:block;width:100%;height:100%;', `width="${SHEET_W * S}" height="${SHEET_H * S}" style="`)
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
  // ฝนแบบคน: ขีดกลับไปมา ไม่เต็มวง เลยขอบบ้าง
  const mark = (x: number, y: number, grey: number, cover: number) => {
    const cx = x + gauss() * pen.mess
    const cy = y + gauss() * pen.mess
    const a = between(0, Math.PI)
    const r = BUBBLE_R * between(cover - 0.08, cover + 0.08)
    g.save()
    g.translate(cx, cy)
    g.rotate(a)
    g.lineWidth = 1.7
    for (let t = -r; t <= r; t += 1.25) {
      const w = Math.sqrt(Math.max(0, r * r - t * t)) * between(0.85, 1.1)
      const v = Math.round(grey + gauss() * 14)
      g.strokeStyle = `rgba(${v},${v},${v + 4},${between(0.75, 0.95)})`
      g.beginPath()
      g.moveTo(-w, t + gauss() * 0.3)
      g.lineTo(w, t + gauss() * 0.3)
      g.stroke()
    }
    g.restore()
  }
  const erase = (x: number, y: number) => {
    g.fillStyle = `rgba(250,250,250,${between(0.72, 0.9)})`
    g.beginPath()
    g.arc(x, y, BUBBLE_R * 1.35, 0, 7)
    g.fill()
  }
  const t = trialTask(sheet)
  const put = (kind: string, q: number, col: number, label: string, how: 'n' | 'light' | 'erased' = 'n') => {
    const gr = layout.groups.find((x) => x.kind === kind && x.q === q && x.col === col)!
    const p = gr.at[gr.labels.indexOf(label)]
    if (how === 'light') return mark(p.x, p.y, 150, pen.cover)
    mark(p.x, p.y, pen.grey, pen.cover)
    if (how === 'erased') erase(p.x, p.y)
  }
  t.mc.forEach((m: McTask, i) => {
    if (m.do === 'blank') return
    if (m.do === 'erase') put('mc', i + 1, 0, m.b, 'erased')
    if (m.do === 'double') put('mc', i + 1, 0, m.b)
    put('mc', i + 1, 0, m.a, m.do === 'light' ? 'light' : 'n')
  })
  t.num.forEach((s, i) => [...s].forEach((ch, c2) => put('num', layout.parts.mc + 1 + i, c2, ch)))
  t.work.forEach((s, i) => put('work', layout.parts.mc + layout.parts.num + 1 + i, 0, s))
  // เขียนเลขในช่องเหนือวง
  const write = (x: number, y: number, s: string) => {
    g.save()
    g.translate(x + gauss() * 0.6, y + gauss() * 0.6)
    g.rotate(gauss() * 0.05)
    g.font = 'italic 600 15px "Noto Sans Thai", sans-serif'
    g.textAlign = 'center'
    g.fillStyle = `rgb(${pen.grey},${pen.grey},${pen.grey + 6})`
    g.fillText(s, 0, 0)
    g.restore()
  }
  t.num.forEach((s, i) => [...s].forEach((ch, c2) => write(layout.nums[i].x + 10 + c2 * 24, layout.nums[i].y + 17, ch.replace('-', '−'))))
  if (demo) return g.getImageData(0, 0, c.width, c.height)
  // ลายมือในช่องวิธีทำ
  g.strokeStyle = 'rgba(40,50,90,.85)'
  g.lineWidth = 1.4
  for (const [x0, y0] of layout.works.flatMap((b) => [[b.x + 20, b.y + 48], [b.x + 20, b.y + 78]])) {
    g.beginPath()
    g.moveTo(x0, y0)
    for (let k = 1; k < 30; k++) g.lineTo(x0 + k * 6, y0 - between(0, 14))
    g.stroke()
  }
  return g.getImageData(0, 0, c.width, c.height)
}

type Shot = { w: number; h: number; fill: number; rot: number; tilt: number; curl: number; blur: number; noise: number; light: number; shadow: number; half: number }

/** แสง/มุม/ความโค้งของภาพ 1 ช็อต (ยังไม่เบลอ) */
export function scene(src: ImageData, o: Shot) {
  const { w, h } = o
  // กล้องรูเข็ม: หมุนกระดาษ 3 แกน แล้วหาจุดบนกระดาษของแต่ละพิกเซล
  const f = 1.25 * Math.max(w, h)
  const k = (o.fill * w) / SHEET_W
  const Z = f / k
  const ax = ((between(-1, 1) * o.tilt) * Math.PI) / 180
  const ay = ((between(-1, 1) * o.tilt) * Math.PI) / 180
  const az = (o.rot * Math.PI) / 180
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)]
  const u = [cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz]
  const v = [-cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz]
  const ox = gauss() * 0.01 * w
  const oy = gauss() * 0.01 * h
  const curlPh = between(0, Math.PI)
  const shAng = between(0, Math.PI * 2)
  const shPos = between(-0.25, 0.25)
  const desk = between(40, 130)
  const warm = between(0.82, 1)
  const lum = new Float32Array(w * h * 3)
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const dx = (px - w / 2 - ox) / f
      const dy = (py - h / 2 - oy) / f
      // แก้สมการ a·u + b·v + (0,0,Z) = t·(dx,dy,1)
      const m = [u[0] - dx * u[2], v[0] - dx * v[2], dx * Z, u[1] - dy * u[2], v[1] - dy * v[2], dy * Z]
      const det = m[0] * m[4] - m[1] * m[3]
      let X = (m[2] * m[4] - m[1] * m[5]) / det + SHEET_W / 2
      let Y = (m[0] * m[5] - m[2] * m[3]) / det + SHEET_H / 2
      // กระดาษโค้ง/ย่น
      X += o.curl * Math.sin((Y / SHEET_H) * Math.PI + curlPh) + o.curl * 0.6 * Math.sin((X / SHEET_W) * Math.PI)
      Y += o.curl * Math.sin((X / SHEET_W) * Math.PI) + o.curl * 0.5 * Math.sin((Y / SHEET_H) * Math.PI * 1.5 + curlPh)
      let c = [desk, desk * 0.85, desk * 0.7]
      if (X >= 0 && Y >= 0 && X < SHEET_W - 1 && Y < SHEET_H - 1) {
        // เฉลี่ยพื้นที่ (ลดรอยหยัก)
        c = [0, 0, 0]
        for (const [qx, qy] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
          const i = ((Math.min(SHEET_H * S - 1, Math.max(0, (Y + qy / k) * S)) | 0) * src.width + (Math.min(SHEET_W * S - 1, Math.max(0, (X + qx / k) * S)) | 0)) * 4
          for (let q = 0; q < 3; q++) c[q] += src.data[i + q] / 4
        }
      }
      const s = ((px / w - 0.5) * Math.cos(shAng) + (py / h - 0.5) * Math.sin(shAng) - shPos) * 14
      const L = o.light * (1 - o.shadow / (1 + Math.exp(-s))) * (1 - 0.18 * ((px / w - 0.5) ** 2 + (py / h - 0.5) ** 2) * 2)
      const i = (py * w + px) * 3
      lum[i] = c[0] * L
      lum[i + 1] = c[1] * L * (0.5 + warm / 2)
      lum[i + 2] = c[2] * L * warm
    }
  return lum
}

/** 1 เฟรมจากช็อตนั้น: เบลอ (โฟกัส + มือสั่นแนวนอน) + นอยซ์ */
export function photo(still: Float32Array, o: Shot) {
  const { w, h } = o
  const lum = still.slice()
  const out = new Uint8ClampedArray(w * h * 4)
  const pass = (step: number, r: number, stride: number, lenU: number, lenV: number) => {
    if (r < 0.3) return
    const n = Math.ceil(r * 2.5)
    const ks = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-((i - n) ** 2) / (2 * r * r)))
    const t = ks.reduce((a, b) => a + b, 0)
    const line = new Float32Array(lenU)
    for (let vv = 0; vv < lenV; vv++)
      for (let q = 0; q < 3; q++) {
        const base = vv * stride + q
        for (let i = 0; i < lenU; i++) line[i] = lum[base + i * step]
        for (let i = 0; i < lenU; i++) {
          let a = 0
          for (let j = -n; j <= n; j++) a += line[Math.min(lenU - 1, Math.max(0, i + j))] * ks[j + n]
          lum[base + i * step] = a / t
        }
      }
  }
  pass(3, o.blur * between(1, 1.6), w * 3, w, h)
  pass(w * 3, o.blur, 3, h, w)
  let z = (rnd() * NOISE.length) | 0
  for (let i = 0; i < w * h; i++) {
    for (let q = 0; q < 3; q++) out[i * 4 + q] = lum[i * 3 + q] + NOISE[z++ & (NOISE.length - 1)] * o.noise
    out[i * 4 + 3] = 255
    if (i % w === 0) z += (rnd() * 999) | 0
  }
  return new ImageData(out, w, h)
}

export async function jpeg(img: ImageData, q: number) {
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.putImageData(img, 0, 0)
  const url = c.toDataURL('image/jpeg', q)
  const im = new Image()
  im.src = url
  await im.decode()
  g.drawImage(im, 0, 0)
  return { data: g.getImageData(0, 0, c.width, c.height), url }
}

export const PENS: Record<string, Pen> = {
  pencil: { grey: 85, cover: 0.95, mess: 0.7 },
  faint: { grey: 125, cover: 0.85, mess: 0.9 },
  pen: { grey: 25, cover: 0.9, mess: 0.8 },
  small: { grey: 70, cover: 0.68, mess: 1.1 },
}
/** กระดาษที่ฝนแล้ว (ไว้พิมพ์ลองสแกน) เป็นรูป */
export async function filled(sheet: number, pen: Pen, s: number) {
  seed = s
  const img = await paper(sheet, pen, false, true)
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d')!.putImageData(img, 0, 0)
  return c.toDataURL('image/jpeg', 0.9)
}

const base: Shot = { w: 1080, h: 1920, fill: 0.93, rot: 0, tilt: 6, curl: 1.5, blur: 0.8, noise: 4, light: 0.85, shadow: 0.15, half: 0 }
export const SHOTS: Record<string, () => Shot> = {
  normal: () => ({ ...base, rot: between(-5, 5) }),
  tilted: () => ({ ...base, fill: 0.86, rot: between(-14, 14), tilt: 20 }),
  curled: () => ({ ...base, rot: between(-5, 5), curl: 6 }),
  shadow: () => ({ ...base, rot: between(-5, 5), shadow: 0.55 }),
  dim: () => ({ ...base, light: 0.38, noise: 9, blur: 1.1 }),
  soft: () => ({ ...base, blur: 2 }),
  upside: () => ({ ...base, rot: 180 + between(-6, 6) }),
  sideways: () => ({ ...base, w: 1920, h: 1080, fill: 0.5, rot: 90 + between(-4, 4) }),
}

export async function run(sheet: number, penName: string, shotName: string, frames: number, s: number, bw = false) {
  seed = s
  const src = await paper(sheet, PENS[penName], bw)
  const shot = SHOTS[shotName]()
  const still = scene(src, shot)
  const got: Dark[] = []
  const problems: Record<string, number> = {}
  let url = ''
  let ms = 0
  let info = ''
  for (let f = 0; f < frames * 2 && got.length < frames; f++) {
    const j = await jpeg(photo(still, { ...shot, blur: shot.blur * between(0.85, 1.15) }), 0.85)
    url = j.url
    const t0 = performance.now()
    const qr = (await readBarcodes(j.data, { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true }))[0]
    const fail = (p: string) => (problems[p] = (problems[p] ?? 0) + 1)
    const code = qr && parseSheetQr(qr.text)
    if (!code || qr.text !== qrText(sheet, code.layout.parts)) {
      fail('noqr')
      continue
    }
    const gray = toGray(j.data.data, j.data.width, j.data.height)
    const { topLeft, topRight, bottomRight, bottomLeft } = qr.position
    const sq = findSquares(gray)
    const loc = locate(sq, [topLeft, topRight, bottomRight, bottomLeft])
    if (!loc) {
      fail('nosheet')
      continue
    }
    info = `scale ${loc.scale.toFixed(2)} dots ${loc.dots} sq ${sq.length}`
    const p = quality(gray, loc)
    if (p) {
      fail(p)
      continue
    }
    got.push(measure(gray, loc.map, code.layout.groups))
    ms += performance.now() - t0
  }
  if (!got.length) return { read: false, problems, url, info }
  const { groups } = layoutOf(trialParts(sheet))!
  const read = classify(combine(got), groups)
  const j = judge(sheet, items(read, groups))
  const count = (v: string) => j.filter((x) => x.verdict === v).length
  return {
    read: got.length === frames,
    problems,
    info,
    url,
    ms: Math.round(ms / got.length),
    right: count('right'),
    ask: count('ask'),
    wrong: count('wrong'),
    bad: j.filter((x) => x.verdict !== 'right').map((x) => `${x.verdict} ${x.item.kind}${x.item.q} want ${x.want} got ${x.item.value} ${x.item.groups.map((i) => read[i]).filter((r) => r.status === 'review' || x.verdict === 'wrong').map((r) => `${r.why ?? r.status}[${r.fill.map((v) => v.toFixed(2)).join(' ')}]`).join(';')}`),
  }
}
