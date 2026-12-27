import { useState } from 'react'
import { COLORS, DAYS, dayColor, getColor, getTheme, setColor, setTheme, swatch, type ColorChoice, type Theme } from '../theme'

const OPTIONS: { v: Theme; label: string }[] = [
  { v: 'classic', label: 'เดิม' },
  { v: 'glass', label: 'กระจก' },
  { v: 'glass-dark', label: 'กระจกมืด' },
]

/** วงกลมเจ็ดสี เรียงอาทิตย์ → เสาร์ */
const DAY_WHEEL = `conic-gradient(${DAYS.map((d, i) => `${swatch(d.color)} ${(i * 100) / 7}% ${((i + 1) * 100) / 7}%`).join(', ')})`

/** สีหลัก: ตามสีประจำวัน (ค่าเริ่มต้น) หรือเลือกเอง 9 สี + ธีม เดิม · Liquid Glass · Liquid Glass มืด (จำในเครื่องนี้) */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [t, setT] = useState<Theme>(getTheme)
  const [color, setC] = useState<ColorChoice>(getColor)
  const today = dayColor()
  const name = (v: ColorChoice) => COLORS.find((c) => c.v === v)?.label
  const pick = (v: ColorChoice) => {
    setColor(v)
    setC(v)
  }
  return (
    <div className={`flex flex-col gap-1 px-3 py-2 ${className}`}>
      <span className="text-xs font-semibold opacity-80">สีธีม: {color === 'auto' ? `วัน${today.day} สี${name(today.color)}` : name(color)}</span>
      <div role="radiogroup" aria-label="สีธีม" className="mb-1.5 flex max-w-52 flex-wrap items-center gap-1.5">
        <button
          type="button"
          role="radio"
          aria-checked={color === 'auto'}
          onClick={() => pick('auto')}
          className={`flex w-full items-center gap-2 rounded-full bg-black/15 px-2 py-1 text-xs font-bold ${color === 'auto' ? 'ring-2 ring-current' : ''}`}
        >
          <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full" style={{ background: DAY_WHEEL }} />
          <span className="flex-1 whitespace-nowrap text-left">ตามสีประจำวัน</span>
          {color === 'auto' && <span aria-hidden="true">✓</span>}
        </button>
        {COLORS.map((c) => (
          <button
            key={c.v}
            type="button"
            role="radio"
            aria-checked={color === c.v}
            aria-label={c.label}
            title={c.label}
            onClick={() => pick(c.v)}
            style={{ background: swatch(c.v), color: c.surface ? '#3b2b00' : '#fff', borderColor: '#fff' }}
            className={`flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-full border-2 text-sm font-extrabold shadow ${color === c.v ? 'scale-110 ring-2 ring-amber' : ''}`}
          >
            {color === c.v && <span aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>
      <span className="text-xs font-semibold opacity-80">ธีม Liquid Glass</span>
      <div role="radiogroup" aria-label="ธีม" className="flex w-fit rounded-full bg-black/15 p-0.5 text-xs font-bold">
        {OPTIONS.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={t === o.v}
            onClick={() => {
              setTheme(o.v)
              setT(o.v)
            }}
            className={`rounded-full px-2.5 py-1 whitespace-nowrap ${t === o.v ? 'bg-white text-stone-900 shadow' : ''}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
