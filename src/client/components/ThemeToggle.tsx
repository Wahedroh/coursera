import { useState } from 'react'
import { getTheme, setTheme, type Theme } from '../theme'

/** สลับธีม แบบเดิม ↔ Liquid Glass (จำในเครื่องนี้) */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [t, setT] = useState<Theme>(getTheme)
  const glass = t === 'glass'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={glass}
      onClick={() => {
        const next: Theme = glass ? 'classic' : 'glass'
        setTheme(next)
        setT(next)
      }}
      className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${className}`}
    >
      <span aria-hidden="true" className={`relative inline-block h-5 w-9 rounded-full transition-colors ${glass ? 'bg-sky-400' : 'bg-stone-400/60'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${glass ? 'left-[1.1rem]' : 'left-0.5'}`} />
      </span>
      ธีม Liquid Glass
    </button>
  )
}
