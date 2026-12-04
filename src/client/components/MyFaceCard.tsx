import { useEffect, useRef, useState } from 'react'
import { api, ApiClientError } from '../api'
import { cropSquare } from '../lib/image'
import { fileUrl, uploadImage } from '../lib/upload'
import { FACE_SIDE, type MyFace } from '../../shared/faces'
import { Card, Chip, ErrorBox } from '../ui'

/** การ์ดรูปหน้าของนักเรียน — ส่งให้ครูอนุมัติ ครูเห็นคนเดียว (เพื่อนไม่เห็น) */
export default function MyFaceCard() {
  const [face, setFace] = useState<MyFace | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cam = useRef<HTMLInputElement>(null)
  const pick = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api<MyFace>('/api/student/face').then(setFace).catch(() => {})
  }, [])

  async function send(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const key = await uploadImage(await cropSquare(file, FACE_SIDE), 'face')
      await api('/api/student/face', { method: 'PUT', body: { key } })
      setFace(await api<MyFace>('/api/student/face'))
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'ส่งรูปไม่สำเร็จ ลองใหม่อีกครั้ง')
    } finally {
      setBusy(false)
      if (cam.current) cam.current.value = ''
      if (pick.current) pick.current.value = ''
    }
  }

  async function remove() {
    if (!confirm('ลบรูปหน้าของฉัน? (ทั้งรูปที่ใช้อยู่และรูปที่รออนุมัติ)')) return
    setBusy(true)
    setError(null)
    try {
      await api('/api/student/face', { method: 'DELETE' })
      setFace({ approvedKey: null, pendingKey: null, rejectedAt: null })
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'ลบไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const shown = face?.pendingKey ?? face?.approvedKey ?? null
  const status = !face
    ? null
    : face.pendingKey
      ? <Chip tone="amber">รอครูอนุมัติ</Chip>
      : face.approvedKey
        ? <Chip tone="green">ใช้อยู่ ✓</Chip>
        : face.rejectedAt
          ? <Chip tone="red">ครูไม่อนุมัติ · ส่งใหม่ได้</Chip>
          : <Chip>ยังไม่มีรูป</Chip>

  return (
    <Card className="p-3 flex flex-col gap-2" data-testid="my-face">
      <p className="font-bold text-sm">📷 รูปหน้าของฉัน <span className="font-normal text-stone-500">(ครูเห็นคนเดียว)</span></p>
      <div className="flex items-center gap-3">
        {shown ? (
          <img
            src={fileUrl(shown)}
            alt={face?.pendingKey ? 'รูปหน้าของฉัน (รออนุมัติ)' : 'รูปหน้าของฉัน'}
            className={`h-20 w-20 rounded-full object-cover bg-stone-100 ${face?.pendingKey ? 'opacity-70 ring-2 ring-amber-400' : 'ring-2 ring-board'}`}
          />
        ) : (
          <span aria-hidden className="h-20 w-20 rounded-full bg-stone-100 flex items-center justify-center text-3xl">🙂</span>
        )}
        <div className="flex flex-col gap-1.5 min-w-0">
          <div>{status}</div>
          <p className="text-xs text-stone-500">ช่วยครูจำหน้า · ถ่ายหน้าตรง เห็นหน้าชัด คนเดียว · ครูอนุมัติก่อนจึงใช้ได้</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => cam.current?.click()} className="rounded-xl bg-board text-white px-3 py-1.5 text-sm font-bold disabled:opacity-50">
          {busy ? 'กำลังส่ง…' : 'ถ่ายรูป'}
        </button>
        <button type="button" disabled={busy} onClick={() => pick.current?.click()} className="rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
          เลือกรูป
        </button>
        {(face?.approvedKey || face?.pendingKey) && (
          <button type="button" disabled={busy} onClick={remove} className="rounded-xl px-3 py-1.5 text-sm text-red-700 disabled:opacity-50">
            ลบรูป
          </button>
        )}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="user" aria-label="ถ่ายรูปหน้า" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      <input ref={pick} type="file" accept="image/*" aria-label="เลือกรูปหน้า" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      <ErrorBox message={error} />
    </Card>
  )
}
