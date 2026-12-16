import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, ApiClientError } from '../api'
import { CARD_RULES, LETTERS, type StudentCardGame as Game } from '../../shared/cardgame'
import type { AvatarConfig } from '../../shared/avatar'
import { AvatarArt } from '../components/PixelArt'
import { fileUrl } from '../lib/upload'
import { ErrorBox, Loading } from '../ui'
import Icon from '../components/Icon'
import { avatarOf, useStartIn } from '../components/CardGameParts'
import MathText from '../components/MathText'

const COLORS = ['bg-red-500', 'bg-blue-500', 'bg-amber-500', 'bg-green-600']

/** นักเรียนตอบเกมการ์ดในเครื่องตัวเอง: ข้อเปลี่ยนตามจอครู · เปลี่ยนคำตอบได้จนกว่าหมดเวลา/เฉลย · เห็นเฉลยหลังครูกด
 *  ก่อนเล่น: อ่านกฎ ติ๊ก ✓ ครบทุกข้อ → ห้องรอ (ตัวละครของฉัน) จนครูกดเริ่มเกม
 *  ออกจากหน้าเกมระหว่างเล่น (สลับแอป/ปิดหน้า/ย้อนกลับ/กดออก) = จบเกมของคนนั้น ตอบต่อไม่ได้ — กันออกไปหาคำตอบ */
export default function StudentCardGame() {
  const { id = '' } = useParams()
  const [g, setG] = useState<Game | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState<number | null>(null)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const key = useRef('')
  const leaving = useRef(false)
  const [confirmExit, setConfirmExit] = useState(false)
  const [checked, setChecked] = useState<boolean[]>(() => CARD_RULES.map(() => false))
  const [readying, setReadying] = useState(false)
  const [appealText, setAppealText] = useState('')
  const [appealing, setAppealing] = useState(false)
  const [me, setMe] = useState<{ nickname: string; config: AvatarConfig } | null>(null)
  const navigate = useNavigate()

  const load = useCallback(
    () =>
      api<Game>(`/api/student/card-games/${id}`)
        .then((x) => {
          setG(x)
          setError(null)
          // ตั้งนาฬิกาใหม่เฉพาะเมื่อเปลี่ยนข้อ/สถานะ (ไม่ให้เวลากระโดดทุกครั้งที่ดึง)
          const k = `${x.current}:${x.revealed}:${x.ended}:${x.startsInMs > 0}`
          if (k !== key.current) {
            key.current = k
            setDeadline(x.remainingMs === null ? null : Date.now() + x.remainingMs)
          }
        })
        .catch((e) => setError(e instanceof ApiClientError ? e.message : 'เชื่อมต่อไม่ได้ กำลังลองใหม่…')),
    [id],
  )
  useEffect(() => {
    void load()
    // ดึงสถานะทุก 2.5 วินาที เฉพาะตอนเปิดหน้านี้อยู่ · จบเกมแล้วหยุด
    const t = setInterval(() => document.visibilityState === 'visible' && key.current.split(':')[2] !== 'true' && void load(), 2500)
    document.addEventListener('visibilitychange', load)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', load)
    }
  }, [load])
  const startIn = useStartIn(g?.startsInMs, load)
  /** เกมกำลังเล่นอยู่ (อ่านกฎแล้ว ครูเริ่มแล้ว นับถอยหลังจบแล้ว ยังไม่จบเกม ยังไม่ออก) — ช่วงที่ออกจากหน้าแล้วนับว่าจบเกม */
  const inPlay = !!g && !g.ended && !g.left && g.ready && !g.lobby && startIn === 0
  const isReady = !!g?.ready && !g.ended
  // ตัวละครของฉัน (โชว์ในห้องรอ)
  useEffect(() => {
    if (!isReady || me) return
    api<{ nickname: string; config: unknown }>('/api/student/avatar')
      .then((a) => setMe({ nickname: a.nickname, config: avatarOf(a.config) }))
      .catch(() => {})
  }, [isReady, me])
  // ครูอนุมัติให้กลับเข้าเกม → จับการออกจากหน้าได้อีกครั้ง
  const isLeft = !!g?.left
  useEffect(() => {
    if (!isLeft) leaving.current = false
  }, [isLeft])
  async function sendAppeal() {
    setAppealing(true)
    try {
      await api(`/api/student/card-games/${id}/appeal`, { body: { reason: appealText } })
      await load()
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'ส่งไม่สำเร็จ ลองกดอีกครั้ง')
    } finally {
      setAppealing(false)
    }
  }
  async function acceptRules() {
    setReadying(true)
    try {
      await api(`/api/student/card-games/${id}/ready`, { body: {} })
      await load()
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'ส่งไม่สำเร็จ ลองกดอีกครั้ง')
    } finally {
      setReadying(false)
    }
  }

  const leave = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    // keepalive: ส่งถึงแม้หน้ากำลังถูกปิด/สลับแอป
    fetch(`/api/student/card-games/${id}/leave`, { method: 'POST', credentials: 'include', keepalive: true })
      .then((r) => r.json() as Promise<{ left?: boolean }>)
      .then((x) => {
        if (x.left) setG((p) => p && { ...p, left: true })
        else leaving.current = false
      })
      .catch(() => {
        leaving.current = false
      })
  }, [id])
  useEffect(() => {
    if (!inPlay) return
    const onVis = () => document.visibilityState === 'hidden' && leave()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', leave)
    window.addEventListener('popstate', leave)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('popstate', leave)
    }
  }, [inPlay, leave])
  // ระหว่างเล่น: กันจอดับเอง (จอดับ = ออกจากหน้า)
  useEffect(() => {
    if (!inPlay || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let alive = true
    navigator.wakeLock
      .request('screen')
      .then((l) => (alive ? (lock = l) : void l.release()))
      .catch(() => {})
    return () => {
      alive = false
      void lock?.release().catch(() => {})
    }
  }, [inPlay])
  useEffect(() => {
    if (deadline === null) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [deadline])

  if (!g) return error ? <ErrorBox message={error} /> : <Loading />
  const left = deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000))
  const open = !g.revealed && !g.ended && left !== 0

  async function choose(k: number) {
    if (!g || !open) return
    setSending(k)
    setG({ ...g, mine: k })
    try {
      await api(`/api/student/card-games/${id}/answer`, { method: 'PUT', body: { qIndex: g.current, answer: k } })
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'ส่งไม่สำเร็จ ลองกดอีกครั้ง')
      void load()
    } finally {
      setSending(null)
    }
  }

  return (
    <main className="min-h-screen max-w-md mx-auto flex flex-col">
      <header className="bg-board text-white px-4 pt-4 pb-3 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          {inPlay ? (
            <button type="button" className="text-xs opacity-80" onClick={() => setConfirmExit(true)}>
              ← ออกจากเกม
            </button>
          ) : (
            <Link to="/me" className="text-xs opacity-80">
              ← หน้าแรก
            </Link>
          )}
          <p className="text-xs opacity-85 truncate"><Icon n="cards" /> {g.quizTitle}</p>
          <b className="text-lg" data-testid="device-q-no">
            {g.ended ? 'จบเกมแล้ว' : !g.ready ? 'กฎก่อนเล่น' : g.lobby ? 'ห้องรอ' : `ข้อ ${g.current + 1} / ${g.total}`}
          </b>
        </div>
        <button type="button" onClick={() => void load()} aria-label="รีเฟรชเกม" className="rounded-full bg-white/15 w-10 h-10 text-xl font-bold active:bg-white/30">
          ⟳
        </button>
        {!g.ended && (g.revealed ? <span className="rounded-full bg-white/20 px-3 py-1 text-sm font-bold">เฉลยแล้ว</span> : left !== null && <span className={`rounded-full w-12 h-12 flex items-center justify-center text-xl font-extrabold tabular-nums ${left <= 5 ? 'bg-red-500 animate-pulse' : 'bg-amber-400 text-amber-950'}`}>{left || <Icon n="alarm" />}</span>)}
      </header>
      <section className="p-4 flex flex-col gap-3 flex-1">
        <ErrorBox message={error} />
        {!g.ended && !g.left && g.ready && (
          <p className="rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-900" data-testid="device-stay-warning">
            <Icon n="warning" /> อยู่หน้านี้จนจบเกม — สลับแอป ปิดหน้า หรือกดออก = จบเกมของคุณทันที ตอบต่อไม่ได้
          </p>
        )}
        {confirmExit && inPlay && (
          <div role="dialog" aria-label="ออกจากเกม" className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 flex flex-col gap-2">
            <b>ออกจากเกมเลยไหม?</b>
            <p className="text-sm text-stone-700">ออกแล้วกลับมาตอบต่อไม่ได้ ข้อที่ตอบไว้แล้วยังนับคะแนน</p>
            <div className="flex gap-2">
              <button type="button" className="flex-1 rounded-xl bg-red-600 text-white font-bold py-2" onClick={() => { leave(); navigate('/me') }}>
                ออกจากเกม
              </button>
              <button type="button" className="flex-1 rounded-xl border-2 border-line bg-white font-bold py-2" onClick={() => setConfirmExit(false)}>
                เล่นต่อ
              </button>
            </div>
          </div>
        )}
        {g.left && !g.ended ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl bg-white border-2 border-line p-6 text-center" data-testid="device-left">
            <span className="text-5xl"><Icon n="logout" /></span>
            <b className="text-xl">คุณออกจากหน้าเกมระหว่างเล่น</b>
            <p className="text-stone-600">จบเกมของคุณแล้ว ตอบต่อไม่ได้ — รอเพื่อนเล่นให้จบเกมนะ</p>
            <p className="text-sm text-stone-500">ข้อที่ตอบไว้ก่อนออกยังนับคะแนน · ครูจบเกมแล้วสรุปผลจะขึ้นที่นี่</p>
            <div className="mt-2 w-full rounded-2xl border-2 border-line bg-stone-50 p-3 text-left" data-testid="device-appeal">
              {g.appeal === 'none' ? (
                <>
                  <b>เผลอออกจากเกม?</b>
                  <p className="text-sm text-stone-600">ส่งคำขอให้ครูอนุมัติ แล้วกลับเข้าเล่นต่อได้</p>
                  <input value={appealText} onChange={(e) => setAppealText(e.target.value)} maxLength={200} placeholder="เหตุผล เช่น สายโทรเข้า จอดับเอง" aria-label="เหตุผลที่ออกจากเกม" className="mt-2 w-full rounded-xl border-2 border-line bg-white px-3 py-2" />
                  <button type="button" disabled={appealing} onClick={() => void sendAppeal()} className="mt-2 w-full rounded-xl bg-board py-2.5 font-extrabold text-white disabled:opacity-50">
                    {appealing ? 'กำลังส่ง…' : 'ขอกลับเข้าเกม'}
                  </button>
                </>
              ) : g.appeal === 'pending' ? (
                <p className="text-center font-bold text-amber-800">⏳ ส่งคำขอแล้ว รอครูอนุมัติ… (อยู่หน้านี้ไว้)</p>
              ) : (
                <p className="text-center font-bold text-red-700">ครูไม่อนุมัติให้กลับเข้าเกม — รอเพื่อนเล่นให้จบนะ</p>
              )}
            </div>
          </div>
        ) : !g.ended && !g.ready ? (
          <div className="rounded-3xl bg-white border-2 border-line p-5 flex flex-col gap-3" data-testid="device-rules">
            <b className="text-xl text-center">
              <Icon n="cards" /> กฎก่อนเล่น
            </b>
            <p className="text-sm text-stone-600 text-center">อ่านแล้วติ๊ก ✓ ให้ครบทุกข้อ</p>
            {CARD_RULES.map((r, i) => (
              <label key={i} className={`flex items-start gap-3 rounded-2xl border-2 p-3 font-semibold ${checked[i] ? 'border-green-500 bg-green-50' : 'border-line'}`}>
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-green-600" checked={checked[i]} onChange={(e) => setChecked((c) => c.map((x, k) => (k === i ? e.target.checked : x)))} aria-label={`กฎข้อ ${i + 1}`} />
                <span>
                  {i + 1}. {r}
                </span>
              </label>
            ))}
            <button type="button" disabled={!checked.every(Boolean) || readying} onClick={() => void acceptRules()} className="rounded-2xl bg-board py-3 text-lg font-extrabold text-white disabled:opacity-40">
              {readying ? 'กำลังส่ง…' : 'เข้าใจแล้ว พร้อมเล่น ✓'}
            </button>
          </div>
        ) : g.lobby ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl bg-board p-6 text-center text-white" data-testid="device-lobby">
            <p className="text-lg font-bold opacity-90">พร้อมแล้ว! รอครูเริ่มเกม…</p>
            <div className="flex h-48 items-end justify-center animate-bounce [animation-duration:2s]">{me ? <AvatarArt config={me.config} size={9} label="ตัวละครของฉัน" /> : <span className="text-6xl"><Icon n="cards" /></span>}</div>
            {me?.nickname && <b className="text-amber-200">“{me.nickname}”</b>}
            <span className="rounded-full bg-white/15 px-4 py-1 text-sm font-bold" data-testid="device-ready-count">
              พร้อมแล้ว {g.readyCount} คน
            </span>
            <p className="text-sm opacity-80">อย่าเพิ่งออกจากหน้านี้ · ครูกดเริ่มแล้วจะนับถอยหลัง</p>
          </div>
        ) : startIn > 0 && !g.ended ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center" data-testid="device-start-countdown">
            <p className="text-lg font-bold text-stone-600">เกมจะเริ่มใน</p>
            <span className="flex h-36 w-36 items-center justify-center rounded-full bg-amber-400 text-7xl font-extrabold text-amber-950 tabular-nums animate-pulse" aria-live="polite" aria-label={`เริ่มใน ${startIn} วินาที`}>
              {startIn}
            </span>
            <p className="text-sm text-stone-500">เตรียมตัว! โจทย์จะขึ้นที่นี่ แล้วแตะคำตอบได้เลย</p>
          </div>
        ) : g.ended && g.summary ? (
          <div className="rounded-3xl bg-white border-2 border-line p-6 text-center flex flex-col gap-2" data-testid="device-summary">
            <span className="text-5xl">{g.summary.answered ? '🎉' : <Icon n="cards" />}</span>
            <b className="text-2xl">
              ถูก {g.summary.correct} / {g.total} ข้อ
            </b>
            <span className="text-sm text-stone-600">ตอบ {g.summary.answered} ข้อ</span>
            {g.left && <span className="text-sm font-semibold text-red-700" data-testid="device-summary-left">ออกจากหน้าเกมระหว่างเล่น — นับเฉพาะข้อที่ตอบก่อนออก</span>}
            {g.summary.exp > 0 && <span className="mx-auto rounded-full bg-amber-400 px-4 py-1 font-extrabold text-amber-950">+{g.summary.exp} EXP</span>}
            <Link to="/me" className="mt-2 underline text-board font-bold">
              กลับหน้าแรก
            </Link>
          </div>
        ) : (
          <>
            {g.revealed && (
              <div className={`rounded-2xl p-4 text-center text-white font-extrabold text-xl ${g.mine === null ? 'bg-stone-500' : g.mine === g.correct ? 'bg-green-600' : 'bg-red-500'}`} data-testid="device-result">
                {g.mine === null ? 'ข้อนี้ไม่ได้ตอบ' : g.mine === g.correct ? '✅ ถูกต้อง!' : '❌ ยังไม่ถูก'}
                <span className="block text-sm font-semibold">
                  คำตอบคือ {LETTERS[g.correct!]}
                  {g.question.choices[g.correct!] ? <> · <MathText text={g.question.choices[g.correct!]} /></> : ''}
                </span>
              </div>
            )}
            {(g.question.q || g.question.image) && (
              <div className="rounded-2xl bg-white border-2 border-line p-3 font-semibold">
                <MathText text={g.question.q} />
                {g.question.image && <img src={fileUrl(g.question.image)} alt={`รูปโจทย์ข้อ ${g.current + 1}`} className={`max-h-[40vh] mx-auto rounded-xl ${g.question.q ? 'mt-2' : ''}`} />}
              </div>
            )}
            <div className="flex flex-col gap-2.5" data-testid="device-choices">
              {g.question.choices.map((c, k) => {
                const picked = g.mine === k
                const right = g.revealed && g.correct === k
                const dim = (g.mine !== null || g.revealed) && !picked && !right
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={!open || sending !== null}
                    onClick={() => void choose(k)}
                    aria-pressed={picked}
                    aria-label={`ตอบ ${LETTERS[k]}${c ? ` ${c}` : ''}`}
                    className={`flex items-center gap-3 rounded-2xl p-4 text-left text-lg font-extrabold text-white transition ${COLORS[k]} ${dim ? 'opacity-40' : ''} ${picked ? 'ring-4 ring-ink ring-offset-2' : ''} disabled:cursor-default`}
                  >
                    <span className="w-10 h-10 rounded-xl bg-white/90 text-stone-900 flex items-center justify-center text-xl shrink-0">{LETTERS[k]}</span>
                    <span className="flex-1">{c ? <MathText text={c} /> : <span className="opacity-80 font-semibold">ตัวเลือก {LETTERS[k]}</span>}</span>
                    {right && '✓'}
                  </button>
                )
              })}
            </div>
            <p className="text-center text-sm font-bold text-board" data-testid="device-status">
              {g.revealed ? 'รอครูไปข้อถัดไป…' : g.mine !== null ? `ส่งแล้ว ✓ เลือก ${LETTERS[g.mine]}${open ? ' · เปลี่ยนได้จนกว่าจะหมดเวลา/ครูเฉลย' : ''}` : open ? 'แตะเพื่อเลือกคำตอบ' : 'หมดเวลา'}
            </p>
          </>
        )}
      </section>
    </main>
  )
}
