import { layoutOf, MAX_PARTS, PART_KINDS, roomFor, type PartKind, type Parts } from '../../shared/omr/layout'

export type PartsText = Record<PartKind, string>
export const PART_NAME: Record<PartKind, string> = { mc: 'ปรนัย', num: 'อัตนัย', work: 'แสดงวิธีทำ' }
export const partsToText = (p: Parts): Record<PartKind, string> => ({ mc: String(p.mc), num: String(p.num), work: String(p.work) })

/** จำนวนข้อที่กรอก → ใช้ได้ หรือเหตุผลที่ยังใช้ไม่ได้ */
export function checkParts(text: PartsText): { parts: Parts } | { problem: string } {
  const parts = { mc: 0, num: 0, work: 0 }
  for (const k of PART_KINDS) {
    const s = text[k].trim() || '0'
    if (!/^\d+$/.test(s) || Number(s) > MAX_PARTS[k]) return { problem: `${PART_NAME[k]}ใส่ได้ 0–${MAX_PARTS[k]} ข้อ` }
    parts[k] = Number(s)
  }
  if (PART_KINDS.every((k) => parts[k] === 0)) return { problem: 'ใส่จำนวนข้ออย่างน้อย 1 ส่วน' }
  if (layoutOf(parts)) return { parts }
  const ways = PART_KINDS.filter((k) => parts[k] > 0).flatMap((k) => {
    const n = roomFor(parts, k)
    return n === null ? [] : [n ? `ลด${PART_NAME[k]}เหลือ ${n} ข้อ` : `เอา${PART_NAME[k]}ออก`]
  })
  return { problem: `เกิน 1 หน้ากระดาษ · ${ways.length ? ways.join(' หรือ ') : 'ลดจำนวนข้อมากกว่า 1 ส่วน'}` }
}

/** ช่องกรอกจำนวนข้อ 3 ส่วนของกระดาษคำตอบ */
export default function PartsFields({ text, onChange, disabled }: { text: PartsText; onChange: (t: PartsText) => void; disabled?: boolean }) {
  return (
    <fieldset className="flex flex-wrap gap-3" disabled={disabled}>
      <legend className="sr-only">จำนวนข้อแต่ละส่วน</legend>
      {PART_KINDS.map((k) => (
        <label key={k} className="text-sm flex items-center gap-1">
          {PART_NAME[k]}
          <input aria-label={`จำนวนข้อ${PART_NAME[k]}`} type="number" inputMode="numeric" min={0} max={MAX_PARTS[k]} className="w-16 border-2 border-line rounded-lg px-2 py-1 text-center font-bold disabled:bg-stone-100" value={text[k]} onChange={(e) => onChange({ ...text, [k]: e.target.value })} />
          ข้อ
        </label>
      ))}
    </fieldset>
  )
}
