import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { CHOICE_LETTERS, type TeacherPoll as Poll } from '../../shared/poll'
import { qrSvg } from '../components/QrCard'
import MathText from '../components/MathText'
import { Card, ErrorBox } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'

const input = 'w-full border-2 border-line rounded-xl px-3 py-2 bg-white'
const BAR = ['bg-rose-500', 'bg-sky-500', 'bg-amber-500', 'bg-emerald-500', 'bg-violet-500', 'bg-orange-500']

/** กราฟแท่งแนวนอน (ใช้ทั้งหน้าครูและจอฉาย) */
export function PollBars({ poll, big, hide }: { poll: NonNullable<Poll>; big?: boolean; hide?: boolean }) {
  const max = Math.max(1, ...poll.counts)
  return (
    <ul className={`flex flex-col ${big ? 'gap-4' : 'gap-2'}`} data-testid="poll-bars">
      {poll.choices.map((c, i) => {
        const n = poll.counts[i]
        const pct = poll.answered ? Math.round((n / poll.answered) * 100) : 0
        const right = !poll.open && poll.correct === i
        return (
          <li key={i} className="flex items-center gap-3">
            <span className={`shrink-0 rounded-xl font-extrabold text-center ${big ? 'w-14 text-3xl py-1' : 'w-9 py-0.5'} ${right ? 'bg-emerald-600 text-white' : 'bg-stone-100'}`}>{CHOICE_LETTERS[i]}</span>
            <div className="flex-1 min-w-0">
              <div className={big ? 'text-2xl' : 'text-sm'}>
                <MathText text={c} /> {right && '✓'}
              </div>
              {!hide && (
                <div className={`mt-1 rounded-full bg-stone-100 overflow-hidden ${big ? 'h-8' : 'h-4'}`}>
                  <div className={`h-full ${BAR[i]} transition-all`} style={{ width: `${(n / max) * 100}%` }} />
                </div>
              )}
            </div>
            {!hide && <span className={`shrink-0 tabular-nums font-bold text-right ${big ? 'w-32 text-3xl' : 'w-20 text-sm'}`}>{n} ({pct}%)</span>}
          </li>
        )
      })}
    </ul>
  )
}

/** โพลสด 1 ข้อ: ตั้งคำถาม (มีสูตร LaTeX ได้) → ฉายขึ้นจอ → นักเรียนตอบในมือถือ → กราฟขึ้นสด */
export default function TeacherPoll() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [error, setError] = useState<string | null>(null)
  const [poll, setPoll] = useState<Poll>(null)
  const [className, setClassName] = useState('')
  const [question, setQuestion] = useState('')
  const [choices, setChoices] = useState('ก\nข\nค\nง')
  const [correct, setCorrect] = useState('')
  const [editing, setEditing] = useState(false)
  const [project, setProject] = useState(false)
  const [hideUntilClose, setHideUntilClose] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api<Poll>(`/api/teacher/classes/${id}/poll`).then(setPoll).catch((e) => setError(handle(e))), [id, handle])
  useEffect(() => {
    void load()
    api<{ class: { name: string } }>(`/api/teacher/classes/${id}/students`)
      .then((d) => setClassName(d.class.name))
      .catch(() => {})
  }, [id, load])
  // เปิดอยู่: ดึงยอดทุก 2 วินาที
  useEffect(() => {
    if (!poll?.open) return
    const t = window.setInterval(() => void load(), 2000)
    return () => window.clearInterval(t)
  }, [poll?.open, load])

  const list = choices
    .split('\n')
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 6)
  async function start() {
    setBusy(true)
    setError(null)
    try {
      await api(`/api/teacher/classes/${id}/polls`, { body: { question: question.trim() || 'เลือกคำตอบ', choices: list, correct: correct === '' ? null : Number(correct) } })
      setEditing(false)
      await load()
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(false)
    }
  }
  async function close() {
    if (!poll) return
    await api(`/api/teacher/polls/${poll.id}/close`, { body: {} }).catch((e) => setError(handle(e)))
    await load()
  }
  const site = `${location.origin}/`
  const { n, d } = qrSvg(site, 'Byte')

  if (project && poll)
    return (
      <div className="fixed inset-0 z-50 bg-white text-stone-900 p-8 flex flex-col gap-6 overflow-auto" data-testid="poll-projector">
        <div className="flex items-start gap-6">
          <div className="flex-1 min-w-0">
            <p className="text-xl text-stone-500">โพล · {className}</p>
            <div className="text-4xl font-bold leading-snug">
              <MathText text={poll.question} />
            </div>
          </div>
          <div className="text-center shrink-0">
            <svg viewBox={`0 0 ${n} ${n}`} className="w-40 h-40" shapeRendering="crispEdges" aria-label="QR เข้าแอป">
              <rect width={n} height={n} fill="#fff" />
              <path d={d} fill="#000" />
            </svg>
            <p className="text-sm text-stone-500">เปิดแอป → ตอบโพลที่หน้าแรก</p>
          </div>
        </div>
        <PollBars poll={poll} big hide={poll.open && hideUntilClose} />
        <div className="mt-auto flex items-center gap-4">
          <p className="text-3xl font-extrabold tabular-nums" data-testid="poll-answered">
            ตอบแล้ว {poll.answered}/{poll.students} คน
          </p>
          {poll.open && (
            <button type="button" onClick={() => void close()} className="ml-auto rounded-2xl bg-board text-white px-6 py-3 text-xl font-bold">
              ปิดโพล & {poll.correct !== null ? 'เฉลย' : 'ดูผล'}
            </button>
          )}
          <button type="button" onClick={() => setProject(false)} className={`${poll.open ? '' : 'ml-auto '}rounded-2xl bg-stone-100 px-6 py-3 text-xl font-bold`}>
            ออกจากจอฉาย
          </button>
        </div>
      </div>
    )

  const showForm = editing || !poll
  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
        ← {className || 'หน้าห้อง'}
      </Link>
      <h1 className="text-2xl font-extrabold">
        <Icon n="chart" /> โพลสด 1 ข้อ
      </h1>
      <ErrorBox message={error} />
      {showForm && (
        <Card className="p-4 flex flex-col gap-3" data-testid="poll-form">
          <label className="text-sm font-semibold">
            คำถาม (ใส่สูตรได้ เช่น $v = u + at$)
            <textarea className={input} rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="เว้นว่างได้ถ้าโจทย์อยู่บนกระดาน" />
          </label>
          {question.trim() && (
            <div className="rounded-xl bg-stone-50 p-2 text-sm">
              <MathText text={question} />
            </div>
          )}
          <label className="text-sm font-semibold">
            ตัวเลือก (บรรทัดละ 1 ตัวเลือก · 2–6 ตัวเลือก)
            <textarea className={input} rows={4} value={choices} onChange={(e) => setChoices(e.target.value)} />
          </label>
          <label className="text-sm font-semibold">
            ข้อที่ถูก
            <select className={input} value={correct} onChange={(e) => setCorrect(e.target.value)}>
              <option value="">ไม่มี (ถามความเห็น)</option>
              {list.map((c, i) => (
                <option key={i} value={i}>
                  {CHOICE_LETTERS[i]}. {c}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={busy || list.length < 2} onClick={() => void start()} className="rounded-xl bg-board text-white px-4 py-2 font-bold">
              เปิดโพล
            </button>
            {poll && (
              <button type="button" onClick={() => setEditing(false)} className="rounded-xl bg-stone-100 px-4 py-2 font-bold">
                ยกเลิก
              </button>
            )}
          </div>
        </Card>
      )}
      {poll && !editing && (
        <Card className="p-4 flex flex-col gap-3" data-testid="poll-current">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${poll.open ? 'bg-amber-400 text-amber-950' : 'bg-stone-200'}`}>{poll.open ? '● เปิดอยู่' : 'ปิดแล้ว'}</span>
            <b className="tabular-nums">
              ตอบแล้ว {poll.answered}/{poll.students} คน
            </b>
          </div>
          <div className="text-lg font-bold">
            <MathText text={poll.question} />
          </div>
          <PollBars poll={poll} />
          <label className="text-sm flex items-center gap-2">
            <input type="checkbox" checked={hideUntilClose} onChange={(e) => setHideUntilClose(e.target.checked)} /> บนจอฉาย: ซ่อนกราฟจนกว่าจะปิดโพล (กันลอกคำตอบกัน)
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setProject(true)} className="rounded-xl bg-amber-400 text-amber-950 px-4 py-2 font-bold">
              <Icon n="fullscreen" /> ฉายขึ้นจอ
            </button>
            {poll.open && (
              <button type="button" onClick={() => void close()} className="rounded-xl bg-board text-white px-4 py-2 font-bold">
                ปิดโพล & {poll.correct !== null ? 'เฉลย' : 'ดูผล'}
              </button>
            )}
            <button type="button" onClick={() => setEditing(true)} className="rounded-xl border-2 border-line bg-white px-4 py-2 font-bold">
              + โพลใหม่
            </button>
          </div>
          <p className="text-xs text-stone-500">นักเรียนเปิดแอป → หน้าแรกจะขึ้นโพลให้ตอบ (เปลี่ยนคำตอบได้จนกว่าครูปิด) · ครูเห็นแค่จำนวน ไม่เห็นว่าใครตอบอะไร</p>
        </Card>
      )}
    </TeacherLayout>
  )
}
