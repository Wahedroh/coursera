import type { Stop } from '../../shared/workload'

const dm = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const when = (ms: { date: string; mode: string }[]) =>
  [...new Set(ms.map((m) => `${dm.format(Date.parse(m.date))}${m.mode === 'online' ? ' ออนไลน์' : ''}`))].join(', ')

/** สถานะชดเชยของคาบที่ปิด: ชดแล้ว (วันไหน) · ชดบางห้อง · ยังต้องชด · ไม่ต้องชด */
export default function MadeUpBadge({ stop, compact = false }: { stop: Stop; compact?: boolean }) {
  const c = stop.closed
  if (!c) return null
  const done = stop.classes.filter((k) => c.madeUp.some((m) => m.classId === k.id))
  const left = stop.classes.filter((k) => !done.includes(k))
  const size = compact ? 'text-[11px]' : ''
  // แบบย่อ (รายการรายสัปดาห์): บอกเฉพาะที่ชดแล้ว ไม่ให้รก
  if (compact && !done.length) return null
  if (done.length && !left.length)
    return (
      <b className={`text-green-700 ${size}`} data-testid="made-up">
        ✓ ชดแล้ว {when(c.madeUp)}
      </b>
    )
  if (!c.makeupNeeded) return <span className={`text-stone-500 ${size}`}>ไม่ต้องชดเชย</span>
  if (!done.length) return <b className={`text-amber-700 ${size}`}>ต้องสอนชดเชย</b>
  return (
    <span className={`flex flex-wrap gap-x-2 ${size}`} data-testid="made-up">
      {done.map((k) => (
        <b key={k.id} className="text-green-700">
          ✓ {k.name} ชดแล้ว {when(c.madeUp.filter((m) => m.classId === k.id))}
        </b>
      ))}
      <b className="text-amber-700">ยังต้องชด {left.map((k) => k.name).join(', ')}</b>
    </span>
  )
}
