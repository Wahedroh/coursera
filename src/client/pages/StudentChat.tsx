import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, ApiClientError } from '../api'
import ChatView from '../components/ChatView'
import type { ChatMessage, ChatRoom } from '../../shared/chat'
import { ErrorBox } from '../ui'

const untilFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** แชทห้อง (นักเรียน): คุยกับเพื่อนร่วมห้อง + ครู */
export default function StudentChat() {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [enabled, setEnabled] = useState(true)
  const onError = useCallback((e: unknown) => (e instanceof ApiClientError && e.status === 401 ? navigate('/', { replace: true }) : setError(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ')), [navigate])

  async function act(m: ChatMessage, what: 'delete' | 'report', reload: () => void) {
    if (what === 'delete' && !confirm('ลบข้อความนี้?')) return
    if (what === 'report' && !confirm(`รายงานข้อความของ ${m.author.name} ให้ครูดู?`)) return
    try {
      await api(what === 'delete' ? `/api/student/chat/${m.id}` : `/api/student/chat/${m.id}/report`, what === 'delete' ? { method: 'DELETE' } : { body: {} })
      reload()
    } catch (e) {
      onError(e)
    }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col gap-2 p-3 pb-24">
      <Link to="/me" className="text-sm text-stone-500">
        ← หน้าแรก
      </Link>
      <div>
        <h1 className="text-xl font-extrabold">💬 แชทห้อง {name}</h1>
        <p className="text-xs text-stone-500">คุยกับเพื่อนร่วมห้องและครู · ครูเห็นทุกข้อความ · พูดจาสุภาพนะ · ข้อความลบเองหลัง 30 วัน</p>
      </div>
      <ErrorBox message={error} />
      {enabled ? (
        <ChatView<ChatRoom>
          url="/api/student/chat"
          sendUrl="/api/student/chat"
          onError={onError}
          onRoom={(r) => {
            setName(r.className)
            setEnabled(r.enabled)
          }}
          canSend={(r) => (r.mutedUntil !== null ? 'ครูปิดการส่งข้อความของคุณไว้' : !r.open ? `แชทเปิดเวลา ${r.from}–${r.to} น.` : true)}
          closedNote={(r) =>
            r.mutedUntil !== null
              ? `ครูปิดการส่งข้อความของคุณ${r.mutedUntil === -1 ? 'ไว้' : ` ถึง ${untilFmt.format(r.mutedUntil)}`} (ยังอ่านได้)`
              : !r.open
                ? `นอกเวลาแชท — คุยได้ ${r.from}–${r.to} น.`
                : null
          }
          actions={(m, reload) =>
            m.mine ? (
              <button type="button" className="underline" onClick={() => void act(m, 'delete', reload)}>
                ลบ
              </button>
            ) : m.reportedByMe ? (
              <span>รายงานแล้ว</span>
            ) : (
              <button type="button" className="underline" aria-label={`รายงานข้อความของ ${m.author.name}`} onClick={() => void act(m, 'report', reload)}>
                รายงาน
              </button>
            )
          }
        />
      ) : (
        <p className="rounded-2xl border border-line bg-white p-6 text-center text-sm text-stone-500">ครูยังไม่เปิดแชทของห้องนี้</p>
      )}
    </main>
  )
}
