import { extent, quads, shadowOf, YAW, type VoxelArt } from '../../shared/voxel'

/** ขนาดบล็อกบนจอเทียบกับช่องพิกเซลเดิม: เห็นด้านบนด้วยจึงย่อนิดหนึ่งให้พอดีกรอบเดิม */
export const FIT = 0.92

/** วาดตัวบล็อกให้จุดกลางเท้าอยู่ที่ (cx, floor) · s = px ต่อบล็อก */
export function drawVoxels(g: CanvasRenderingContext2D, art: VoxelArt, cx: number, floor: number, s: number, yaw = YAW) {
  g.save()
  g.translate(cx, floor)
  if (art.shadow) {
    const r = shadowOf(art.shadow)
    g.save()
    g.translate(r.x * s, r.y * s)
    g.scale(r.rx * s, r.ry * s)
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, 'rgba(18,30,40,0.38)')
    grad.addColorStop(0.6, 'rgba(18,30,40,0.26)')
    grad.addColorStop(1, 'rgba(18,30,40,0)')
    g.fillStyle = grad
    g.beginPath()
    g.arc(0, 0, 1, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  g.lineJoin = 'round'
  // เส้นแบ่งบล็อก: เห็นเมื่อภาพใหญ่พอ
  const seam = Math.min(0.09, Math.max(0, (s - 5) * 0.015))
  for (const q of quads(art, yaw)) {
    g.beginPath()
    q.p.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)))
    g.closePath()
    g.globalAlpha = q.alpha
    g.fillStyle = q.color
    g.fill()
    // ลายโปร่งแสง (แก้ม เลนส์แว่น) ไม่ทับขอบ จะได้ไม่เข้มเป็นเส้น
    if (q.alpha < 1) continue
    // ทับขอบด้วยสีเดียวกัน กันรอยโหว่ระหว่างบล็อก และรอยต่อกลางตา/ปาก
    g.strokeStyle = q.color
    g.lineWidth = 0.7
    g.stroke()
    if (seam && q.block) {
      g.globalAlpha = seam
      g.strokeStyle = '#1E1642'
      g.lineWidth = Math.max(0.5, s * 0.05)
      g.stroke()
    }
  }
  g.restore()
}

/** ภาพนิ่งพร้อมตำแหน่ง (หน่วยบล็อก) เทียบกับจุดกลางเท้า */
export function voxelImage(art: VoxelArt, s: number) {
  const e = extent(art, YAW)
  const cv = document.createElement('canvas')
  cv.width = Math.ceil((e.x1 - e.x0) * s)
  cv.height = Math.ceil((e.y1 - e.y0) * s)
  drawVoxels(cv.getContext('2d')!, art, -e.x0 * s, -e.y0 * s, s)
  return { cv, x: e.x0, y: e.y0, w: cv.width / s, h: cv.height / s }
}

/** ความละเอียดพอดีกับขนาดที่แสดง (px ต่อบล็อก) */
export const voxelScale = (size: number) => Math.min(40, Math.max(8, Math.ceil((size * Math.min(3, window.devicePixelRatio || 1)) / 4) * 4))

// ---------- วาดครั้งเดียวแล้วเก็บไว้ใช้ซ้ำ ----------
export type Picture = { url: string; x: number; y: number; w: number; h: number }
const MAX = 500
const done = new Map<string, Picture>()
const waiting = new Map<string, Promise<Picture>>()
let last: Promise<unknown> = Promise.resolve()

export const cachedPicture = (key: string) => done.get(key)

/** ต่อคิววาดทีละภาพ คืนจังหวะให้หน้าจอระหว่างภาพ (หน้าที่มีทั้งห้องไม่ค้าง) */
export function loadPicture(key: string, art: () => VoxelArt, s: number): Promise<Picture> {
  const hit = done.get(key)
  if (hit) return Promise.resolve(hit)
  const busy = waiting.get(key)
  if (busy) return busy
  const job = last.then(async () => {
    await new Promise((r) => setTimeout(r))
    const { cv, ...at } = voxelImage(art(), s)
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'))
    if (!blob) throw new Error('วาดตัวละครไม่สำเร็จ')
    const pic = { url: URL.createObjectURL(blob), ...at }
    done.set(key, pic)
    if (done.size > MAX) {
      const [old, p] = done.entries().next().value!
      done.delete(old)
      URL.revokeObjectURL(p.url)
    }
    return pic
  })
  waiting.set(key, job)
  last = job.catch(() => {}).then(() => waiting.delete(key))
  return job
}

/** รอจนตัวละครที่ค้างคิวอยู่วาดเสร็จและขึ้นจอ (ก่อนพิมพ์หรือบันทึก PDF) */
export async function picturesReady(): Promise<void> {
  while (waiting.size) await last
  await new Promise((r) => setTimeout(r, 100))
}
