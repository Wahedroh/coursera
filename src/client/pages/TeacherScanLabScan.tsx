import { useState } from 'react'
import { Link } from 'react-router'
import Icon from '../components/Icon'
import SheetCamera, { type Accept } from '../components/SheetCamera'
import { loadTrial, record, tally, type TrialResult } from '../lib/scanTrial'
import type { SheetCode } from '../../shared/omr/layout'
import { trialParts, TRIAL_SHEETS } from '../../shared/omr/trial'
import { sameParts } from '../../shared/scanScore'

function accept(code: SheetCode): Accept {
  if (code.type === 'student') return { refuse: 'กระดาษของนักเรียน สแกนลงคะแนนที่หน้า คะแนนสอบ ของห้องนั้น' }
  if (code.sheet < 1 || code.sheet > TRIAL_SHEETS || !sameParts(trialParts(code.sheet), code.layout.parts)) return { refuse: 'ไม่ใช่แผ่นในชุดทดลองนี้' }
  return { id: String(code.sheet), name: `แผ่นที่ ${code.sheet}` }
}

export default function TeacherScanLabScan() {
  const [last, setLast] = useState<TrialResult | null>(null)
  const [count, setCount] = useState(() => loadTrial().length)
  const [again, setAgain] = useState(0)
  const t = last ? tally([last]) : null
  return (
    <main className="fixed inset-0 bg-black text-white flex flex-col max-w-xl mx-auto">
      <header className="bg-board px-4 py-2 flex items-center justify-between gap-3">
        <Link to="/teacher/scan-lab" className="text-sm font-bold">
          ← ดูผลทดลอง
        </Link>
        <span className="text-sm font-bold" data-testid="scan-count">
          สแกนแล้ว {count}/{TRIAL_SHEETS}
        </span>
      </header>
      <SheetCamera
        accept={accept}
        again={again}
        onRead={(r) => {
          setLast(record(Number(r.id), r.read, r.image))
          setCount(loadTrial().length)
        }}
        actions={
          last && (
            <button
              type="button"
              className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold"
              onClick={() => {
                setAgain((n) => n + 1)
                setLast(null)
              }}
            >
              <Icon n="undo" /> สแกนแผ่นนี้ใหม่
            </button>
          )
        }
      >
        {last && t ? (
          <div data-testid="scan-result" aria-live="polite">
            <b className="text-lg">✓ แผ่นที่ {last.sheet} อ่านแล้ว</b>
            <p className="text-sm">
              ถูกเอง <b>{t.right}</b> · ถามครู <b>{t.ask}</b> · <span className={t.wrong ? 'text-red-700 font-bold' : ''}>อ่านผิด {t.wrong}</span> (จาก {t.total} จุด)
            </p>
          </div>
        ) : (
          <p className="text-sm text-stone-600">วางกระดาษบนโต๊ะสีเข้ม ถือมือถือแนวตั้งเหนือกระดาษ ให้เต็มจอพอดี</p>
        )}
      </SheetCamera>
    </main>
  )
}
