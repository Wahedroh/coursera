import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, ApiClientError } from '../api'
import { PRACTICE_LETTERS, readiness, type PracticeAnswer, type PracticeAttempt } from '../../shared/practice'
import { LETTERS } from '../../shared/cardgame'
import { closeParens } from '../../shared/mathAnswer'
import FillAnswer, { FillText } from '../components/FillAnswer'
import { PaperResult, PaperRun } from '../components/PracticePaper'
import MathText from '../components/MathText'
import { Button, Card, Chip, ErrorBox, Loading } from '../ui'

const MODE_LABEL = { step: 'ฝึกทีละข้อ', exam: 'เหมือนสอบจริง', redo: 'ข้อที่ผิด' } as const
/** ตัวเลือกอยู่ในรูปโจทย์ (ไม่ได้พิมพ์) → บอกตัวอักษรอังกฤษคู่กัน เพราะบางรูปใช้ A–D */
const choiceText = (c: string, i: number) => c || `(${LETTERS[i]} ในรูป)`
type Shown = NonNullable<PracticeAttempt['questions'][number]>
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
  /** ข้อเติมคำตอบ: ที่กำลังพิมพ์ · แบบสอบจริงบันทึกให้เองเมื่อหยุดพิมพ์ เปลี่ยนข้อ ออก หรือส่ง */
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const unsaved = useRef(new Map<number, string | null>())
  const timer = useRef(0)
  const answerRef = useRef<(choice: PracticeAnswer | null, p: number) => Promise<void>>(async () => {})
  /** ส่งที่พิมพ์ค้างไว้ทั้งหมด (รวมที่ส่งไม่ถึงรอบก่อน) */
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const items = [...unsaved.current]
    unsaved.current.clear()
    for (const [p, v] of items) void answerRef.current(v, p)
  }, [])
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      flush()
    }
  }, [flush])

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
      flush()
      await queue.current
      setA(await api<PracticeAttempt>(`/api/student/practice/attempts/${id}/finish`, { body: {} }))
      window.scrollTo(0, 0)
    } catch (e) {
      fail(e)
    } finally {
      finishing.current = false
      setBusy(false)
    }
  }, [id, fail, flush])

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

  /** พิมพ์ในข้อเติมคำตอบ */
  function type(text: string, p = pos) {
    setDrafts((d) => ({ ...d, [p]: text }))
    setError(null)
    if (a?.mode !== 'exam') return
    unsaved.current.set(p, closeParens(text.trim()) || null)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 600)
  }
  function go(p: number) {
    flush()
    setError(null)
    setPos(p)
  }
  async function answer(choice: PracticeAnswer | null, p = pos) {
    if (!a || a.finished || (busy && a.mode !== 'exam')) return
    const exam = a.mode === 'exam'
    const before = a.answers[p]
    if (exam) setA((x) => x && { ...x, answers: x.answers.map((v, i) => (i === p ? choice : v)) })
    else setBusy(true)
    setError(null)
    try {
      const sent = queue.current.then(() => api<{ correct: boolean | null; choice: PracticeAnswer | null }>(`/api/student/practice/attempts/${id}/answer`, { method: 'PUT', body: typeof choice === 'number' ? { index: p, choice } : { index: p, text: choice ?? '' } }))
      queue.current = sent.catch(() => {})
      const r = await sent
      if (!exam) setA((x) => x && { ...x, answers: x.answers.map((v, i) => (i === p ? r.choice : v)), marks: x.marks.map((v, i) => (i === p ? r.correct : v)) })
    } catch (e) {
      // ส่งไม่ถึง → คืนคำตอบเดิม ไม่ให้เข้าใจผิดว่าบันทึกแล้ว
      if (exam) setA((x) => x && { ...x, answers: x.answers.map((v, i) => (i === p && v === choice ? before : v)) })
      // ข้อความที่พิมพ์ยังอยู่บนจอ → ส่งซ้ำรอบหน้า
      if (exam && typeof choice !== 'number' && !unsaved.current.has(p)) unsaved.current.set(p, choice)
      fail(e)
    } finally {
      if (!exam) setBusy(false)
    }
  }
  useEffect(() => {
    answerRef.current = answer
  })
  /** ตอบแล้วไหม (นับที่พิมพ์ค้างอยู่ด้วย) */
  const hasAnswer = (i: number) => (a?.mode === 'exam' && drafts[i] !== undefined ? drafts[i].trim() !== '' : a?.answers[i] !== null)
  function submit() {
    const blank = a!.answers.filter((_, i) => !hasAnswer(i)).length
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
    const ready = a.history ? readiness({ correct: a.correct, total: a.marks.length }) : null
    const again = a.history && a.history.tryNo > 1 ? a.history : null
    const wrong = a.marks.filter((m, i) => m !== true && a.questions[i]).length
    return (
      <main className="min-h-screen max-w-md mx-auto p-5 flex flex-col gap-3" data-testid="practice-result">
        <div className="rounded-3xl bg-board p-5 text-center text-white">
          <p>{a.title}</p>
          {ready && (
            <div data-testid="ready">
              <p className="mt-2 text-sm font-bold">ความพร้อมสอบจริง</p>
              <p className="text-6xl font-extrabold leading-tight tabular-nums">{ready.pct}%</p>
              <p className="mx-auto mb-3 w-fit rounded-full bg-white px-4 py-1 font-extrabold text-board">{ready.label}</p>
            </div>
          )}
          <p className={`${ready ? 'text-2xl' : 'text-6xl'} font-extrabold tabular-nums leading-tight`}>
            {ready && 'ได้ '}
            {a.correct}/{a.marks.length}
          </p>
          <p className="font-bold">
            ถูก {a.correct} ข้อ · ผิด {a.marks.filter((m) => m === false).length} ข้อ{a.complete ? '' : ` · ไม่ได้ตอบ ${a.marks.filter((m) => m === null).length} ข้อ`}
          </p>
          <p className="font-bold text-amber-200">
            {a.exp > 0 ? `ทำครบแล้ว! +${a.exp} EXP` : !a.complete ? a.paper ? 'หมดเวลาก่อนตอบครบ ลองอีกครั้งเพื่อรับ EXP' : 'ตอบครบทุกข้อเพื่อดูเฉลยและรับ EXP' : a.correct === a.marks.length ? 'ถูกหมดเลย 🎉' : a.mode === 'redo' ? 'ใกล้แล้ว ลองอีกนิด' : 'ทำครบแล้ว!'}
          </p>
        </div>
        <ErrorBox message={error} />
        {ready && (
          <p className="text-center text-sm text-stone-600" data-testid="ready-note">
            {again
              ? `ทำครั้งที่ ${again.tryNo} · ครั้งแรกพร้อม ${readiness(again.first).pct}% · ถ้าเคยเห็นเฉลยแล้ว ตัวเลขครั้งนี้อาจสูงกว่าความพร้อมจริง`
              : 'คิดจากข้อที่ตอบถูกในชุดนี้ · เป็นค่าประมาณ ไม่ใช่คะแนนสอบจริง'}
          </p>
        )}
        {a.paper && <PaperResult a={a} />}
        {!a.paper && <Card className="p-4">
          <p className="mb-2 font-bold">ผลรายข้อ</p>
          <ul className="grid grid-cols-6 gap-2">
            {a.marks.map((m, i) => (
              <li key={i} aria-label={`ข้อ ${i + 1} ${m === null ? 'ไม่ได้ตอบ' : m ? 'ถูก' : 'ผิด'}`} className={`rounded-xl py-2 text-center text-sm font-bold ${m === null ? 'bg-stone-100 text-stone-500' : m ? 'bg-ok-soft text-ok' : 'bg-red-100 text-red-700'}`}>
                {i + 1}
                {m === null ? '–' : m ? '✓' : '✗'}
              </li>
            ))}
          </ul>
        </Card>}
        {wrong > 0 && !a.paper && (
          <Button onClick={() => void redo()} disabled={busy}>
            ทำเฉพาะข้อที่ผิด ({wrong} ข้อ)
          </Button>
        )}
        {a.solutions && !a.paper && (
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
                      <AnswerText q={q} answer={a.solutions![i]!} />
                    </b>
                  </p>
                  {!a.marks[i] && a.answers[i] !== null && (
                    <p className="text-sm text-red-700">
                      เราตอบ <AnswerText q={q} answer={a.answers[i]!} />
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

  if (a.paper)
    return (
      <PaperRun
        a={a}
        time={left === null ? null : { text: mmss(left), low: left < 60_000 }}
        disabled={busy || timeUp}
        error={error && <ErrorBox message={error} />}
        text={(i) => drafts[i] ?? String(a.answers[i] ?? '')}
        onAnswer={(choice, i) => void answer(choice, i)}
        onType={type}
        onFlush={flush}
        onSubmit={() => window.confirm('ส่งคำตอบเลยไหม? ส่งแล้วจะเห็นคะแนนและเฉลยทันที') && void finish()}
        exit={
          <Link to="/me/practice" className="text-sm text-stone-500" aria-label="ออก (กลับมาทำต่อได้)">
            ← ออก
          </Link>
        }
      />
    )

  const q = a.questions[pos]!
  const exam = a.mode === 'exam'
  const picked = a.answers[pos]
  const mark = a.marks[pos]
  const draft = drafts[pos] ?? (typeof picked === 'string' ? picked : '')
  const send = () => {
    if (!busy && picked === null && draft.trim()) void answer(closeParens(draft.trim()))
  }
  const last = pos === a.questions.length - 1
  const answered = a.answers.filter((_, i) => hasAnswer(i)).length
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
      {q.fill && (
        <>
          <FillAnswer
            key={pos}
            label={`คำตอบข้อ ${pos + 1}`}
            value={!exam && typeof picked === 'string' ? picked : draft}
            unit={q.fill.unit}
            plain={q.fill.plain}
            disabled={busy || timeUp || (!exam && picked !== null)}
            mark={exam || picked === null ? null : mark}
            onChange={(v) => type(v)}
            onEnter={exam ? undefined : send}
          />
          {!exam && picked === null && (
            <Button onClick={send} disabled={busy || !draft.trim()}>
              ส่งคำตอบ
            </Button>
          )}
        </>
      )}
      <div className="flex flex-col gap-2 empty:hidden">
        {q.choices.map((c, i) => {
          const mine = picked === i
          const tone = !mine ? 'border-line bg-white' : mark === false ? 'border-red-400 bg-red-50' : mark && !exam ? 'border-ok bg-ok-soft' : 'border-board bg-board-soft'
          return (
            <button key={i} type="button" disabled={busy || timeUp || (!exam && picked !== null)} onClick={() => void answer(i)} aria-pressed={mine} aria-label={`ตอบ ${PRACTICE_LETTERS[i]}`} className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-3 text-left ${tone}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-extrabold ${!mine ? 'bg-stone-100' : mark === false ? 'bg-red-600 text-white' : mark && !exam ? 'bg-ok text-white' : 'bg-board text-white'}`}>{PRACTICE_LETTERS[i]}</span>
              <span className="min-w-0 flex-1">
                <MathText text={choiceText(c, i)} />
              </span>
              {mine && !exam && mark !== null && <b className={mark ? 'text-ok' : 'text-red-700'}>{mark ? '✓ ถูก' : '✗ ผิด'}</b>}
            </button>
          )
        })}
      </div>
      <ErrorBox message={error} />
      {!exam && picked !== null && (
        <p role="status" className={`rounded-2xl border-2 p-3 text-center font-bold ${mark ? 'border-ok bg-ok-soft text-ok' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {mark ? 'ถูกต้อง 🎉' : 'ยังไม่ถูก ไม่เป็นไร เดี๋ยวได้ลองข้อนี้อีก'}
        </p>
      )}
      {!exam && picked !== null && (last ? <Button onClick={() => void finish()} disabled={busy}>ดูผล</Button> : <Button onClick={() => go(pos + 1)}>ข้อถัดไป</Button>)}
      {exam && (
        <>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1 disabled:opacity-50" disabled={pos === 0} onClick={() => go(pos - 1)}>
              ก่อนหน้า
            </Button>
            <Button variant={last ? 'ghost' : 'primary'} className="flex-1 disabled:opacity-50" disabled={last} onClick={() => go(pos + 1)}>
              ข้อถัดไป
            </Button>
          </div>
          <div className="grid grid-cols-8 gap-1.5" role="group" aria-label="ไปที่ข้อ">
            {a.answers.map((_, i) => (
              <button key={i} type="button" onClick={() => go(i)} aria-label={`ไปข้อ ${i + 1}${hasAnswer(i) ? ' ตอบแล้ว' : ' ยังไม่ตอบ'}`} aria-current={i === pos} className={`rounded-lg border-2 py-1.5 text-sm font-bold ${i === pos ? 'border-ink' : 'border-transparent'} ${hasAnswer(i) ? 'bg-board-soft text-board' : 'bg-stone-100 text-stone-500'}`}>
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

/** คำตอบ 1 ข้อเป็นข้อความ (ตัวเลือก หรือที่เติม) */
function AnswerText({ q, answer }: { q: Shown; answer: PracticeAnswer }) {
  if (typeof answer === 'string') return <FillText text={answer} unit={q.fill?.unit} />
  return (
    <>
      {PRACTICE_LETTERS[answer]}. <MathText text={choiceText(q.choices[answer], answer)} />
    </>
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
