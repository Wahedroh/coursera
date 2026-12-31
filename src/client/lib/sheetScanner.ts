import { loadReader } from './cardScanner'
import { parseSheetQr, SHEET_H, SHEET_W, type Point, type SheetCode } from '../../shared/omr/layout'
import { type Dark, findSquares, locate, measure, quality, toGray, type Problem, type SheetMap } from '../../shared/omr/read'

export type Look =
  /** old = กระดาษรุ่นก่อน (ตำแหน่งวงไม่ตรงกับตัวอ่านนี้) */
  | { ok: false; problem: Problem | 'none' | 'old' | 'corners'; code?: SheetCode; corners?: Point[] }
  | { ok: true; code: SheetCode; corners: Point[]; dark: Dark; map: SheetMap }

/** อ่านภาพ 1 เฟรม: QR (บอกรูปแบบกระดาษ) → มุมกระดาษ → คุณภาพ → ความเข้มทุกวง */
export async function lookAtSheet(img: ImageData): Promise<Look> {
  const z = await loadReader()
  const qr = (await z.readBarcodes(img, { formats: ['QRCode'], maxNumberOfSymbols: 4, tryHarder: true })).find((r) => r.isValid && /^OMR\d:/.test(r.text))
  if (!qr) return { ok: false, problem: 'none' }
  const code = parseSheetQr(qr.text)
  if (!code) return { ok: false, problem: 'old' }
  const gray = toGray(img.data, img.width, img.height)
  const { topLeft, topRight, bottomRight, bottomLeft } = qr.position
  const loc = locate(findSquares(gray), [topLeft, topRight, bottomRight, bottomLeft])
  if (!loc) return { ok: false, problem: 'corners', code }
  const problem = quality(gray, loc)
  if (problem) return { ok: false, problem, code, corners: loc.corners }
  return { ok: true, code, corners: loc.corners, dark: measure(gray, loc.map, code.layout.groups), map: loc.map }
}

/** ภาพกระดาษที่ดึงให้ตรงแล้ว (ไว้ให้ครูดูย้อนหลัง) */
export function flatten(img: ImageData, map: SheetMap): string {
  const c = document.createElement('canvas')
  c.width = SHEET_W
  c.height = SHEET_H
  const g = c.getContext('2d')!
  const out = g.createImageData(SHEET_W, SHEET_H)
  for (let y = 0; y < SHEET_H; y++)
    for (let x = 0; x < SHEET_W; x++) {
      const p = map(x, y)
      const px = Math.max(0, Math.min(img.width - 1, Math.round(p.x)))
      const py = Math.max(0, Math.min(img.height - 1, Math.round(p.y)))
      const i = (py * img.width + px) * 4
      const o = (y * SHEET_W + x) * 4
      out.data[o] = img.data[i]
      out.data[o + 1] = img.data[i + 1]
      out.data[o + 2] = img.data[i + 2]
      out.data[o + 3] = 255
    }
  g.putImageData(out, 0, 0)
  return c.toDataURL('image/jpeg', 0.55)
}

/** รูปที่ถ่ายไว้แล้ว → ภาพสำหรับอ่าน (ย่อด้านยาวไม่เกิน 2400) */
export async function photoToImage(file: Blob): Promise<ImageData> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return g.getImageData(0, 0, c.width, c.height)
}
