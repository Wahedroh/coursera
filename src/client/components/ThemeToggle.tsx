import { useState } from 'react'
import { COLORS, getColor, getTheme, setColor, setTheme, type Theme, type ThemeColor } from '../theme'

const OPTIONS: { v: Theme; label: string }[] = [
  { v: 'classic', label: 'เดิม' },
  { v: 'glass', label: 'กระจก' },
  { v: 'glass-dark', label: 'กระจกมืด' },
]

/** เลือกสีหลัก 6 สี + ธีม เดิม · Liquid Glass · Liquid Glass มืด (จำในเครื่องนี้) */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [t, setT] = useState<Theme>(getTheme)
  const [color, setC] = useState<ThemeColor>(getColor)
  return (
    <div className={`flex flex-col gap-1 px-3 py-2 ${className}`}>
      <span className="text-xs font-semibold opacity-80">สีธีม: {COLORS.find((c) => c.v === color)!.label}</span>
      <div role="radiogroup" aria-label="สีธีม" className="mb-1.5 flex gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c.v}
            type="button"
            role="radio"
            aria-checked={color === c.v}
            aria-label={c.label}
            title={c.label}
            onClick={() => {
              setColor(c.v)
              setC(c.v)
            }}
            style={{ background: c.hex }}
            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-sm font-extrabold text-white shadow ${color === c.v ? 'scale-110 ring-2 ring-amber' : ''}`}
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
