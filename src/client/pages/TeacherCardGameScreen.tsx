import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { avatarOf, Countdown, GameControls, GameResults, useCardGame, useCountdown, useStartIn } from '../components/CardGameParts'
import { AvatarArt } from '../components/PixelArt'
import { qrSvg } from '../components/QrCard'
import { LETTERS, type CardGameResult } from '../../shared/cardgame'
import { fileUrl } from '../lib/upload'
import { ErrorBox, Loading } from '../ui'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'
import MathText from '../components/MathText'

/** จอหน้าห้อง: คำถาม · ใครตอบแล้ว (ไม่บอกคำตอบจนกว่าเฉลย) · กราฟคำตอบ · ผลเกม */
export default function TeacherCardGameScreen() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [error, setError] = useState<string | null>(null)
  const onError = useCallback((e: unknown) => setError(handle(e)), [handle])
  const { state, reload } = useCardGame(id, onError)
  const [result, setResult] = useState<CardGameResult | null>(null)
  const [showWrong, setShowWrong] = useState(false)

  useEffect(() => {
    if (state?.ended && !result) api<CardGameResult>(`/api/teacher/card-games/${id}/result`).then(setResult).catch(onError)
  }, [state?.ended, result, id, onError])
  useEffect(() => setShowWrong(false), [state?.current])
  // หมดเวลา → เฉลยอัตโนมัติ (ครั้งเดียวต่อข้อ)
  const left = useCountdown(state)
  const startIn = useStartIn(state?.startsInMs, reload)
  async function begin() {
    try {
      await api(`/api/teacher/card-games/${id}/begin`, { body: {} })
      await reload()
    } catch (e) {
      onError(e)
    }
  }
  async function decide(studentId: string, allow: boolean) {
    try {
      await api(`/api/teacher/card-games/${id}/appeals`, { body: { studentId, allow } })
      await reload()
    } catch (e) {
      onError(e)
    }
  }
  async function startNow() {
    try {
      await api(`/api/teacher/card-games/${id}/goto`, { body: { index: 0 } })
      await reload()
    } catch (e) {
      onError(e)
    }
  }
  const autoRevealed = useRef(-1)
  // ตั้งเวลาเฉลยครั้งเดียวต่อข้อ (รอคำตอบที่กำลังส่งจากมือถืออีก 2.5 วินาที) — การดึงสถานะทุก 1.5 วินาทีต้องไม่ยกเลิกตัวจับเวลา
  useEffect(() => {
    if (left !== 0 || !state || state.revealed || state.ended || autoRevealed.current === state.current) return
    autoRevealed.current = state.current
    window.setTimeout(() => {
      api(`/api/teacher/card-games/${id}/reveal`, { body: {} })
        .then(() => reload())
        .catch(onError)
    }, 2500)
  }, [left, state, id, reload, onError])

  if (!state) return error ? <ErrorBox message={error} /> : <Loading />
  const q = state.questions[state.current]
  const answered = state.roster.filter((r) => state.answers[r.id] !== undefined)
  const onDevice = new Set(state.devices)
  const gone = new Set(state.left)
  const counts = q.choices.map((_, k) => answered.filter((r) => state.answers[r.id] === k).length)
  const scanUrl = `${location.origin}/teacher/card-games/${id}/scan`
  const qr = qrSvg(scanUrl, 'Byte')

  const scanLink = (
    <Link to={`/teacher/card-games/${id}/scan`} className="flex items-center gap-2 rounded-xl bg-white text-stone-900 p-1.5 pr-3 text-xs font-bold" title="สแกน QR นี้ด้วยมือถือครู เพื่อเปิดกล้อง">
      <svg viewBox={`0 0 ${qr.n} ${qr.n}`} className="w-16 h-16" shapeRendering="crispEdges" aria-hidden>
        <rect width={qr.n} height={qr.n} fill="#fff" />
        <path d={qr.d} fill="#000" />
      </svg>
      <Icon n="camera" /> มือถือครู
      <br />
      สแกนเพื่อเปิดกล้อง
    </Link>
  )
  return (
    <main className="min-h-screen bg-[#16402f] text-white p-4 sm:p-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <Link to="/teacher/card-game" className="text-sm opacity-75">
            ← เกมการ์ด
          </Link>
          <h1 className="text-2xl font-extrabold">
            <Icon n="cards" /> {state.quizTitle} · {state.class.name}
          </h1>
        </div>
        {state.lobby && scanLink}
        {!state.ended && !state.lobby && (
          <div className="flex items-center gap-4">
            <Countdown left={left} big />
            <span className="text-xl">
              ข้อ <b>{state.current + 1}</b> / {state.questions.length} · ตอบแล้ว{' '}
              <b data-testid="scanned-count">
                {answered.length} / {state.roster.length}
              </b>
              {gone.size > 0 && (
                <span className="text-base text-red-300" data-testid="left-count">
                  {' '}
                  · <Icon n="logout" /> ออกจากเกม {gone.size}
                </span>
              )}
              {onDevice.size > 0 && (
                <span className="opacity-80 text-base" data-testid="device-count">
                  {' '}
                  (<Icon n="phone" /> {onDevice.size} · <Icon n="cards" /> {answered.length - onDevice.size})
                </span>
              )}
            </span>
            {scanLink}
          </div>
        )}
      </header>
      <ErrorBox message={error} />
      {!state.ended && state.appeals.length > 0 && (
        <section className="rounded-2xl bg-amber-300 p-4 text-amber-950" data-testid="appeals">
          <b className="text-lg">✋ ขอกลับเข้าเกม {state.appeals.length} คน (เผลอออกจากหน้าเกม)</b>
          <div className="mt-2 flex flex-col gap-2">
            {state.appeals.map((a) => {
              const r = state.roster.find((x) => x.id === a.studentId)
              return (
                <div key={a.studentId} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/70 px-3 py-2">
                  <span className="flex-1 font-bold">
                    {r ? `${r.no}. ${r.name}` : ''} {a.reason && <span className="font-normal">· “{a.reason}”</span>}
                  </span>
                  <button type="button" onClick={() => void decide(a.studentId, true)} className="rounded-lg bg-green-700 px-3 py-1.5 font-bold text-white" aria-label={`ให้กลับเข้าเกม ${r?.name ?? ''}`}>
                    ให้กลับเข้าเกม
                  </button>
                  <button type="button" onClick={() => void decide(a.studentId, false)} className="rounded-lg border-2 border-amber-900/40 px-3 py-1.5 font-bold" aria-label={`ไม่อนุมัติ ${r?.name ?? ''}`}>
                    ไม่อนุมัติ
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      )}
      {state.ended ? (
        result ? (
          <div className="bg-[#FDFBF3] text-stone-900 rounded-3xl p-5">
            <GameResults result={result} state={state} />
          </div>
        ) : (
          <Loading />
        )
      ) : state.lobby ? (
        <section className="flex flex-1 flex-col items-center gap-5 text-center" data-testid="lobby">
          <p className="text-2xl font-bold opacity-90">ห้องรอ · มีเครื่อง: อ่านกฎ ติ๊ก ✓ · ใช้การ์ด: ชูการ์ดให้ครูสแกน</p>
          <span className="rounded-full bg-amber-300 px-6 py-2 text-3xl font-extrabold text-amber-950" data-testid="lobby-ready-count">
            พร้อมแล้ว {state.ready.length} / {state.roster.length} คน
          </span>
          {state.ready.length > 0 && (
            <p className="-mt-2 text-lg opacity-90" data-testid="lobby-split">
              <Icon n="phone" /> ในเครื่อง {state.ready.filter((p) => p.via === 'device').length} · <Icon n="cards" /> ใช้การ์ด {state.ready.filter((p) => p.via === 'card').length}
            </p>
          )}
          <div className="flex w-full flex-wrap items-end justify-center gap-4" data-testid="lobby-players">
            {state.ready.map((p) => {
              const r = state.roster.find((x) => x.id === p.id)
              const name = r?.name.split(' ')[0] ?? ''
              return (
                <div key={p.id} className="flex w-24 flex-col items-center gap-1">
                  <AvatarArt config={avatarOf(p.avatar)} size={5} label={name} />
                  <span className="w-full truncate rounded-lg bg-white/15 px-1 text-sm font-bold">
                    <Icon n={p.via === 'card' ? 'cards' : 'phone'} /> {name}
                  </span>
                </div>
              )
            })}
            {state.ready.length === 0 && <p className="text-lg opacity-70">ยังไม่มีใครเข้าห้องรอ</p>}
          </div>
          {(() => {
            const readySet = new Set(state.ready.map((p) => p.id))
            const waiting = state.roster.filter((r) => !readySet.has(r.id))
            if (!waiting.length) return <p className="text-xl font-bold text-green-300" data-testid="lobby-not-ready">✓ เข้าห้องรอครบทุกคนแล้ว</p>
            return (
              <div className="w-full rounded-2xl bg-white/10 p-4 text-left" data-testid="lobby-not-ready">
                <p className="mb-2 font-bold">
                  ยังไม่เข้าห้องรอ <span className="rounded-full bg-red-400 px-2 text-red-950">{waiting.length} คน</span>
                  <span className="ml-2 text-sm font-normal opacity-75">(ใช้การ์ด QR: ชูการ์ดให้ครูสแกน)</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {waiting.map((r) => (
                    <span key={r.id} className="rounded-lg bg-white/10 px-2 py-1 text-sm font-bold">
                      {r.no}. {r.name.split(' ')[0]} <span className="font-normal opacity-70">({r.zipgradeId})</span>
                    </span>
                  ))}
                </div>
              </div>
            )
          })()}
          <p className="text-xl">
            <Icon n="phone" /> มีมือถือ/iPad: เปิดแอป → แตะแบนเนอร์ <Icon n="cards" /> → อ่านกฎ ติ๊ก ✓ · ไม่มี → ชูการ์ด QR ให้ครูสแกน (หันด้านไหนก็ได้)
          </p>
          <button type="button" onClick={() => void begin()} className="rounded-2xl bg-white px-8 py-4 text-2xl font-extrabold text-board">
            เริ่มเกม ▶
          </button>
        </section>
      ) : startIn > 0 ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-5 text-center" data-testid="start-countdown">
          <p className="text-2xl font-bold opacity-90">เกมจะเริ่มใน</p>
          <span className="flex h-48 w-48 items-center justify-center rounded-full bg-amber-300 text-8xl font-extrabold text-amber-950 tabular-nums animate-pulse" aria-live="polite" aria-label={`เริ่มใน ${startIn} วินาที`}>
            {startIn}
          </span>
          <p className="text-xl">
            <Icon n="phone" /> มีมือถือ/iPad: เปิดแอป → แตะแบนเนอร์ <Icon n="cards" /> (หรือกด ⟳ รีเฟรช) · ไม่มี → เตรียมชูการ์ด QR
          </p>
          <button type="button" onClick={() => void startNow()} className="rounded-2xl bg-white px-6 py-3 text-lg font-extrabold text-board">
            เริ่มเลย ▶
          </button>
        </section>
      ) : (
        <>
          <div className="rounded-2xl bg-white text-stone-900 p-5 text-2xl sm:text-3xl font-extrabold" data-testid="game-question">
            <MathText text={q.q} />
            {q.image && <img src={fileUrl(q.image)} alt={`รูปโจทย์ข้อ ${state.current + 1}`} className={`max-h-[55vh] mx-auto rounded-xl ${q.q ? 'mt-3' : ''}`} />}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {q.choices.map((c, k) => {
              const right = state.revealed && k === q.answer
              return (
                <div key={k} className={`rounded-2xl p-4 text-xl font-bold flex gap-3 items-center ${right ? 'bg-green-400 text-green-950' : state.revealed ? 'bg-white/10 opacity-70' : 'bg-white/15'}`}>
                  <span className="w-10 h-10 rounded-xl bg-white/90 text-stone-900 flex items-center justify-center text-2xl font-extrabold shrink-0">{LETTERS[k]}</span>
                  <span className="flex-1">{c ? <MathText text={c} /> : <span className="opacity-60">ตัวเลือก {LETTERS[k]} (ในรูป)</span>}</span>
                  {state.revealed && <span className="text-lg tabular-nums">{counts[k]} คน</span>}
                  {right && '✓'}
                </div>
              )
            })}
          </div>
          {state.revealed ? (
            <div className="rounded-2xl bg-white/10 p-4 flex flex-col gap-2" data-testid="game-reveal">
              {q.choices.map((_, k) => (
                <div key={k} className="flex items-center gap-3">
                  <b className="w-6">{LETTERS[k]}</b>
                  <div className={`h-6 rounded-r-lg ${k === q.answer ? 'bg-green-400' : 'bg-white/40'}`} style={{ width: `${answered.length ? (counts[k] / answered.length) * 100 : 0}%`, minWidth: 4 }} />
                  <span className="tabular-nums">{counts[k]}</span>
                </div>
              ))}
              <p>
                ตอบถูก <b>{counts[q.answer]}</b> / {answered.length} คน{answered.length ? ` (${Math.round((counts[q.answer] / answered.length) * 100)}%)` : ''}
                {' · '}
                <button type="button" className="underline" onClick={() => setShowWrong((v) => !v)}>
                  {showWrong ? 'ซ่อนชื่อ' : 'แสดงชื่อคนที่ตอบผิด'}
                </button>
              </p>
              {showWrong && (
                <p className="text-sm">
                  {answered
                    .filter((r) => state.answers[r.id] !== q.answer)
                    .map((r) => `${r.name.split(' ')[0]} (${LETTERS[state.answers[r.id]]})`)
                    .join(', ') || 'ไม่มี 🎉'}
                </p>
              )}
            </div>
          ) : (
            <div>
              <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }} data-testid="answered-grid">
                {state.roster.map((r) => (
                  <div key={r.id} title={r.name} className={`h-11 rounded-lg px-2 flex items-center justify-center gap-1 font-bold text-sm truncate ${gone.has(r.id) ? 'bg-red-400/80 text-red-950' : onDevice.has(r.id) ? 'bg-sky-300 text-sky-950' : state.answers[r.id] !== undefined ? 'bg-green-400 text-green-950' : 'bg-white/10 text-white/60'}`}>
                    {gone.has(r.id) ? <><Icon n="logout" />{' '}</> : onDevice.has(r.id) ? <><Icon n="phone" />{' '}</> : state.answers[r.id] !== undefined && '✓ '}
                    {r.name.split(' ')[0]} <span className="font-normal opacity-80">({r.zipgradeId})</span>
                  </div>
                ))}
              </div>
              <p className="text-sm opacity-75 mt-2">เขียว ✓ = ครูสแกนการ์ดแล้ว · ฟ้า <Icon n="phone" /> = ตอบในเครื่องตัวเอง · แดง <Icon n="logout" /> = ออกจากหน้าเกมระหว่างเล่น (จบเกมของคนนั้น) · ยังไม่แสดงว่าตอบอะไรจนกว่าจะเฉลย</p>
              <p className="mt-2 inline-block rounded-xl bg-white text-stone-900 px-3 py-1.5 text-sm font-bold"><Icon n="phone" /> มีมือถือ/iPad? เปิดแอป → แตะแบนเนอร์ <Icon n="cards" /> · ไม่มี → ชูการ์ด QR</p>
            </div>
          )}
          <GameControls state={state} reload={reload} onError={onError} onEnded={setResult} />
        </>
      )}
    </main>
  )
}
