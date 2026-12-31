import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import Icon from '../components/Icon'
import { loadReader } from '../lib/cardScanner'
import { flatten, lookAtSheet, photoToImage, type Look } from '../lib/sheetScanner'
import { loadTrial, record, tally, type TrialResult } from '../lib/scanTrial'
import type { Group, SheetCode } from '../../shared/omr/layout'
import { classify, combine, PROBLEM_TEXT } from '../../shared/omr/read'
import { trialParts, TRIAL_SHEETS } from '../../shared/omr/trial'

/** ต้องอ่านชัดกี่เฟรมจึงรับ (ใช้ค่ากลางของทุกเฟรม ตัดมือสั่น/แสงวูบ) */
const FRAMES = 4
/** resizeMode none = ห้ามเบราว์เซอร์ครอปภาพ (มุมกระดาษจะหาย) */
const CAMERA = { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, resizeMode: { ideal: 'none' } } as MediaTrackConstraints
const hint = (l: Look): string => {
  if (l.ok) return 'ถือนิ่ง ๆ กำลังอ่าน…'
  if (l.problem === 'none') return 'ให้เห็นกระดาษทั้งแผ่นและ QR'
  if (l.problem === 'old') return 'กระดาษแบบเก่า ใช้ไม่ได้แล้ว พิมพ์ชุดทดลองใหม่'
  if (l.problem === 'corners') return 'ให้เห็นสี่เหลี่ยมดำครบทั้ง 4 มุม'
  return PROBLEM_TEXT[l.problem]
}
/** เลขแผ่นทดลอง · null = ไม่ใช่แผ่นในชุดทดลองปัจจุบัน */
const sheetOf = (code?: SheetCode) => {
  if (code?.type !== 'trial' || code.sheet < 1 || code.sheet > TRIAL_SHEETS) return null
  const [a, b] = [trialParts(code.sheet), code.layout.parts]
  return a.mc === b.mc && a.num === b.num && a.work === b.work ? code.sheet : null
}
const notTrial = (code: SheetCode) => (code.type === 'student' ? 'กระดาษของนักเรียน ยังสแกนลงคะแนนไม่ได้' : 'ไม่ใช่แผ่นในชุดทดลองนี้')

export default function TeacherScanLabScan() {
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [camError, setCamError] = useState<string | null>(null)
  const [say, setSay] = useState('กำลังเปิดกล้อง…')
  const [last, setLast] = useState<TrialResult | null>(null)
  const [count, setCount] = useState(() => loadTrial().length)
  const [busy, setBusy] = useState(false)
  // แผ่นที่เพิ่งอ่านเสร็จ: ไม่อ่านซ้ำจนกว่าจะเปลี่ยนแผ่นหรือครูกดสแกนใหม่
  const done = useRef<number | null>(null)

  const finish = (sheet: number, groups: Group[], frames: number[][][], image: string) => {
    done.current = sheet
    setLast(record(sheet, classify(combine(frames), groups), image))
    setCount(loadTrial().length)
    navigator.vibrate?.(80)
  }

  useEffect(() => {
    let stream: MediaStream | null = null
    let stop = false
    ;(async () => {
      try {
        await loadReader()
        stream = await navigator.mediaDevices.getUserMedia({ video: CAMERA, audio: false })
        if (stop) return stream.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = stream
        await v.play()
        setReady(true)
      } catch (e) {
        setCamError(e instanceof Error && e.name === 'NotAllowedError' ? 'ยังไม่ได้อนุญาตให้ใช้กล้อง กดอนุญาตที่แถบที่อยู่เว็บแล้วเปิดหน้านี้ใหม่ หรือเลือกรูปที่ถ่ายไว้แทน' : 'เปิดกล้องไม่ได้ เลือกรูปที่ถ่ายไว้แทนได้')
      }
    })()
    return () => {
      stop = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    let alive = true
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    let sheet: number | null = null
    let frames: number[][][] = []
    let seenAt = 0
    const draw = (l: Look) => {
      const v = video.current
      const o = overlay.current
      if (!v || !o) return
      // วิดีโอแสดงแบบเห็นทั้งภาพ (มีขอบดำ) → คำนวณตำแหน่งจริงบนจอ
      o.width = v.clientWidth
      o.height = v.clientHeight
      const k = Math.min(o.width / canvas.width, o.height / canvas.height)
      const ox = (o.width - canvas.width * k) / 2
      const oy = (o.height - canvas.height * k) / 2
      const g = o.getContext('2d')!
      if (!l.corners) return
      g.strokeStyle = l.ok ? '#4ade80' : '#fbbf24'
      g.lineWidth = 4
      g.beginPath()
      l.corners.forEach((p, i) => (i ? g.lineTo(ox + p.x * k, oy + p.y * k) : g.moveTo(ox + p.x * k, oy + p.y * k)))
      g.closePath()
      g.stroke()
    }
    void (async () => {
      while (alive) {
        const v = video.current
        if (v && v.videoWidth) {
          canvas.width = v.videoWidth
          canvas.height = v.videoHeight
          ctx.drawImage(v, 0, 0)
          try {
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const l = await lookAtSheet(img)
            if (!alive) return
            draw(l)
            const n = sheetOf(l.code)
            if (n !== null && n === done.current) setSay(`แผ่นที่ ${n} อ่านแล้ว วางแผ่นถัดไปได้เลย`)
            else if (l.code && n === null) setSay(notTrial(l.code))
            else setSay(hint(l))
            if (l.ok && n !== null && n !== done.current) {
              if (n !== sheet || Date.now() - seenAt > 4000) frames = []
              sheet = n
              seenAt = Date.now()
              frames.push(l.dark)
              if (frames.length >= FRAMES) {
                finish(n, l.code.layout.groups, frames, flatten(img, l.map))
                frames = []
              }
            }
          } catch {
            // ภาพเสีย/ตัวอ่านพลาด — อ่านเฟรมถัดไป
          }
        }
        await new Promise((r) => setTimeout(r, 60))
      }
    })()
    return () => {
      alive = false
    }
  }, [ready])

  async function fromPhotos(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    const bad: string[] = []
    for (const f of files) {
      try {
        const img = await photoToImage(f)
        const l = await lookAtSheet(img)
        const n = sheetOf(l.code)
        if (l.ok && n !== null) finish(n, l.code.layout.groups, [l.dark], flatten(img, l.map))
        else bad.push(`${f.name}: ${l.code && n === null ? notTrial(l.code) : hint(l)}`)
      } catch {
        bad.push(`${f.name}: เปิดรูปไม่ได้`)
      }
    }
    setPhotoBad(bad)
    setBusy(false)
  }
  const [photoBad, setPhotoBad] = useState<string[]>([])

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
      <div className="relative flex-1 min-h-0">
        <video ref={video} playsInline muted className="absolute inset-0 w-full h-full object-contain" />
        <canvas ref={overlay} className="absolute inset-0 w-full h-full pointer-events-none" />
        {camError ? (
          <p className="absolute inset-x-6 top-1/3 text-center">{camError}</p>
        ) : (
          <p className="absolute inset-x-4 top-3 mx-auto w-fit rounded-full bg-black/70 px-4 py-1.5 text-center text-sm font-semibold" data-testid="scan-hint" aria-live="polite">
            {say}
          </p>
        )}
      </div>
      <section className="bg-[#FDFBF3] text-stone-900 px-4 py-3 flex flex-col gap-2">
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
        {photoBad.map((s) => (
          <p key={s} className="text-sm text-red-700">
            {s}
          </p>
        ))}
        <div className="flex gap-2">
          {last && ready && (
            <button
              type="button"
              className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold"
              onClick={() => {
                done.current = null
                setLast(null)
              }}
            >
              <Icon n="undo" /> สแกนแผ่นนี้ใหม่
            </button>
          )}
          <label className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold cursor-pointer">
            <Icon n="image" /> {busy ? 'กำลังอ่านรูป…' : 'เลือกรูปที่ถ่ายไว้'}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => void fromPhotos(e.target.files).finally(() => (e.target.value = ''))} />
          </label>
        </div>
      </section>
    </main>
  )
}
