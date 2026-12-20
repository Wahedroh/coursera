import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { CHOICE_LETTERS, type StudentPoll } from '../../shared/poll'
import MathText from './MathText'
import Icon from './Icon'

/** หน้าแรกนักเรียน: ครูเปิดโพลในห้อง → ตอบได้เลย (เปลี่ยนคำตอบได้จนกว่าครูปิด) · ปิดแล้วเห็นเฉลยและผลทั้งห้อง */
export default function StudentPollCard() {
  const [poll, setPoll] = useState<StudentPoll>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const check = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    try {
      setPoll(await api<StudentPoll>('/api/student/poll'))
    } catch {
      // ลองใหม่รอบหน้า
    }
  }, [])
  useEffect(() => {
    const auto = () => void check()
    auto()
    const t = setInterval(auto, 5000)
    document.addEventListener('visibilitychange', auto)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', auto)
    }
  }, [check])
  if (!poll) return null

  async function answer(choice: number) {
    if (!poll?.open) return
    setPoll({ ...poll, mine: choice })
    try {
      await api(`/api/student/poll/${poll.id}`, { method: 'PUT', body: { choice } })
      setMsg('ส่งคำตอบแล้ว · เปลี่ยนได้จนกว่าครูปิดโพล')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'ส่งไม่สำเร็จ')
      void check()
    }
  }
  const total = poll.counts?.reduce((a, b) => a + b, 0) ?? 0
  return (
    <section className="mx-4 mt-4 rounded-2xl border-2 border-board bg-white p-4 flex flex-col gap-3" data-testid="student-poll">
      <b className="text-board">
        <Icon n="chart" /> {poll.open ? 'โพลจากครู — ตอบเลย!' : 'ผลโพล'}
      </b>
      <div className="text-lg font-bold">
        <MathText text={poll.question} />
      </div>
      <div className="grid gap-2">
        {poll.choices.map((c, i) => {
          const mine = poll.mine === i
          const right = poll.correct === i
          const n = poll.counts?.[i] ?? 0
          return (
            <button
              key={i}
              type="button"
              disabled={!poll.open}
              onClick={() => void answer(i)}
              aria-pressed={mine}
              aria-label={`ตอบ ${CHOICE_LETTERS[i]}`}
              className={`relative overflow-hidden rounded-xl border-2 px-3 py-3 text-left font-semibold flex items-center gap-3 ${right ? 'border-emerald-600 bg-emerald-50' : mine ? 'border-board bg-board-soft' : 'border-line bg-white'}`}
            >
              {poll.counts && <span className="absolute inset-y-0 left-0 bg-stone-200/60" style={{ width: `${total ? (n / total) * 100 : 0}%` }} aria-hidden="true" />}
              <span className={`relative shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-extrabold ${mine ? 'bg-board text-white' : 'bg-stone-100'}`}>{CHOICE_LETTERS[i]}</span>
              <span className="relative flex-1">
                <MathText text={c} />
              </span>
              {poll.counts && <span className="relative text-sm tabular-nums">{n} คน</span>}
              {right && <span className="relative text-emerald-700">✓</span>}
            </button>
          )
        })}
      </div>
      {poll.open && msg && <p className="text-sm text-board">{msg}</p>}
      {!poll.open && poll.correct !== null && (
        <p className="text-sm font-semibold">{poll.mine === null ? 'คุณไม่ได้ตอบข้อนี้' : poll.mine === poll.correct ? '🎉 ถูกต้อง!' : 'ยังไม่ถูก ลองดูเฉลยด้านบน'}</p>
      )}
    </section>
  )
}
