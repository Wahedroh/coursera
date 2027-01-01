import { useEffect, useRef, useState, type ReactNode } from 'react'
import Icon from './Icon'
import { loadReader } from '../lib/cardScanner'
import { flatten, lookAtSheet, photoToImage, type Look } from '../lib/sheetScanner'
import type { SheetCode } from '../../shared/omr/layout'
import { type Dark, classify, combine, PROBLEM_TEXT, type GroupRead } from '../../shared/omr/read'

/** ต้องอ่านชัดกี่เฟรมจึงรับ (ใช้ค่ากลางของทุกเฟรม ตัดมือสั่น/แสงวูบ) */
const FRAMES = 4
/** resizeMode none = ห้ามเบราว์เซอร์ครอปภาพ (มุมกระดาษจะหาย) */
const CAMERA = { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, resizeMode: { ideal: 'none' } } as MediaTrackConstraints
const hint = (l: Look): string => {
  if (l.ok) return 'ถือนิ่ง ๆ กำลังอ่าน…'
  if (l.problem === 'none') return 'ให้เห็นกระดาษทั้งแผ่นและ QR'
  if (l.problem === 'old') return 'กระดาษแบบเก่า ใช้ไม่ได้แล้ว พิมพ์ใหม่'
  if (l.problem === 'corners') return 'ให้เห็นสี่เหลี่ยมดำครบทั้ง 4 มุม'
  return PROBLEM_TEXT[l.problem]
}

/** id ของแผ่นสำรอง (ยังไม่รู้ว่าเป็นของใคร) */
export const SPARE_ID = 'spare:'
/** แผ่นนี้รับไหม: id = แผ่นไหน (กันอ่านซ้ำ) + ชื่อที่บอกครู · refuse = เหตุผลที่ไม่รับ */
export type Accept = { id: string; name: string } | { refuse: string }
export type SheetReading = { id: string; code: SheetCode; read: GroupRead[]; image: string }

/** จอสแกนกระดาษคำตอบ: ส่องกล้องแล้วจับภาพเอง หรือเลือกรูปที่ถ่ายไว้ · again เปลี่ยนค่า = ยอมอ่านแผ่นเดิมซ้ำ */
export default function SheetCamera({ accept, onRead, again = 0, paused, children, actions }: { accept: (code: SheetCode) => Accept; onRead: (r: SheetReading) => void | Promise<void>; again?: number; /** พักกล้อง (ครูกำลังตรวจข้อที่ไม่แน่ใจ) */ paused?: boolean; children: ReactNode; actions?: ReactNode }) {
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [camError, setCamError] = useState<string | null>(null)
  const [say, setSay] = useState('กำลังเปิดกล้อง…')
  const [busy, setBusy] = useState(false)
  const [photoBad, setPhotoBad] = useState<string[]>([])
  // แผ่นที่เพิ่งอ่านเสร็จ: ไม่อ่านซ้ำจนกว่าจะเปลี่ยนแผ่นหรือครูกดสแกนใหม่
  const done = useRef<string | null>(null)
  useEffect(() => void (done.current = null), [again])
  // หยุดอ่านอยู่ → ลบกรอบเขียวเดิม (พื้นที่กล้องเปลี่ยนขนาดแล้ว กรอบจะเบี้ยว)
  useEffect(() => {
    if (paused && overlay.current) overlay.current.width = 0
  }, [paused])
  // วงอ่านภาพทำงานต่อเนื่อง จึงอ่านค่าล่าสุดผ่าน ref
  const live = useRef({ accept, onRead, paused })
  live.current = { accept, onRead, paused }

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
    let sheet: string | null = null
    let frames: Dark[] = []
    let seenAt = 0
    let goneAt = 0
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
        if (v && v.videoWidth && !live.current.paused) {
          canvas.width = v.videoWidth
          canvas.height = v.videoHeight
          ctx.drawImage(v, 0, 0)
          try {
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const l = await lookAtSheet(img)
            if (!alive) return
            if (live.current.paused) continue
            draw(l)
            // แผ่นสำรองที่ถ่ายเอกสารมี QR เหมือนกันทุกแผ่น → ยกแผ่นเดิมออกแล้วถือว่าแผ่นต่อไปเป็นแผ่นใหม่
            if (l.code) goneAt = 0
            else if (!goneAt) goneAt = Date.now()
            else if (Date.now() - goneAt > 1000 && done.current?.startsWith(SPARE_ID)) done.current = null
            const who = l.code ? live.current.accept(l.code) : null
            const id = who && 'id' in who ? who.id : null
            if (who && 'refuse' in who) setSay(who.refuse)
            else if (who && id === done.current) setSay(`${who.name} อ่านแล้ว วางแผ่นถัดไปได้เลย`)
            else setSay(hint(l))
            if (l.ok && id !== null && id !== done.current) {
              if (id !== sheet || Date.now() - seenAt > 4000) frames = []
              sheet = id
              seenAt = Date.now()
              frames.push(l.dark)
              if (frames.length >= FRAMES) {
                done.current = id
                navigator.vibrate?.(80)
                void live.current.onRead({ id, code: l.code, read: classify(combine(frames), l.code.layout.groups), image: flatten(img, l.map) })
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
        const who = l.code ? accept(l.code) : null
        if (l.ok && who && 'id' in who) {
          done.current = who.id
          await onRead({ id: who.id, code: l.code, read: classify(l.dark, l.code.layout.groups), image: flatten(img, l.map) })
        } else bad.push(`${f.name}: ${who && 'refuse' in who ? who.refuse : hint(l)}`)
      } catch {
        bad.push(`${f.name}: เปิดรูปไม่ได้`)
      }
    }
    setPhotoBad(bad)
    setBusy(false)
  }
  return (
    <>
      <div className="relative flex-1 min-h-0">
        <video ref={video} playsInline muted className="absolute inset-0 w-full h-full object-contain" />
        <canvas ref={overlay} className="absolute inset-0 w-full h-full pointer-events-none" />
        {camError ? (
          <p className="absolute inset-x-6 top-1/3 text-center">{camError}</p>
        ) : (
          <p className="absolute inset-x-4 top-3 mx-auto w-fit rounded-full bg-black/70 px-4 py-1.5 text-center text-sm font-semibold" data-testid="scan-hint" aria-live="polite">
            {paused ? 'พักกล้องไว้ก่อน' : say}
          </p>
        )}
      </div>
      <section className="bg-[#FDFBF3] text-stone-900 px-4 py-3 flex flex-col gap-2">
        {children}
        {photoBad.map((s) => (
          <p key={s} className="text-sm text-red-700">
            {s}
          </p>
        ))}
        <div className={paused ? 'hidden' : 'flex flex-wrap gap-2'}>
          {ready && actions}
          <label className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold cursor-pointer">
            <Icon n="image" /> {busy ? 'กำลังอ่านรูป…' : 'เลือกรูปที่ถ่ายไว้'}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => void fromPhotos(e.target.files).finally(() => (e.target.value = ''))} />
          </label>
        </div>
      </section>
    </>
  )
}
