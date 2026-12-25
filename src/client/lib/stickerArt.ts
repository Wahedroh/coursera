import { renderSticker, STICKER_PAD, type Face, type StickerSpec } from '../../shared/sticker'

/** ตา ปาก แก้ม แว่น — หน่วย = ช่องพิกเซลเดิม */
function drawFace(g: CanvasRenderingContext2D, f: Face) {
  const el = (x: number, y: number, rx: number, ry: number, c: string) => {
    g.fillStyle = c
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fill()
  }
  if (f.cheeks) for (const x of [3.7, 8.3]) el(x, 6.62, 0.47, 0.3, 'rgba(240,121,125,0.55)')
  if (f.eyes)
    for (const x of [4.5, 7.5]) {
      el(x, 5.62, 0.54, 0.7, '#231a33')
      el(x + 0.19, 5.33, 0.22, 0.22, '#ffffff')
      el(x - 0.19, 5.92, 0.11, 0.11, 'rgba(255,255,255,0.85)')
    }
  if (f.mouth) {
    g.beginPath()
    g.moveTo(5.31, 6.94)
    g.quadraticCurveTo(6, 7.75, 6.69, 6.94)
    g.closePath()
    g.fillStyle = '#a83e3a'
    g.fill()
    g.strokeStyle = '#7a2b2b'
    g.lineWidth = 0.15
    g.lineJoin = 'round'
    g.stroke()
  }
  if (f.glasses) {
    g.strokeStyle = '#26222f'
    g.lineWidth = 0.27
    for (const x of [4.5, 7.5]) {
      g.beginPath()
      g.arc(x, 5.62, 1.07, 0, Math.PI * 2)
      g.fillStyle = 'rgba(207,232,255,0.28)'
      g.fill()
      g.stroke()
    }
    g.beginPath()
    g.moveTo(5.57, 5.5)
    g.quadraticCurveTo(6, 5.25, 6.43, 5.5)
    g.moveTo(3.43, 5.44)
    g.lineTo(2.94, 5.25)
    g.moveTo(8.57, 5.44)
    g.lineTo(9.06, 5.25)
    g.stroke()
  }
}

/** วาดลง canvas (รวมที่ว่างรอบตัว STICKER_PAD ช่อง) */
export function stickerCanvas(spec: StickerSpec, m: number): HTMLCanvasElement {
  const { w, h, data } = renderSticker(spec, m)
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const g = cv.getContext('2d')!
  g.putImageData(new ImageData(data, w, h), 0, 0)
  if (spec.face) {
    const u = w / (spec.box.w + 2 * STICKER_PAD)
    g.scale(u, u)
    g.translate(STICKER_PAD - spec.box.x, STICKER_PAD - spec.box.y)
    drawFace(g, spec.face)
  }
  return cv
}

/** ความละเอียดพอดีกับขนาดที่แสดง (px ต่อช่อง) */
export const stickerScale = (size: number) => Math.min(3, Math.max(1, Math.ceil((size * Math.min(3, window.devicePixelRatio || 1)) / 8 - 0.25)))

// ---------- วาดครั้งเดียวแล้วเก็บไว้ใช้ซ้ำ ----------
const MAX = 500
const done = new Map<string, string>()
const waiting = new Map<string, Promise<string>>()
let last: Promise<unknown> = Promise.resolve()

export const cachedSticker = (key: string) => done.get(key)

/** ต่อคิววาดทีละภาพ คืนจังหวะให้หน้าจอระหว่างภาพ (หน้าที่มีทั้งห้องไม่ค้าง) */
export function loadSticker(key: string, spec: () => StickerSpec, m: number): Promise<string> {
  const hit = done.get(key)
  if (hit) return Promise.resolve(hit)
  const busy = waiting.get(key)
  if (busy) return busy
  const job = last.then(async () => {
    await new Promise((r) => setTimeout(r))
    const blob = await new Promise<Blob | null>((r) => stickerCanvas(spec(), m).toBlob(r, 'image/png'))
    if (!blob) throw new Error('วาดตัวละครไม่สำเร็จ')
    const url = URL.createObjectURL(blob)
    done.set(key, url)
    if (done.size > MAX) {
      const [old, u] = done.entries().next().value!
      done.delete(old)
      URL.revokeObjectURL(u)
    }
    return url
  })
  waiting.set(key, job)
  last = job.catch(() => {}).then(() => waiting.delete(key))
  return job
}

/** รอจนตัวละครที่ค้างคิวอยู่วาดเสร็จและขึ้นจอ (ก่อนพิมพ์หรือบันทึก PDF) */
export async function stickersReady(): Promise<void> {
  while (waiting.size) await last
  await new Promise((r) => setTimeout(r, 100))
}
