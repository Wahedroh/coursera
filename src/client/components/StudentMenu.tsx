import { Link } from 'react-router'
import Icon, { type IconName } from './Icon'

type Item = { to: string; icon: IconName | '💬' | '🥚'; label: string; name?: string; badge?: number; testid?: string }

/** เมนูหน้าแรกนักเรียน: ตาราง 4 ช่อง · ห้องที่ครูไม่เปิดแชท ช่องแชทเป็น "ไข่และแต้ม" แทน */
export default function StudentMenu({ chat }: { chat: { enabled: boolean; unread: number } | null }) {
  const items: Item[] = [
    { to: '/me/scores', icon: 'chart', label: 'คะแนนสอบ' },
    { to: '/me/videos', icon: 'clip', label: 'คลิปย้อนหลัง' },
    { to: '/me/materials', icon: 'doc', label: 'เอกสารเรียน' },
    { to: '/me/calendar', icon: 'calendar', label: 'ปฏิทิน' },
    chat?.enabled ? { to: '/me/chat', icon: '💬', label: 'แชทห้อง', badge: chat.unread, testid: 'home-chat' } : { to: '/me/progress', icon: '🥚', label: 'ไข่และแต้ม' },
    { to: '/me/fees', icon: 'receipt', label: 'ค่าเอกสาร' },
    { to: '/me/stats', icon: 'trend', label: 'สถิติของฉัน' },
    { to: '/me/leave', icon: 'notebook', label: 'ขอลา', name: 'ขอลาป่วย / ลากิจ' },
  ]
  return (
    <nav aria-label="เมนูนักเรียน" className="grid grid-cols-4 gap-2">
      {items.map((x) => (
        <Link
          key={x.to}
          to={x.to}
          aria-label={x.name}
          data-testid={x.testid}
          className="flex min-h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border-[1.5px] border-line bg-white px-0.5 py-2 text-center text-xs font-semibold leading-tight active:translate-y-px"
        >
          <span className="relative flex h-7 items-center text-2xl leading-none">
            <Icon n={x.icon} />
            {!!x.badge && <span className="absolute -right-3 -top-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-extrabold leading-5 text-white">{x.badge > 99 ? '99+' : x.badge}</span>}
          </span>
          {x.label}
        </Link>
      ))}
    </nav>
  )
}
