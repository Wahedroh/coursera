import { useState } from 'react'
import { Link } from 'react-router'
import type { TodoRow } from '../../shared/studentTodo'
import { Card } from '../ui'
import Icon, { type IconName } from './Icon'
import LongText from './LongText'

const ICON: Record<TodoRow['kind'], IconName> = { exam: 'exam', assignment: 'clipboard', returned: 'edit', remedial: 'edit', clip: 'clip', announcement: 'megaphone', practice: 'target', fee: 'receipt' }

function Text({ row, clamp = true }: { row: TodoRow; clamp?: boolean }) {
  return (
    <span className="min-w-0 flex-1">
      <b className={`leading-snug break-words ${clamp ? 'line-clamp-2' : 'block'}`}>
        {row.title}
        {row.kind === 'announcement' && row.pinned && <> <Icon n="pin" /></>}
      </b>
      <span className={`block text-xs ${row.hot ? 'font-semibold text-red-700' : 'text-stone-500'}`}>{row.detail}</span>
    </span>
  )
}

/** แถวเดียวแตะได้ทั้งแถว (งานที่ต้องส่งเป็นปุ่มทึบ อย่างอื่นเป็นตัวหนังสือ) */
export function TodoLink({ row }: { row: Exclude<TodoRow, { kind: 'announcement' }> }) {
  const main = row.kind === 'assignment' || row.kind === 'returned'
  return (
    <Link to={row.to} className="flex min-h-14 items-center gap-3 py-2.5">
      <span className="w-7 shrink-0 text-center text-xl">
        <Icon n={ICON[row.kind]} />
      </span>
      <Text row={row} />
      <span className={`shrink-0 whitespace-nowrap text-sm font-bold ${main ? 'rounded-xl bg-board px-3 py-2 text-white' : 'px-1.5 text-board'}`}>{row.action}</span>
    </Link>
  )
}

function Announcement({ row, onAck }: { row: Extract<TodoRow, { kind: 'announcement' }>; onAck: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left">
        <span className="w-7 shrink-0 text-center text-xl">
          <Icon n="megaphone" />
        </span>
        <Text row={row} clamp={!open} />
        <span className="shrink-0 px-1.5 text-sm font-bold text-board">{open ? 'ปิด' : 'อ่าน'}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-1 pb-3 pl-10">
          {row.body && <LongText text={row.body} className="text-sm" />}
          <button type="button" onClick={onAck} className="self-end rounded-xl bg-board px-4 py-2 text-sm font-bold text-white">
            รับทราบ
          </button>
        </div>
      )}
    </>
  )
}

/** การ์ด "วันนี้ต้องทำ": รวมงาน สอบ ประกาศ ลองทำ และค่าเอกสารไว้ที่เดียว · rows = null ระหว่างโหลด */
export default function StudentTodo({ rows, onAck }: { rows: TodoRow[] | null; onAck: (id: string) => void }) {
  return (
    <Card className="px-3.5" data-testid="todo">
      {!rows?.length ? (
        <p className="py-4 text-center text-sm text-stone-500">{rows ? '🎉 ไม่มีอะไรค้างแล้ว' : 'กำลังโหลด…'}</p>
      ) : (
        <ul>
          {rows.map((r) => (
            <li key={r.key} className="border-b border-line last:border-0" data-testid={`todo-${r.kind}`}>
              {r.kind === 'announcement' ? <Announcement row={r} onAck={() => onAck(r.key.slice('announcement-'.length))} /> : <TodoLink row={r} />}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
