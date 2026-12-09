import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api } from '../api'
import { CHAT_MAX_LEN, CHAT_POLL_MS, type ChatMessage, type ChatRoom } from '../../shared/chat'

const timeFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short' })
const dayKey = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10)

/** ห้องแชท: โหลดซ้ำทุก 4 วินาที (เฉพาะตอนเปิดหน้าจออยู่) · ข้อความเราอยู่ขวา · ครูมีป้าย */
export default function ChatView<R extends ChatRoom>({
  url,
  sendUrl,
  canSend,
  closedNote,
  onRoom,
  onError,
  actions,
  listMax = 'calc(100dvh - 230px)',
}: {
  url: string
  sendUrl: string
  /** ส่งได้ไหม + เหตุผลที่ส่งไม่ได้ */
  canSend: (r: R) => true | string
  closedNote?: (r: R) => string | null
  onRoom?: (r: R) => void
  onError: (e: unknown) => void
  /** ปุ่มใต้ข้อความ (ลบ/รายงาน/ห้ามส่ง) */
  actions: (m: ChatMessage, reload: () => void) => React.ReactNode
  /** ความสูงสูงสุดของรายการข้อความ (หน้าที่มีส่วนอื่นด้านบนให้เล็กลง) */
  listMax?: string
}) {
  const [room, setRoom] = useState<R | null>(null)
  const [msgs, setMsgs] = useState<ChatMessage[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const ver = useRef<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  // callback จากหน้าแม่อาจเปลี่ยนทุกครั้งที่ render — เก็บใน ref จะได้ไม่โหลดซ้ำวนไป
  const cb = useRef({ onRoom, onError })
  cb.current = { onRoom, onError }

  const load = useCallback(
    (force = false) => {
      const v = !force && ver.current ? `${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(ver.current)}` : ''
      api<R>(`${url}${v}`)
        .then((r) => {
          ver.current = r.version
          setRoom(r)
          cb.current.onRoom?.(r)
          if (r.messages) setMsgs(r.messages)
        })
        .catch((e) => cb.current.onError(e))
    },
    [url],
  )
  useEffect(() => {
    load(true)
    const t = setInterval(() => document.visibilityState === 'visible' && load(), CHAT_POLL_MS)
    const vis = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', vis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [load])

  // เลื่อนลงล่างสุดเมื่อมีข้อความใหม่ (ถ้าอ่านอยู่ล่างสุด)
  useLayoutEffect(() => {
    const el = list.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setBusy(true)
    setSendError(null)
    try {
      await api(sendUrl, { body: { body } })
      setText('')
      stick.current = true
      load(true)
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'ส่งไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  if (!room) return <p className="p-4 text-center text-sm text-stone-500">กำลังโหลด…</p>
  const ok = canSend(room)
  const note = closedNote?.(room)
  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-white">
      <div
        ref={list}
        data-testid="chat-list"
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
        className="flex min-h-64 flex-1 flex-col gap-1.5 overflow-y-auto p-3"
        style={{ maxHeight: listMax }}
      >
        {msgs.length === 0 && <p className="m-auto text-sm text-stone-500">ยังไม่มีข้อความ — ทักทายเพื่อน ๆ ได้เลย 👋</p>}
        {msgs.map((m, i) => {
          const prev = msgs[i - 1]
          const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt)
          const sameAuthor = prev && !newDay && prev.author.kind === m.author.kind && prev.author.id === m.author.id && m.createdAt - prev.createdAt < 5 * 60_000
          const teacher = m.author.kind === 'teacher'
          return (
            <div key={m.id} className="flex flex-col">
              {newDay && <p className="my-2 self-center rounded-full bg-stone-100 px-3 py-0.5 text-xs text-stone-500">{dayFmt.format(m.createdAt)}</p>}
              <div className={`flex max-w-[85%] flex-col ${m.mine ? 'items-end self-end' : 'items-start self-start'}`} data-testid="chat-msg">
                {!m.mine && !sameAuthor && (
                  <span className="mb-0.5 px-1 text-xs font-bold text-stone-600">
                    {teacher ? <span className="rounded bg-board px-1.5 text-[11px] text-white">ครู</span> : m.author.name}
                  </span>
                )}
                <div
                  className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm ${
                    m.deleted ? 'border border-dashed border-stone-300 italic text-stone-400' : m.mine ? 'bg-board text-white' : teacher ? 'bg-amber-50 border border-amber-200' : 'bg-stone-100'
                  }`}
                >
                  {m.deleted ? (m.deleted === 'teacher' ? 'ข้อความถูกครูลบ' : 'ข้อความถูกลบ') : m.body}
                </div>
                <span className="flex items-center gap-2 px-1 text-[11px] text-stone-400">
                  {timeFmt.format(m.createdAt)}
                  {!m.deleted && actions(m, () => load(true))}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      {note && <p className="border-t border-line bg-amber-50 px-3 py-1.5 text-xs text-amber-800" data-testid="chat-note">{note}</p>}
      <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-2">
        <textarea
          aria-label="พิมพ์ข้อความ"
          rows={1}
          maxLength={CHAT_MAX_LEN}
          disabled={ok !== true || busy}
          placeholder={ok === true ? 'พิมพ์ข้อความ… (@ชื่อ เพื่อเรียกเพื่อน)' : ok}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border-2 border-line bg-white px-3 py-2 text-sm disabled:bg-stone-100"
        />
        <button type="submit" disabled={ok !== true || busy || !text.trim()} className="rounded-xl bg-board px-4 py-2 font-bold text-white disabled:opacity-40">
          ส่ง
        </button>
      </form>
      {sendError && (
        <p role="alert" className="px-3 pb-2 text-xs text-red-600">
          {sendError}
        </p>
      )}
    </div>
  )
}
