import { useState } from 'react'
import { topScorers, topScorersText, type ScoreRow } from '../../shared/scores'
import { Card } from '../ui'

const MEDAL = ['🥇', '🥈', '🥉']

/** 3 อันดับแรกของรายการสอบ + ปุ่มคัดลอกไปแชร์ */
export default function TopScorersCard({ rows, title, className, maxScore }: { rows: ScoreRow[]; title: string; className: string; maxScore: number }) {
  const [copied, setCopied] = useState(false)
  const [fallback, setFallback] = useState(false)
  const top = topScorers(rows)
  if (top.length === 0) return null
  const text = topScorersText(top, { title, className, maxScore })

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setFallback(true)
    }
  }

  return (
    <Card className="p-3 flex flex-col gap-2" data-testid="top-scorers">
      <div className="flex items-center justify-between gap-2">
        <b>🏆 3 อันดับแรก</b>
        <button type="button" onClick={copy} className="rounded-xl bg-board text-white px-3 py-1.5 text-sm font-bold">
          {copied ? 'คัดลอกแล้ว ✓' : '📋 คัดลอกไปแชร์'}
        </button>
      </div>
      <ol className="flex flex-col gap-1 text-sm">
        {top.map((t, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>
              {MEDAL[t.rank - 1]} {t.name}
            </span>
            <b>
              {t.score}/{maxScore}
            </b>
          </li>
        ))}
      </ol>
      {fallback && (
        <label className="text-xs text-stone-500">
          คัดลอกอัตโนมัติไม่ได้ — กดค้างในกล่องแล้วเลือก "คัดลอก"
          <textarea readOnly value={text} rows={top.length + 2} className="mt-1 w-full rounded-xl border border-line p-2 text-sm text-stone-800" onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </Card>
  )
}
