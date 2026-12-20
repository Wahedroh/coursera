import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import Icon from '../components/Icon'

const PRESETS = [1, 3, 5, 10, 15, 20]
const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

/** เสียงปี๊บสั้น ๆ (ไม่ต้องโหลดไฟล์) */
function beep(times: number, ctxRef: { current: AudioContext | null }) {
  try {
    ctxRef.current ??= new AudioContext()
    const ctx = ctxRef.current
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 880
      o.connect(g)
      g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.35
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
      o.start(t)
      o.stop(t + 0.3)
    }
  } catch {
    // เบราว์เซอร์ไม่รองรับเสียง
  }
}

/**
 * นาฬิกาคาบบนจอ: นับถอยหลังถึงหมดคาบ (?until=เวลา) หรือจับเวลากิจกรรม
 * ตัวเลขใหญ่ อ่านได้จากหลังห้อง · เหลือ 1 นาทีขึ้นสีส้ม · หมดเวลามีเสียง
 */
export default function TeacherTimer() {
  const [search] = useSearchParams()
  const untilParam = Number(search.get('until'))
  const [endAt, setEndAt] = useState<number | null>(Number.isFinite(untilParam) && untilParam > Date.now() ? untilParam : null)
  const [total, setTotal] = useState(() => (endAt ? endAt - Date.now() : 0))
  const [pausedLeft, setPausedLeft] = useState<number | null>(null)
  const [label, setLabel] = useState(search.get('label') ?? (endAt ? 'หมดคาบใน' : ''))
  const [custom, setCustom] = useState('')
  const [sound, setSound] = useState(true)
  const [nowT, setNowT] = useState(Date.now())
  const audio = useRef<AudioContext | null>(null)
  const warned = useRef(false)
  const rang = useRef(false)

  useEffect(() => {
    const id = window.setInterval(() => setNowT(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])
  const left = pausedLeft ?? (endAt ? endAt - nowT : 0)
  const running = endAt !== null && pausedLeft === null
  useEffect(() => {
    if (!running) return
    if (left <= 60_000 && left > 0 && !warned.current && total > 120_000) {
      warned.current = true
      if (sound) beep(1, audio)
    }
    if (left <= 0 && !rang.current) {
      rang.current = true
      if (sound) beep(3, audio)
    }
  }, [left, running, sound, total])

  const start = useCallback((minutes: number, name = 'กิจกรรม') => {
    const ms = minutes * 60_000
    // แตะปุ่มถือเป็นการอนุญาตเสียงของเบราว์เซอร์
    audio.current ??= typeof AudioContext !== 'undefined' ? new AudioContext() : null
    setEndAt(Date.now() + ms)
    setTotal(ms)
    setPausedLeft(null)
    setLabel(name)
    warned.current = false
    rang.current = false
  }, [])
  const toggle = () => {
    if (!endAt) return
    if (pausedLeft === null) setPausedLeft(Math.max(0, endAt - Date.now()))
    else {
      setEndAt(Date.now() + pausedLeft)
      setPausedLeft(null)
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === ' ') (e.preventDefault(), toggle())
      if (e.key === 'f') void document.documentElement.requestFullscreen?.().catch(() => {})
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const done = endAt !== null && left <= 0
  const warn = !done && endAt !== null && left <= 60_000
  const pct = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
  const bg = done ? 'bg-red-600 text-white' : warn ? 'bg-amber-400 text-amber-950' : 'bg-board text-white'

  return (
    <main className={`min-h-screen flex flex-col transition-colors ${bg}`} data-testid="timer">
      <div className="no-print flex flex-wrap items-center gap-2 p-3 text-sm">
        <Link to="/teacher" className="opacity-80">
          ← หน้าแรก
        </Link>
        <span className="mx-2 opacity-50">|</span>
        {PRESETS.map((m) => (
          <button key={m} type="button" onClick={() => start(m)} className="rounded-lg bg-white/20 px-3 py-1 font-bold">
            {m} นาที
          </button>
        ))}
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            const m = Number(custom)
            if (m > 0 && m <= 180) start(m)
          }}
        >
          <input aria-label="จำนวนนาที" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="นาที" className="w-16 rounded-lg bg-white/90 text-stone-900 px-2 py-1" />
          <button type="submit" className="rounded-lg bg-white/20 px-3 py-1 font-bold">
            เริ่ม
          </button>
        </form>
        <label className="ml-auto flex items-center gap-1">
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> เสียง
        </label>
        <button type="button" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})} className="rounded-lg bg-white/20 px-3 py-1 font-bold">
          <Icon n="fullscreen" /> เต็มจอ
        </button>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4 text-center">
        {label && <p className="text-3xl md:text-5xl font-bold opacity-90" data-testid="timer-label">{done ? 'หมดเวลา!' : label}</p>}
        <p className="font-extrabold tabular-nums leading-none" style={{ fontSize: 'min(32vw, 55vh)' }} data-testid="timer-digits" aria-live="off">
          {endAt ? fmt(left) : '0:00'}
        </p>
        {endAt && (
          <div className="w-full max-w-4xl h-4 rounded-full bg-black/20 overflow-hidden">
            <div className="h-full bg-white/80" style={{ width: `${pct * 100}%` }} />
          </div>
        )}
        {!endAt && <p className="text-xl opacity-80">เลือกเวลาด้านบน · หรือกด “นาฬิกาคาบ” จากการ์ดกำลังสอนเพื่อนับถึงหมดคาบ</p>}
        {endAt && !done && (
          <button type="button" onClick={toggle} className="rounded-2xl bg-white/20 px-6 py-3 text-xl font-bold">
            {pausedLeft === null ? 'หยุดชั่วคราว' : 'เดินต่อ'}
          </button>
        )}
        <p className="text-xs opacity-70">Space = หยุด/เดินต่อ · F = เต็มจอ</p>
      </div>
    </main>
  )
}
