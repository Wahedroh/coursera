import { useState } from 'react'
import { FILL_TEXT_MAX, isPlain, parseAnswer, type FillKey } from '../../shared/mathAnswer'
import { FillText } from './FillAnswer'

const input = 'w-full border-2 border-line rounded-xl px-3 py-1.5 bg-white text-sm'

export const FILL_NOTE = 'ค่าเท่ากันถือว่าถูก (½ = 0.5) · ทศนิยมที่ปัดถูกตั้งแต่ 2 ตำแหน่งก็ถูก · หน่วยแสดงให้ นักเรียนไม่ต้องพิมพ์'

/** ครูใส่เฉลยของข้อเติมคำตอบ */
export default function FillEditor({ no, value, compact, onChange }: { no: number; value: FillKey; /** ไม่แสดงคำอธิบายท้ายช่อง (หน้าที่มีหลายข้อแสดงครั้งเดียว) */ compact?: boolean; onChange: (v: FillKey) => void }) {
  // เก็บที่พิมพ์ไว้เอง (เช่น "0." ระหว่างพิมพ์ 0.1)
  const [tol, setTol] = useState(value.tol === undefined ? '' : String(value.tol))
  const got = value.answer.trim() ? parseAnswer(value.answer) : null
  const plainOk = !!got && isPlain(got)
  const nums = got?.parts.map((p) => Number(p.value.toPrecision(6))).join(', ')
  return (
    <div className="pl-5 flex flex-col gap-2" data-testid="fill-editor">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs font-semibold">
          คำตอบ
          <input
            aria-label={`คำตอบข้อ ${no}`}
            className={input}
            required
            maxLength={FILL_TEXT_MAX * 2}
            placeholder="เช่น 9 · 1/2 · √3 · (3, 4)"
            value={value.answer}
            ref={(el) => el?.setCustomValidity(value.answer.trim() && !got ? 'ระบบอ่านคำตอบนี้ไม่ออก ใช้ตัวเลข เศษส่วน ราก ยกกำลัง หรือ (3, 4)' : '')}
            onChange={(e) => {
              const a = parseAnswer(e.target.value)
              onChange({ ...value, answer: e.target.value, plain: a && !isPlain(a) ? undefined : value.plain })
            }}
          />
        </label>
        <label className="text-xs font-semibold">
          หน่วย (ไม่บังคับ)
          <input aria-label={`หน่วยข้อ ${no}`} className={input} maxLength={40} placeholder="เช่น J · m/s^2" value={value.unit ?? ''} onChange={(e) => onChange({ ...value, unit: e.target.value || undefined })} />
        </label>
        <label className="text-xs font-semibold">
          คลาดเคลื่อนได้ ±
          <input
            aria-label={`คลาดเคลื่อนได้ข้อ ${no}`}
            className={input}
            inputMode="decimal"
            pattern="\d*\.?\d+"
            title="ตัวเลข เช่น 0.1"
            placeholder="อัตโนมัติ"
            value={tol}
            onChange={(e) => {
              setTol(e.target.value)
              const n = e.target.value.trim() ? Number(e.target.value) : NaN
              onChange({ ...value, tol: Number.isFinite(n) && n >= 0 ? n : undefined })
            }}
          />
        </label>
      </div>
      {value.answer.trim() &&
        (got ? (
          <p className="text-sm" data-testid="fill-read">
            ระบบอ่านว่า{' '}
            <b>
              <FillText text={value.answer} unit={value.unit} />
            </b>
            {!plainOk && <span className="text-stone-500"> (≈ {got.tuple ? `(${nums})` : nums})</span>}
          </p>
        ) : (
          <p className="text-sm font-semibold text-red-700">⚠ ระบบอ่านคำตอบนี้ไม่ออก · คำตอบเป็นคำหรือตัวแปร เช่น 2x ให้ทำเป็นปรนัยแทน</p>
        ))}
      {plainOk && (
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={!!value.plain} onChange={(e) => onChange({ ...value, plain: e.target.checked || undefined })} aria-label={`ข้อ ${no} ต้องคิดเป็นตัวเลข`} />
          ต้องคิดเป็นตัวเลขแล้ว (ไม่รับการพิมพ์โจทย์กลับมา เช่น 2^5)
        </label>
      )}
      {!compact && <p className="text-xs text-stone-500">{FILL_NOTE}</p>}
    </div>
  )
}
