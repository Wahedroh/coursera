import type { PhotoInfo } from './exif'

export type Place = { lat: number; lng: number; accuracy: number | null }
/** ถ่ายไม่เกินเท่านี้ ถือว่าเครื่องยังอยู่ที่เดิม → ใช้ตำแหน่งของเครื่องตอนนี้ได้ */
export const FRESH_MS = 5 * 60_000

/**
 * เวลาของรูป: เวลาที่กล้องฝังไว้ → ถ้ามาจากปุ่ม "ถ่ายรูป" ใช้เวลาของไฟล์ที่เพิ่งเกิด → นอกนั้นรู้แค่เวลาของไฟล์
 * live = เพิ่งถ่ายเมื่อกี้ (ใช้ตำแหน่งของเครื่องตอนนี้เป็นพิกัดที่ถ่ายได้)
 */
export function photoTime(info: PhotoInfo, lastModified: number, camera: boolean, now: number): { at: number; taken: boolean; live: boolean } {
  const recent = (t: number) => Math.abs(now - t) <= FRESH_MS
  const at = info.takenAt ?? Math.min(lastModified, now)
  const taken = info.takenAt !== null || (camera && recent(lastModified))
  return { at, taken, live: taken && recent(at) }
}

const when = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' })
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })
export function stampLines(time: { at: number; taken: boolean }, verb: string, place: Place | null): string[] {
  const out = [`${time.taken ? verb : 'เวลาของไฟล์'} ${when.format(time.at)} ${clock.format(time.at)} น.`]
  if (place) out.push(`พิกัด ${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}${place.accuracy === null ? '' : ` (±${Math.max(1, Math.round(place.accuracy))} ม.)`}`)
  return out
}

/** ตำแหน่งของเครื่องตอนนี้ · ไม่ได้ = บอกเหตุผล */
export function currentPlace(): Promise<Place | 'denied' | 'unavailable'> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve('unavailable')
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => resolve(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    )
  })
}

/** ย่อรูปแล้วแปะข้อความ: below = ต่อแถบใต้รูป (แคปหน้าจอ ไม่ให้บังเนื้อหา) · ไม่ใช่ = ทับขอบล่างของรูป */
export async function stampImage(file: Blob, lines: string[], below: boolean, maxSide = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const family = getComputedStyle(document.body).fontFamily
  const font = (px: number) => `700 ${px}px ${family}`
  await document.fonts.load(font(20), lines.join('')).catch(() => {})
  // ใหญ่พอให้อ่านออกเมื่อย่อลงหน้า PDF แต่ไม่กว้างเกินรูป
  const pad = w * 0.03
  ctx.font = font(100)
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width)) / 100
  const px = Math.min(w * 0.05, (w - pad * 2) / widest)
  const line = px * 1.45
  const band = Math.round(line * lines.length + pad)
  canvas.width = w
  canvas.height = h + (below ? band : 0)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  ctx.fillStyle = below ? '#1c1917' : 'rgba(0, 0, 0, 0.6)'
  ctx.fillRect(0, canvas.height - band, w, band)
  ctx.fillStyle = '#fff'
  ctx.font = font(px)
  ctx.textBaseline = 'middle'
  lines.forEach((l, i) => ctx.fillText(l, pad, canvas.height - band + pad / 2 + line * (i + 0.5)))
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('stamp failed'))), 'image/jpeg', 0.82))
}
