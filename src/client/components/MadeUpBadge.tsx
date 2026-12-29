import { makeupLeft, type Stop } from '../../shared/workload'

const dm = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const when = (ms: { date: string; mode: string }[]) =>
  [...new Set(ms.map((m) => `${dm.format(Date.parse(m.date))}${m.mode === 'online' ? ' ออนไลน์' : ''}`))].join(', ')

/** สถานะชดเชยของคาบที่ปิด: ชดครบ N คาบ · ขาดอีก N คาบ (หลายห้องแยกทีละห้อง) · ไม่ต้องชด */
export default function MadeUpBadge({ stop, compact = false }: { stop: Stop; compact?: boolean }) {
  const c = stop.closed
  if (!c) return null
  const size = compact ? 'text-[11px]' : ''
  const rooms = makeupLeft(stop)
  const left = rooms.reduce((n, k) => n + k.left, 0)
  // แบบย่อ (รายการรายสัปดาห์): บอกเฉพาะที่เริ่มชดแล้ว ไม่ให้รก
  if (compact && !c.madeUp.length) return null
  if (left && !c.makeupNeeded) return <span className={`text-stone-500 ${size}`}>ไม่ต้องชดเชย</span>
  // ชดครบทุกห้อง หรือยังไม่ได้ชดเลย: รวมเป็นบรรทัดเดียว
  const lines = !left || !c.madeUp.length ? [{ id: 'all', name: '', periods: stop.periods, left }] : rooms
  return (
    <span className={`flex-col ${compact ? 'inline-flex' : 'flex w-full'} ${size}`} data-testid="made-up">
      {lines.map((k) => {
        const made = k.id === 'all' ? c.madeUp : c.madeUp.filter((m) => m.classId === k.id)
        const name = lines.length > 1 ? `${k.name} ` : ''
        return (
          <span key={k.id}>
            {k.left ? (
              <b className="text-amber-800">
                {name}ขาดอีก {k.left} คาบ
              </b>
            ) : (
              <b className="text-green-700">
                ✓ {name}ชดครบ {k.periods} คาบ
              </b>
            )}
            {made.length > 0 && (
              <span className="text-stone-600">
                {' '}
                {k.left ? `ชดแล้ว ${k.periods - k.left} จาก ${k.periods} คาบ ` : ''}({when(made)})
              </span>
            )}
          </span>
        )
      })}
    </span>
  )
}
