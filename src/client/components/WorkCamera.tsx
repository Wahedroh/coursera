import { useEffect, useRef, useState } from 'react'
import { openCamera, snapshot, stopCamera, WORK_SIZE } from '../lib/camera'
import { resizeImage } from '../lib/image'
import { Button } from '../ui'

/**
 * ถ่ายรูปวิธีทำในหน้าสอบ (กล้องหลัง) — ไม่เปิดแอปกล้องของเครื่อง เพราะจะนับเป็นออกจากหน้าสอบ
 * ถ่าย → ดูว่าชัด → ส่ง · ส่งไม่สำเร็จ รูปยังอยู่ กดส่งอีกครั้งได้
 */
export default function WorkCamera({ title, onSend, onClose }: { title: string; onSend: (photo: Blob) => Promise<void>; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  /** กล้องส่งภาพแรกมาแล้ว (เปิดกล้องสำเร็จแต่ยังไม่มีภาพ = ถ่ายไม่ติด) */
  const [ready, setReady] = useState(false)
  const [camError, setCamError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    let s: MediaStream | null = null
    openCamera('environment', WORK_SIZE)
      .then((x) => {
        if (!live) return stopCamera(x)
        s = x
        setCamError(null)
        setStream(x)
        x.getVideoTracks()[0]?.addEventListener('ended', () => live && (setStream(null), setCamError('กล้องปิดไป — กดเปิดกล้องอีกครั้ง')))
      })
      .catch((e) => live && setCamError((e as Error).message))
    return () => {
      live = false
      stopCamera(s)
    }
  }, [retry])
  // ปิดดูรูปแล้ววิดีโอถูกสร้างใหม่ ต้องต่อกล้องอีกครั้ง
  useEffect(() => {
    setReady(false)
    if (video.current) video.current.srcObject = stream
  }, [stream, shot])
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot])

  const take = (blob: Blob | null) => {
    if (!blob) return setError('ถ่ายไม่ติด ลองอีกครั้ง')
    setError(null)
    setShot({ blob, url: URL.createObjectURL(blob) })
  }
  async function send() {
    if (!shot) return
    setBusy(true)
    setError(null)
    try {
      await onSend(shot.blob)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div role="dialog" aria-label={title} className="fixed inset-0 z-50 flex flex-col items-center gap-3 bg-stone-900 p-4 text-white">
      <p className="text-center font-extrabold">{shot ? 'อ่านออกชัดทุกบรรทัดไหม' : title}</p>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        {shot ? (
          <img src={shot.url} alt="รูปที่ถ่าย" className="max-h-full max-w-full rounded-xl object-contain" />
        ) : camError ? (
          <div className="flex max-w-sm flex-col items-center gap-3 text-center">
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
              {camError}
            </p>
            <Button onClick={() => (setCamError(null), setRetry((n) => n + 1))}>เปิดกล้องอีกครั้ง</Button>
            <label className="cursor-pointer text-sm underline">
              หรือเลือกรูปจากเครื่อง
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="เลือกรูปวิธีทำจากเครื่อง"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void resizeImage(f).then(take, () => setError('เปิดรูปนี้ไม่ได้ ลองรูปอื่น'))
                }}
              />
            </label>
            <p className="text-xs opacity-75">บางเครื่องนับการเปิดคลังรูปเป็นออกจากหน้าสอบ 1 ครั้ง</p>
          </div>
        ) : (
          <video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)} aria-label="กล้องถ่ายวิธีทำ" className="max-h-full max-w-full rounded-xl bg-black object-contain" />
        )}
      </div>
      {error && (
        <p role="alert" className="max-w-sm rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
          {error}
        </p>
      )}
      <div className="flex w-full max-w-sm gap-2">
        {shot ? (
          <>
            <Button variant="ghost" className="flex-1" disabled={busy} onClick={() => (setError(null), setShot(null))}>
              ถ่ายใหม่
            </Button>
            <Button className="flex-1" disabled={busy} onClick={() => void send()}>
              {busy ? 'กำลังส่งรูป…' : error ? 'ส่งอีกครั้ง' : 'ใช้รูปนี้'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" className="flex-1" onClick={onClose}>
              ปิดกล้อง
            </Button>
            {!camError && (
              <Button className="flex-1" disabled={!stream || !ready} onClick={() => video.current && void snapshot(video.current, WORK_SIZE.width, 0.8).then(take)}>
                {stream && ready ? '📷 ถ่ายรูป' : 'กำลังเปิดกล้อง…'}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
