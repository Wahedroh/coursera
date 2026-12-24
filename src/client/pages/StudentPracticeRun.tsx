import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, ApiClientError } from '../api'
import { PRACTICE_LETTERS, type PracticeAttempt } from '../../shared/practice'
import { LETTERS } from '../../shared/cardgame'
import MathText from '../components/MathText'
import { Button, Card, Chip, ErrorBox, Loading } from '../ui'

const MODE_LABEL = { step: 'ฝึกทีละข้อ', exam: 'เหมือนสอบจริง', redo: 'ข้อที่ผิด' } as const
/** ตัวเลือกอยู่ในรูปโจทย์ (ไม่ได้พิมพ์) → บอกตัวอักษรอังกฤษคู่กัน เพราะบางรูปใช้ A–D */
const choiceText = (c: string, i: number) => c || `(${LETTERS[i]} ในรูป)`
const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`

export default function StudentPracticeRun() {
  const { id = '' } = useParams()
  // เปลี่ยนรอบ (ทำเฉพาะข้อที่ผิด) = เริ่มหน้าใหม่ทั้งหมด
  return <Run key={id} id={id} />
}

function Run({ id }: { id: string }) {
  const navigate = useNavigate()
  const [a, setA] = useState<PracticeAttempt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pos, setPos] = useState(0)
  const [busy, setBusy] = useState(false)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const [showKey, setShowKey] = useState(false)
  const finishing = useRef(false)
  /** คำตอบส่งทีละคำขอตามลำดับที่กด (เปลี่ยนใจเร็ว ๆ แล้วคำตอบเก่าไม่ทับ) และต้องถึงก่อนกดส่ง */
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiClientError && e.status === 401) return navigate('/', { replace: true })
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่')
    },
    [navigate],
  )
  useEffect(() => {
    api<PracticeAttempt>(`/api/student/practice/attempts/${id}`)
      .then((d) => {
        setA(d)
        setEndsAt(d.remainingMs === null ? null : Date.now() + d.remainingMs)
        const next = d.answers.findIndex((x) => x === null)
        setPos(next < 0 ? d.answers.length - 1 : next)
      })
      .catch(fail)
  }, [id, fail])

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true
    setBusy(true)
    setError(null)
    try {
      await queue.current
      setA(await api<PracticeAttempt>(`/api/student/practice/attempts/${id}/finish`, { body: {} }))
      window.scrollTo(0, 0)
    } catch (e) {
      fail(e)
    } finally {
      finishing.current = false
      setBusy(false)
    }
  }, [id, fail])

  // จับเวลา (แบบเหมือนสอบจริง) · หมดเวลาส่งให้เอง
  const running = !!a && !a.finished && endsAt !== null
  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [running])
  const left = endsAt === null ? null : Math.max(0, endsAt - now)
  const timeUp = running && left === 0
  useEffect(() => {
    if (timeUp) void finish()
  }, [timeUp, finish])

  async function answer(choice: number) {
    if (!a || a.finished || busy) return
    const p = pos
    const exam = a.mode === 'exam'
    const before = a.answers[p]
    if (exam) setA((x) => x && { ...x, answers: x.answers.map((v, i) => (i === p ? choice : v)) })
    else setBusy(true)
    setError(null)
    try {
      const sent = queue.current.then(() => api<{ correct: boolean | null; choice: number }>(`/api/student/practice/attempts/${id}/answer`, { method: 'PUT', body: { index: p, choice } }))
      queue.current = sent.catch(() => {})
      const r = await sent
      if (!exam) setA((x) => x && { ...x, answers: x.answers.map((v, i) => (i === p ? r.choice : v)), marks: x.marks.map((v, i) => (i === p ? r.correct : v)) })
    } catch (e) {
      // ส่งไม่ถึง → คืนคำตอบเดิม ไม่ให้เข้าใจผิดว่าบันทึกแล้ว
      if (exam) setA((x) => x && { ...x, answers: x.answers.map((v, i) => (i === p && v === choice ? before : v)) })
      fail(e)
    } finally {
      if (!exam) setBusy(false)
    }
  }
  function submit() {
    const blank = a!.answers.filter((x) => x === null).length
    if (blank && !window.confirm(`ยังไม่ได้ตอบ ${blank} ข้อ — ส่งเลยไหม?\n\nถ้าตอบไม่ครบจะยังไม่เห็นเฉลย และยังไม่ได้ EXP`)) return
    void finish()
  }
  async function redo() {
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ id: string }>(`/api/student/practice/attempts/${id}/redo`, { body: {} })
      navigate(`/me/practice/${r.id}`, { replace: true })
    } catch (e) {
      fail(e)
      setBusy(false)
    }
  }

  if (!a)
    return (
      <main className="min-h-screen max-w-md mx-auto p-5 flex flex-col gap-3">
        <ErrorBox message={error} />
        {error ? (
          <Link to="/me/practice" className="font-bold text-board underline">
            ← กลับไปเลือกชุด
          </Link>
        ) : (
          <Loading />
        )}
      </main>
    )

  if (a.finished) {
    const wrong = a.marks.filter((m, i) => m !== true && a.questions[i]).length
    return (
      <main className="min-h-screen max-w-md mx-auto p-5 flex flex-col gap-3" data-testid="practice-result">
        <div className="rounded-3xl bg-board p-5 text-center text-white">
          <p>{a.title}</p>
          <p className="text-6xl font-extrabold tabular-nums leading-tight">
            {a.correct}/{a.marks.length}
          </p>
          <p className="font-bold text-amber-200">
            {a.exp > 0 ? `ทำครบแล้ว! +${a.exp} EXP` : !a.complete ? 'ตอบครบทุกข้อเพื่อดูเฉลยและรับ EXP' : a.correct === a.marks.length ? 'ถูกหมดเลย 🎉' : a.mode === 'redo' ? 'ใกล้แล้ว ลองอีกนิด' : 'ทำครบแล้ว!'}
          </p>
        </div>
        <ErrorBox message={error} />
        <Card className="p-4">
          <p className="mb-2 font-bold">ผลรายข้อ</p>
          <ul className="grid grid-cols-6 gap-2">
            {a.marks.map((m, i) => (
              <li key={i} aria-label={`ข้อ ${i + 1} ${m === null ? 'ไม่ได้ตอบ' : m ? 'ถูก' : 'ผิด'}`} className={`rounded-xl py-2 text-center text-sm font-bold ${m === null ? 'bg-stone-100 text-stone-500' : m ? 'bg-board-soft text-board' : 'bg-red-100 text-red-700'}`}>
                {i + 1}
                {m === null ? '–' : m ? '✓' : '✗'}
              </li>
            ))}
          </ul>
        </Card>
        {wrong > 0 && (
          <Button onClick={() => void redo()} disabled={busy}>
            ทำเฉพาะข้อที่ผิด ({wrong} ข้อ)
          </Button>
        )}
        {a.solutions && (
          <Button variant="ghost" onClick={() => setShowKey(!showKey)} aria-expanded={showKey}>
            {showKey ? 'ซ่อนเฉลย' : 'ดูเฉลย'}
          </Button>
        )}
        {showKey &&
          a.solutions &&
          a.questions.map((q, i) => (
            <Card key={i} className="p-4 flex flex-col gap-2" data-testid="practice-solution">
              <p className="text-sm font-bold text-stone-500">
                ข้อ {i + 1} {a.marks[i] ? '✓' : '✗'}
              </p>
              {q ? (
                <>
                  <Question q={q} />
                  <p className="text-sm">
                    เฉลย{' '}
                    <b className="text-board">
                      {PRACTICE_LETTERS[a.solutions![i]!]}. <MathText text={choiceText(q.choices[a.solutions![i]!], a.solutions![i]!)} />
                    </b>
                  </p>
                  {!a.marks[i] && a.answers[i] !== null && (
                    <p className="text-sm text-red-700">
                      เราตอบ {PRACTICE_LETTERS[a.answers[i]!]}. <MathText text={choiceText(q.choices[a.answers[i]!], a.answers[i]!)} />
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-stone-500">ครูแก้ไขข้อนี้แล้ว</p>
              )}
            </Card>
          ))}
        <Link to="/me/practice" className="rounded-2xl py-2 text-center font-bold text-board underline">
          กลับไปเลือกชุด
        </Link>
        <p className="text-center text-sm text-stone-500">มีแค่เรากับครูที่เห็นคะแนน · ไม่มีอันดับ</p>
      </main>
    )
  }

  const q = a.questions[pos]!
  const exam = a.mode === 'exam'
  const picked = a.answers[pos]
  const mark = a.marks[pos]
  const last = pos === a.questions.length - 1
  const answered = a.answers.filter((x) => x !== null).length
  return (
    <main className="min-h-screen max-w-md mx-auto p-5 flex flex-col gap-3" data-testid="practice-run">
      <div className="flex items-center justify-between gap-2">
        <Link to="/me/practice" className="text-sm text-stone-500" aria-label="ออก (กลับมาทำต่อได้)">
          ← ออก
        </Link>
        <b>
          ข้อ {pos + 1} จาก {a.questions.length}
        </b>
        {left !== null ? <Chip tone={left < 60_000 ? 'red' : 'amber'}>⏱ {mmss(left)}</Chip> : <Chip tone="green">{MODE_LABEL[a.mode]}</Chip>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-board transition-all" style={{ width: `${(answered / a.questions.length) * 100}%` }} />
      </div>
      <Card className="p-4 text-lg">
        <Question q={q} />
      </Card>
      <div className="flex flex-col gap-2">
        {q.choices.map((c, i) => {
          const mine = picked === i
          const tone = !mine ? 'border-line bg-white' : mark === false ? 'border-red-400 bg-red-50' : 'border-board bg-board-soft'
          return (
            <button key={i} type="button" disabled={busy || timeUp || (!exam && picked !== null)} onClick={() => void answer(i)} aria-pressed={mine} aria-label={`ตอบ ${PRACTICE_LETTERS[i]}`} className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-3 text-left ${tone}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-extrabold ${!mine ? 'bg-stone-100' : mark === false ? 'bg-red-600 text-white' : 'bg-board text-white'}`}>{PRACTICE_LETTERS[i]}</span>
              <span className="min-w-0 flex-1">
                <MathText text={choiceText(c, i)} />
              </span>
              {mine && !exam && mark !== null && <b className={mark ? 'text-board' : 'text-red-700'}>{mark ? '✓ ถูก' : '✗ ผิด'}</b>}
            </button>
          )
        })}
      </div>
      <ErrorBox message={error} />
      {!exam && picked !== null && (
        <p role="status" className={`rounded-2xl border-2 p-3 text-center font-bold ${mark ? 'border-board bg-board-soft text-board' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {mark ? 'ถูกต้อง 🎉' : 'ยังไม่ถูก ไม่เป็นไร เดี๋ยวได้ลองข้อนี้อีก'}
        </p>
      )}
      {!exam && picked !== null && (last ? <Button onClick={() => void finish()} disabled={busy}>ดูผล</Button> : <Button onClick={() => setPos(pos + 1)}>ข้อถัดไป</Button>)}
      {exam && (
        <>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1 disabled:opacity-50" disabled={pos === 0} onClick={() => setPos(pos - 1)}>
              ก่อนหน้า
            </Button>
            <Button variant={last ? 'ghost' : 'primary'} className="flex-1 disabled:opacity-50" disabled={last} onClick={() => setPos(pos + 1)}>
              ข้อถัดไป
            </Button>
          </div>
          <div className="grid grid-cols-8 gap-1.5" role="group" aria-label="ไปที่ข้อ">
            {a.answers.map((x, i) => (
              <button key={i} type="button" onClick={() => setPos(i)} aria-label={`ไปข้อ ${i + 1}${x === null ? ' ยังไม่ตอบ' : ' ตอบแล้ว'}`} aria-current={i === pos} className={`rounded-lg border-2 py-1.5 text-sm font-bold ${i === pos ? 'border-ink' : 'border-transparent'} ${x === null ? 'bg-stone-100 text-stone-500' : 'bg-board-soft text-board'}`}>
                {i + 1}
              </button>
            ))}
          </div>
          <Button onClick={submit} disabled={busy || answered === 0}>
            ส่งคำตอบ ({answered}/{a.questions.length})
          </Button>
        </>
      )}
    </main>
  )
}

function Question({ q }: { q: { q: string; image?: string } }) {
  return (
    <div className="flex flex-col gap-2">
      {q.q && (
        <div className="whitespace-pre-line">
          <MathText text={q.q} />
        </div>
      )}
      {q.image && <img src={`/api/files/${q.image}`} alt="โจทย์" className="max-h-[45vh] w-full rounded-xl object-contain" />}
    </div>
  )
}
