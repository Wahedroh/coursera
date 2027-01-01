import { useState } from 'react'
import { api } from '../api'
import type { ScanBook, ShareLevel } from '../../shared/scanScore'
import { Card, ErrorBox } from '../ui'

const LEVELS: { id: ShareLevel; label: string; hint: string }[] = [
  { id: 'off', label: 'ไม่ให้ดู', hint: 'เห็นเฉพาะคะแนนรวม' },
  { id: 'marks', label: 'ดูข้อที่ถูกและผิด', hint: 'เห็นคำตอบของตัวเองและรูปกระดาษ แต่ไม่เห็นเฉลย' },
  { id: 'answers', label: 'ดูพร้อมเฉลย', hint: 'เห็นเฉลยทุกข้อด้วย' },
]

/** นักเรียนดูผลรายข้อของตัวเองได้แค่ไหน */
export default function ScanShare({ book, onSaved, handle }: { book: ScanBook; onSaved: () => Promise<void>; handle: (e: unknown) => string }) {
  const [busy, setBusy] = useState<ShareLevel | null>(null)
  const [error, setError] = useState<string | null>(null)
  const now = busy ?? book.share
  const missing = book.students.filter((s) => s.absent || s.score === null).length
  async function pick(share: ShareLevel) {
    setBusy(share)
    setError(null)
    try {
      await api(`/api/teacher/score-items/${book.item.id}/scan/share`, { method: 'PUT', body: { share } })
      await onSaved()
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card className="flex flex-col gap-2 p-4" data-testid="scan-share">
      <h2 className="font-bold">ให้นักเรียนดูผลรายข้อของตัวเอง</h2>
      <div role="radiogroup" aria-label="ให้นักเรียนดูผลรายข้อของตัวเอง" className="flex flex-col">
        {LEVELS.map((l) => (
          <label key={l.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-1 py-1">
            <input type="radio" name="share" className="size-5 shrink-0 accent-[var(--color-board)]" checked={now === l.id} disabled={!!busy} onChange={() => void pick(l.id)} />
            <span>
              <b className="block">{l.label}</b>
              <span className="text-sm text-stone-600">{l.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {now !== 'off' && !book.item.published && <p className="text-sm font-semibold text-amber-800">นักเรียนจะเห็นเมื่อครูกดเผยแพร่คะแนนในตารางคะแนนแล้ว</p>}
      {now !== 'off' && missing > 0 && <p className="text-sm font-semibold text-amber-800">ยังมีคนขาดสอบหรือยังไม่มีคะแนน {missing} คน · ถ้าจะให้สอบย้อนหลังด้วยข้อสอบชุดเดิม ควรรอก่อนเปิดให้ดู</p>}
      <ErrorBox message={error} />
    </Card>
  )
}
