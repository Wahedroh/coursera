import { useState } from 'react'
import { getTheme, setTheme, type Theme } from '../theme'

const OPTIONS: { v: Theme; label: string }[] = [
  { v: 'classic', label: 'เดิม' },
  { v: 'glass', label: 'กระจก' },
  { v: 'glass-dark', label: 'กระจกมืด' },
]

/** เลือกธีม: เดิม · Liquid Glass · Liquid Glass มืด (จำในเครื่องนี้) */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [t, setT] = useState<Theme>(getTheme)
  return (
    <div className={`flex flex-col gap-1 px-3 py-2 ${className}`}>
      <span className="text-xs font-semibold opacity-80">ธีม Liquid Glass</span>
      <div role="radiogroup" aria-label="ธีม" className="inline-flex self-start rounded-full bg-black/15 p-0.5 text-xs font-bold">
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
