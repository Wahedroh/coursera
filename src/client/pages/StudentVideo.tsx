import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { fileUrl } from '../lib/upload'
import { api, ApiClientError } from '../api'
import ProtectedYouTube, { type WatchState } from '../components/ProtectedYouTube'
import { mergeRanges, rangeSeconds, resumeAt, type SeenRange, type StudentVideoDetail as Video, type VideoWatchResult } from '../../shared/videos'
import ClipWhy from '../components/ClipWhy'
import { ErrorBox, Loading } from '../ui'
import { EXP_RULES, VIDEO_WATCH_RATIO } from '../../shared/points'
import Icon from '../components/Icon'
import MathText from '../components/MathText'

export default function StudentVideo() {
  const { id = '' } = useParams()
  const fromLessons = useSearchParams()[0].get('from') === 'lessons'
  const navigate = useNavigate()
  const [v, setV] = useState<Video | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pct, setPct] = useState(0)
  const [got, setGot] = useState<'no' | 'sending' | 'quiz' | 'yes'>('no')
  const sent = useRef(false)
  // ช่วงที่ดูแล้วทั้งหมด (รวมครั้งก่อน ๆ) · วินาทีที่ดูอยู่ · ความยาวคลิป
  const watch = useRef<WatchState>({ seen: [], position: 0, duration: 0 })
  const before = useRef<SeenRange[]>([])
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [quizMsg, setQuizMsg] = useState<string | null>(null)

  const body = () => {
    const { seen, position, duration } = watch.current
    return { watchedSeconds: rangeSeconds(seen), durationSeconds: duration, seen, position }
  }
  const send = (extra: { answers?: number[] } = {}) => api<VideoWatchResult>(`/api/student/videos/${id}/watched`, { body: { ...body(), ...extra } })
  const percentNow = () => Math.min(100, Math.floor((rangeSeconds(watch.current.seen) * 100) / watch.current.duration))

  // ส่งความคืบหน้า: ทุก ๆ +5% และตอนออกจากหน้า (จำที่ค้างไว้ด้วย) · เซิร์ฟเวอร์รวมกับที่เคยดู
  const lastSent = useRef({ percent: 0, position: 0 })
  const inFlight = useRef(false)
  function sendProgress(leaving = false) {
    if (watch.current.duration <= 1) return
    const now = { percent: percentNow(), position: watch.current.position }
    if (now.percent <= lastSent.current.percent && (!leaving || now.position === lastSent.current.position)) return
    if (leaving) {
      lastSent.current = now
      void fetch(`/api/student/videos/${id}/progress`, { method: 'POST', credentials: 'include', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()) }).catch(() => {})
      return
    }
    if (inFlight.current) return
    inFlight.current = true
    api(`/api/student/videos/${id}/progress`, { body: body() })
      .then(() => {
        lastSent.current = now
      })
      .catch(() => {})
      .finally(() => {
        inFlight.current = false
      })
  }
  useEffect(() => {
    const leave = () => sendProgress(true)
    const hidden = () => document.visibilityState === 'hidden' && leave()
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', hidden)
      leave()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  function onWatch(w: WatchState) {
    watch.current = { ...w, seen: mergeRanges([...before.current, ...w.seen], w.duration) }
    const p = percentNow()
    setPct((old) => Math.max(old, p))
    if (p >= lastSent.current.percent + 5 || (p === 100 && lastSent.current.percent < 100)) sendProgress()
    if (v) reward(v)
  }

  /** ดูรวมกันถึงเกณฑ์แล้ว → ตอบคำถาม (ถ้ามี) หรือรับ EXP */
  function reward(video: Video) {
    if (video.rewarded || sent.current || rangeSeconds(watch.current.seen) + 1 < watch.current.duration * VIDEO_WATCH_RATIO) return
    sent.current = true
    if (video.quiz.length) {
      setAnswers(video.quiz.map(() => null))
      setGot('quiz')
      return
    }
    setGot('sending')
    send()
      .then(() => setGot('yes'))
      .catch(() => {
        sent.current = false
        setGot('no')
      })
  }

  async function submitQuiz(e: React.FormEvent) {
    e.preventDefault()
    setQuizMsg(null)
    try {
      const r = await send({ answers: answers.map((a) => a ?? 0) })
      if (r.awarded || r.correct === r.total) setGot('yes')
      else setQuizMsg(`ถูก ${r.correct}/${r.total} ข้อ — ลองทบทวนแล้วตอบใหม่อีกครั้งนะ`)
    } catch (err) {
      setQuizMsg(err instanceof ApiClientError ? err.message : 'ส่งคำตอบไม่สำเร็จ')
    }
  }

  useEffect(() => {
    api<Video>(`/api/student/videos/${id}`)
      .then((x) => {
        before.current = x.seen
        lastSent.current = { percent: x.percent, position: x.position }
        setPct(x.percent)
        setV(x)
        // เคยดูถึงเกณฑ์แล้วแต่ยังไม่ได้ตอบคำถาม/รับ EXP → ทำต่อได้เลย ไม่ต้องดูใหม่
        if (x.durationSeconds && x.durationSeconds > 1) {
          watch.current = { seen: mergeRanges(x.seen, x.durationSeconds), position: x.position, duration: x.durationSeconds }
          reward(x)
        }
      })
      .catch((e) => (e instanceof ApiClientError && e.status === 401 ? navigate(`/?next=/me/videos/${id}`, { replace: true }) : setError(e.message)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, navigate])

  return (
    <main className="min-h-screen max-w-3xl mx-auto pb-8">
      <header className="px-5 pt-5 pb-3">
        <Link to={fromLessons ? '/me/lessons' : '/me/videos'} className="inline-flex min-h-11 items-center text-sm text-stone-500">
          {fromLessons ? '← เนื้อหาที่เรียน' : '← คลิปทั้งหมด'}
        </Link>
      </header>
      <section className="px-3 sm:px-5 flex flex-col gap-3">
        <ErrorBox message={error} />
        {!v && !error && <Loading />}
        {v && (
          <>
            <ProtectedYouTube videoId={v.youtubeId} title={v.title} startAt={resumeAt(v.position, v.durationSeconds ?? 0)} onWatch={onWatch} />
            <div className="mx-2 rounded-xl bg-white border border-line px-3 py-2 text-sm flex items-center gap-3" data-testid="watch-reward">
              {v.rewarded || got === 'yes' ? (
                <span className="font-semibold text-ok">✓ ทบทวนคลิปนี้แล้ว ได้ +{EXP_RULES.video} EXP</span>
              ) : (
                <>
                  <span className="whitespace-nowrap">
                    ⭐ ดูถึง {Math.round(VIDEO_WATCH_RATIO * 100)}%{v.quiz.length > 0 && ` + ตอบ ${v.quiz.length} ข้อ`} รับ <b>+{EXP_RULES.video} EXP</b>
                  </span>
                  <span className="h-2 flex-1 rounded-full bg-stone-200 overflow-hidden">
                    <span className="block h-full bg-amber-400" style={{ width: `${Math.min(100, (pct / (VIDEO_WATCH_RATIO * 100)) * 100)}%` }} />
                  </span>
                  <span className="text-xs text-stone-500 tabular-nums">ดูแล้ว {pct}%</span>
                </>
              )}
            </div>
            {got === 'quiz' && !v.rewarded && (
              <form onSubmit={submitQuiz} className="mx-2 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-col gap-3" data-testid="video-quiz">
                <b><Icon n="task" /> คำถามท้ายคลิป — ตอบถูกทุกข้อรับ +{EXP_RULES.video} EXP</b>
                {v.quiz.map((q, i) => (
                  <fieldset key={i} className="flex flex-col gap-1">
                    <legend className="font-semibold text-sm mb-1">
                      {i + 1}. <MathText text={q.q} />
                    </legend>
                    {q.image && (
                      <a href={fileUrl(q.image)} target="_blank" rel="noreferrer" className="block mb-1">
                        <img src={fileUrl(q.image)} alt={`รูปคำถามข้อ ${i + 1}`} className="w-full max-h-80 object-contain rounded-xl border border-line bg-white" />
                      </a>
                    )}
                    {q.choices.map((c, k) => (
                      <label key={k} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm bg-white ${answers[i] === k ? 'border-board ring-2 ring-board/20' : 'border-line'}`}>
                        <input type="radio" name={`q-${i}`} checked={answers[i] === k} onChange={() => setAnswers((a) => a.map((x, j) => (j === i ? k : x)))} />
                        <b className="w-4 text-stone-500">{['ก', 'ข', 'ค', 'ง'][k]}</b>
                        <span><MathText text={c} /></span>
                      </label>
                    ))}
                  </fieldset>
                ))}
                {quizMsg && <p className="text-sm font-semibold text-red-700">{quizMsg}</p>}
                <button type="submit" disabled={answers.some((a) => a === null)} className="rounded-xl bg-amber-400 text-amber-950 px-3 py-2 font-bold disabled:opacity-50">
                  ส่งคำตอบ
                </button>
              </form>
            )}
            <h1 className="text-xl font-extrabold px-2" data-testid="video-title">
              {v.title}
            </h1>
            {v.topics.length > 0 && <p className="px-2 text-sm text-stone-600">เรื่อง: {v.topics.join(', ')}</p>}
            <ClipWhy video={{ ...v, rewarded: v.rewarded || got === 'yes' }} className="px-2" />
            {v.description && <p className="text-sm text-stone-600 whitespace-pre-line px-2">{v.description}</p>}
          </>
        )}
      </section>
    </main>
  )
}
