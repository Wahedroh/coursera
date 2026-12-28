import { useState } from 'react'
import { api } from '../api'
import { todayBangkok } from '../../shared/attendance'
import { groupTopics, topicName, type ClassProgress } from '../../shared/lessons'
import { lessonDateLabel } from '../lib/materials'

/** เนื้อหาตามแผนของห้องหนึ่ง: ติ๊กหลังสอนเสร็จ · ติ๊กผิดกดอีกครั้งเพื่อเอาออก */
export default function TopicChecklist({ progress: p, onChanged, onError }: { progress: ClassProgress; onChanged: () => void; onError: (e: unknown) => void }) {
  const [date, setDate] = useState(todayBangkok())
  const [busy, setBusy] = useState<string | null>(null)
  // ค่าเริ่มต้นเปิดเฉพาะเรื่องที่กำลังสอน · ครูกดเปิด/ปิดเองได้
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  async function tick(id: string, done: boolean) {
    setBusy(id)
    try {
      await api(`/api/teacher/classes/${p.classId}/topics/${id}/done`, { method: 'PUT', body: { done, date } })
      onChanged()
    } catch (e) {
      onError(e)
    } finally {
      setBusy(null)
    }
  }
  const row = (t: ClassProgress['topics'][number], no: string) => {
    const next = t.id === p.current?.id
    return (
      <li key={t.id} className="border-t border-line first:border-0">
        <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-2 ${next ? 'bg-board-soft' : ''} ${busy ? 'opacity-70' : ''}`}>
          <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--color-ok)]" aria-label={`สอนแล้ว: ${topicName(t)}`} checked={busy === t.id ? !t.doneOn : !!t.doneOn} disabled={!!busy} onChange={(e) => void tick(t.id, e.target.checked)} />
          <span className="min-w-0 flex-1 break-words">
            <span className={t.doneOn ? 'text-stone-500' : 'font-semibold'}>
              {no} {t.title}
            </span>
            {t.doneOn && <span className="block text-xs text-stone-500">สอนแล้ว {lessonDateLabel(t.doneOn)}</span>}
          </span>
          {next && <span className="shrink-0 text-xs font-bold text-board">ต่อไป</span>}
        </label>
      </li>
    )
  }
  if (!p.topics.length) return <p className="text-sm text-stone-500">แผนนี้ยังไม่มีหัวข้อ</p>
  return (
    <div className="flex flex-col gap-1" data-testid="topic-checklist">
      <label className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
        สอนวันที่
        <input type="date" aria-label="วันที่สอน" className="rounded-lg border-2 border-line bg-white px-2 py-1 text-sm" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>
      <ul className="flex flex-col">
        {groupTopics(p.topics).map((g, gi) => {
          if (g.chapter === null) return row(g.topics[0], `${gi + 1}.`)
          const done = g.topics.filter((t) => t.doneOn).length
          const all = done === g.topics.length
          const id = g.topics[0].id
          const open = toggled[id] ?? g.topics.some((t) => t.id === p.current?.id)
          return (
            <li key={id} className="border-t border-line first:border-0 py-1">
              <button type="button" aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 rounded-xl px-2 py-2 text-left" onClick={() => setToggled((x) => ({ ...x, [id]: !open }))}>
                <span className={`min-w-0 flex-1 break-words font-extrabold ${all ? 'text-stone-500' : ''}`}>
                  {gi + 1}. {g.chapter}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${all ? 'bg-ok-soft text-ok' : 'bg-stone-100 text-stone-600'}`}>{all ? '✓ สอนจบแล้ว' : `${done}/${g.topics.length}`}</span>
                <span aria-hidden className="shrink-0 text-stone-500">
                  {open ? '▴' : '▾'}
                </span>
              </button>
              {open && (
                <ul className="ml-3 flex flex-col border-l-2 border-line pl-1">
                  {g.topics.map((t, i) => row(t, `${gi + 1}.${i + 1}`))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
