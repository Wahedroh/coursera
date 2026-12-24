import { GROUPS, SHEET_H, SHEET_W } from '../../shared/omr/layout'

/** ตัดภาพกระดาษเฉพาะข้อที่ต้องดู */
export default function SheetCrop({ image, groups, alt }: { image: string; groups: number[]; alt: string }) {
  const at = groups.flatMap((i) => GROUPS[i].at)
  const kind = GROUPS[groups[0]].kind
  const x0 = Math.min(...at.map((p) => p.x)) - (kind === 'mc' ? 34 : 14)
  const y0 = Math.min(...at.map((p) => p.y)) - (kind === 'num' || kind === 'id' ? 40 : 14)
  const w = Math.max(...at.map((p) => p.x)) + 14 - x0
  const h = Math.max(...at.map((p) => p.y)) + 14 - y0
  const k = kind === 'mc' ? 1.8 : 1
  return (
    <div
      role="img"
      aria-label={alt}
      className="rounded-lg border border-line shrink-0"
      style={{ width: w * k, height: h * k, backgroundImage: `url(${image})`, backgroundSize: `${SHEET_W * k}px ${SHEET_H * k}px`, backgroundPosition: `${-x0 * k}px ${-y0 * k}px` }}
    />
  )
}
