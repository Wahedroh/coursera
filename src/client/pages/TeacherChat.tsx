import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import ChatView from '../components/ChatView'
import { BUILTIN_BAD_WORDS, CHAT_MUTE_OPTIONS, type ChatMessage, type ChatSettings, type TeacherChatRoom } from '../../shared/chat'
import { Button, Card, ErrorBox } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

const untilFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const input = 'border-2 border-line rounded-xl px-2 py-1 bg-white text-sm'

/** แชทห้อง (ครู): ดู/โพสต์ · ลบข้อความ · ห้ามส่งรายคน · ตั้งเวลา/คำต้องห้าม */
export default function TeacherChat() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [room, setRoom] = useState<TeacherChatRoom | null>(null)
  const [settings, setSettings] = useState<ChatSettings | null>(null)
  const [words, setWords] = useState('')
  const [muting, setMuting] = useState<string | null>(null)
  const onError = useCallback((e: unknown) => setError(handle(e)), [handle])

  useEffect(() => {
    api<ChatSettings>(`/api/teacher/classes/${id}/chat/settings`)
      .then((s) => {
        setSettings(s)
        setWords(s.words.join(', '))
      })
      .catch(onError)
  }, [id, onError])

  async function save(next: ChatSettings, msg: string) {
    const prev = settings
    setSettings(next)
    try {
      await api(`/api/teacher/classes/${id}/chat/settings`, { method: 'PUT', body: next })
      setFlash(msg)
      setError(null)
    } catch (e) {
      setSettings(prev)
      onError(e)
    }
  }

  async function del(m: ChatMessage, reload: () => void) {
    if (!confirm(`ลบข้อความของ ${m.author.name}?`)) return
    try {
      await api(`/api/teacher/chat/messages/${m.id}`, { method: 'DELETE' })
      reload()
    } catch (e) {
      onError(e)
    }
  }
  async function mute(studentId: string, name: string, hours: 1 | 24 | 168 | null) {
    try {
      await api(`/api/teacher/chat/mutes/${studentId}`, { method: 'PUT', body: { hours } })
      setMuting(null)
      setFlash(`ห้าม ${name} ส่งข้อความ${CHAT_MUTE_OPTIONS.find((o) => o.hours === hours)?.label === 'จนกว่าครูจะปลด' ? 'จนกว่าครูจะปลด' : ` ${CHAT_MUTE_OPTIONS.find((o) => o.hours === hours)?.label}`} (ยังอ่านได้)`)
    } catch (e) {
      onError(e)
    }
  }
  async function unmute(studentId: string, name: string) {
    try {
      await api(`/api/teacher/chat/mutes/${studentId}`, { method: 'DELETE' })
      setFlash(`ปลดให้ ${name} ส่งข้อความได้แล้ว`)
      setRoom((r) => (r ? { ...r, mutes: r.mutes.filter((m) => m.studentId !== studentId) } : r))
    } catch (e) {
      onError(e)
    }
  }

  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
        ← {room?.className || 'หน้าห้อง'}
      </Link>
      <h1 className="text-2xl font-extrabold">💬 แชทห้อง {room?.className}</h1>
      <ErrorBox message={error} />
      {flash && (
        <p role="status" className="rounded-xl bg-board-soft px-3 py-2 text-sm font-semibold text-board">
          {flash}
        </p>
      )}
      {settings && (
        <Card className="flex flex-col gap-2 p-3 text-sm" data-testid="chat-settings">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" aria-label="เปิดแชทห้องนี้" checked={settings.enabled} onChange={(e) => void save({ ...settings, enabled: e.target.checked }, e.target.checked ? 'เปิดแชทแล้ว นักเรียนเห็นปุ่ม "แชทห้อง" ที่หน้าแรก' : 'ปิดแชทแล้ว')} />
              เปิดแชทห้องนี้
            </label>
            <span className="flex items-center gap-1">
              คุยได้
              <input type="time" aria-label="แชทเปิดตั้งแต่" className={input} value={settings.from} onChange={(e) => e.target.value && void save({ ...settings, from: e.target.value }, `ตั้งเวลาแชท ${e.target.value}–${settings.to} น.`)} />–
              <input type="time" aria-label="แชทเปิดถึง" className={input} value={settings.to} onChange={(e) => e.target.value && void save({ ...settings, to: e.target.value }, `ตั้งเวลาแชท ${settings.from}–${e.target.value} น.`)} />
            </span>
          </div>
          <details>
            <summary className="cursor-pointer text-stone-600">คำต้องห้าม ({BUILTIN_BAD_WORDS.length} คำพื้นฐาน + ของครู {settings.words.length} คำ)</summary>
            <p className="mt-1 text-xs text-stone-500">ข้อความที่มีคำเหล่านี้ส่งไม่ได้ และครูได้รับแจ้ง · คำพื้นฐาน: {BUILTIN_BAD_WORDS.join(', ')}</p>
            <div className="mt-1 flex gap-2">
              <input aria-label="คำต้องห้ามของครู" className={`${input} flex-1`} placeholder="คั่นด้วยจุลภาค เช่น ไอ้อ้วน, ไอ้ดำ" value={words} onChange={(e) => setWords(e.target.value)} />
              <Button onClick={() => void save({ ...settings, words: words.split(',').map((w) => w.trim()).filter(Boolean) }, 'บันทึกคำต้องห้ามแล้ว')}>บันทึก</Button>
            </div>
          </details>
          {room && room.mutes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2" data-testid="chat-mutes">
              <span className="text-stone-600">ห้ามส่งอยู่:</span>
              {room.mutes.map((m) => (
                <span key={m.studentId} className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-800">
                  {m.name} · {m.until === null ? 'จนกว่าครูปลด' : `ถึง ${untilFmt.format(m.until)}`}
                  <button type="button" className="font-bold underline" onClick={() => void unmute(m.studentId, m.name)}>
                    ปลด
                  </button>
                </span>
              ))}
            </div>
          )}
          <p className="text-xs text-stone-500">ส่งได้แค่ตัวอักษร · ส่งได้ทุก 3 วินาที · ข้อความลบเองหลัง 30 วัน · ครูส่งได้ทุกเวลา และนักเรียนทั้งห้องได้แจ้งเตือน</p>
        </Card>
      )}
      <ChatView<TeacherChatRoom>
        url={`/api/teacher/classes/${id}/chat`}
        sendUrl={`/api/teacher/classes/${id}/chat`}
        onError={onError}
        onRoom={setRoom}
        canSend={() => true}
        listMax="55dvh"
        closedNote={(r) => (!r.enabled ? 'แชทยังปิดอยู่ — นักเรียนยังไม่เห็น' : !r.open ? `นอกเวลาแชท (${r.from}–${r.to} น.) — นักเรียนอ่านได้แต่ส่งไม่ได้` : null)}
        actions={(m, reload) => (
          <>
            {!!m.reports && <span className="rounded bg-red-100 px-1 font-bold text-red-700">🚩 รายงาน {m.reports}</span>}
            <button type="button" className="underline" aria-label={`ลบข้อความของ ${m.author.name}`} onClick={() => void del(m, reload)}>
              ลบ
            </button>
            {m.author.kind === 'student' && m.author.id && (
              muting === m.id ? (
                <span className="flex flex-wrap gap-1">
                  {CHAT_MUTE_OPTIONS.map((o) => (
                    <button key={String(o.hours)} type="button" className="rounded border border-red-300 px-1 text-red-700" onClick={() => void mute(m.author.id!, m.author.name, o.hours)}>
                      {o.label}
                    </button>
                  ))}
                </span>
              ) : (
                <button type="button" className="underline" aria-label={`ห้าม ${m.author.name} ส่งข้อความ`} onClick={() => setMuting(m.id)}>
                  ห้ามส่ง
                </button>
              )
            )}
          </>
        )}
      />
    </TeacherLayout>
  )
}
