import Icon, { type IconName } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { OverviewKind } from '../../shared/overview'

/** เมนูของห้องเรียน — ใช้ทั้งหน้าห้องและหน้าแรกของครู */
export type MenuEntry = {
  label: string
  kind: OverviewKind
  path: (id: string) => string
  /** งานที่ใช้ทุกคาบ: ปุ่มไอคอนแถวบนสุด */
  quick?: IconName
  /** ชื่อสั้นบนปุ่มไอคอน (หัวข้อหน้าและเสียงอ่านจอใช้ชื่อเต็ม) */
  short?: string
  /** หน้าที่ดูรวมทุกห้องได้อยู่แล้ว */
  all?: { label: string; to: string; icon?: IconName }
  /** ข้อความเมื่อห้องยังไม่มีรายการ */
  empty?: string
}
export const CLASS_MENU: MenuEntry[] = [
  { label: 'ตารางทวงงาน', kind: 'gradebook', empty: 'ยังไม่มีงานเทอมนี้', path: (id) => `/teacher/classes/${id}/gradebook`, quick: 'clipboard', short: 'งาน' },
  { label: 'คะแนนสอบ', kind: 'scores', empty: 'ยังไม่มีรายการสอบเทอมนี้', path: (id) => `/teacher/classes/${id}/scores`, quick: 'exam', short: 'สอบ' },
  { label: 'เช็กชื่อ', kind: 'attendance', empty: 'ยังไม่ได้เช็กชื่อเทอมนี้', path: (id) => `/teacher/classes/${id}/attendance`, quick: 'check' },
  { label: 'ผังห้อง & แต้ม', kind: 'seating', path: (id) => `/teacher/classes/${id}/seating`, quick: 'group', short: 'ห้อง' },
  { label: '+ สร้างงาน', kind: 'new-assignment', all: { label: '+ สร้างงาน (เลือกได้หลายห้อง)', to: '/teacher/assignments/new' }, empty: 'ยังไม่มีงานเทอมนี้', path: (id) => `/teacher/assignments/new?classId=${id}` },
  { label: 'ก่อนเข้าห้อง & สอนถึงไหน', kind: 'lessons', all: { icon: 'books', label: 'แผนการสอน (แก้หัวข้อ/ผูกห้อง)', to: '/teacher/lessons' }, path: (id) => `/teacher/classes/${id}/brief` },
  { label: 'จัดกลุ่มคละความสามารถ', kind: 'groups', path: (id) => `/teacher/classes/${id}/groups` },
  { label: 'โพลสด 1 ข้อ', kind: 'poll', path: (id) => `/teacher/classes/${id}/poll` },
  { label: 'รูปหน้า & ฝึกจำ', kind: 'faces', path: (id) => `/teacher/classes/${id}/faces` },
  { label: 'เกรด', kind: 'grades', path: (id) => `/teacher/classes/${id}/grades` },
  { label: '0 · ร · มส', kind: 'at-risk', path: (id) => `/teacher/classes/${id}/at-risk` },
  { label: 'กราฟ', kind: 'insights', all: { icon: 'chart', label: 'เทียบทุกห้อง', to: '/teacher/insights' }, path: (id) => `/teacher/insights?class=${id}` },
  { label: 'ปฏิทิน', kind: 'calendar', all: { icon: 'calendar', label: 'ปฏิทินรวมทุกห้อง', to: '/teacher/calendar' }, empty: 'ไม่มีวันสำคัญที่กำลังจะถึง', path: (id) => `/teacher/calendar?class=${id}` },
  { label: 'เกมการ์ด', kind: 'card-game', all: { icon: 'cards', label: 'ชุดคำถาม & เริ่มเกม', to: '/teacher/card-game' }, empty: 'ยังไม่เคยเล่น', path: (id) => `/teacher/card-game?class=${id}` },
  { label: 'กระดาษคำตอบ', kind: 'answer-sheets', path: (id) => `/teacher/classes/${id}/answer-sheets` },
  { label: 'วิเคราะห์รายคน', kind: 'analysis', path: (id) => `/teacher/classes/${id}/analysis` },
  { label: 'ใบสรุปผล', kind: 'report-cards', path: (id) => `/teacher/classes/${id}/report-cards` },
  { label: 'คลิปย้อนหลัง', kind: 'videos', empty: 'ยังไม่มีคลิป', path: (id) => `/teacher/classes/${id}/videos` },
  { label: 'แชทห้อง', kind: 'chat', path: (id) => `/teacher/classes/${id}/chat` },
  { label: 'ประกาศ', kind: 'announcements', empty: 'ยังไม่มีประกาศ', path: (id) => `/teacher/classes/${id}/announcements` },
  { label: 'เอกสารเรียน', kind: 'materials', empty: 'ยังไม่มีเอกสาร', path: (id) => `/teacher/classes/${id}/materials` },
  { label: 'ค่าเอกสาร', kind: 'fees', empty: 'ยังไม่มีรายการค่าเอกสาร', path: (id) => `/teacher/classes/${id}/fees` },
]

type MenuItem = { label: string; short?: string; to: string; quick?: IconName }

/** ปุ่มไอคอน 4 ช่องแถวเดียว: งาน · สอบ · เช็กชื่อ · ห้อง */
function QuickRow({ items, inMenu, onPick }: { items: MenuItem[]; inMenu?: boolean; onPick?: () => void }) {
  return (
    <div className={`grid grid-cols-4 gap-1.5 ${inMenu ? '' : 'w-full sm:w-auto sm:gap-2'}`} data-testid={inMenu ? undefined : 'class-quick'}>
      {items.map((m) => (
        <Link
          key={m.label}
          role={inMenu ? 'menuitem' : undefined}
          to={m.to}
          aria-label={m.label}
          onClick={onPick}
          className="flex min-h-16 flex-col items-center gap-1 rounded-2xl bg-board px-1 py-2 text-center text-sm font-bold leading-tight text-white sm:min-w-20 sm:px-3"
        >
          <span aria-hidden className="text-2xl leading-none">
            <Icon n={m.quick!} />
          </span>
          {m.short ?? m.label}
        </Link>
      ))}
    </div>
  )
}

/** ปุ่ม "เมนูห้องเรียน ▾" + แผงเมนู · ปิดเมื่อแตะข้างนอก/กด Esc/เลือกเมนู
 *  แผงยึดกับแถวหัวหน้า (parent ต้องเป็น relative) จะได้ไม่ล้นขอบจอมือถือ */
function MenuDropdown({ id, hint, items, align = 'right' }: { id: string; hint?: string; items: MenuItem[]; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const quick = items.filter((m) => m.quick)
  return (
    <div ref={box}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`rounded-2xl border-2 px-4 py-2.5 font-bold ${open ? 'border-board bg-board text-white' : 'border-line bg-white'}`}
      >
        เมนูห้องเรียน {open ? '▴' : '▾'}
      </button>
      {open && (
        // เผื่อที่ว่างใต้แผงบนมือถือ: หน้าสั้น ๆ ก็เลื่อนรายการล่างสุดให้พ้นแถบเมนูล่างได้
        <div className={`pointer-events-none absolute inset-x-0 top-full z-30 pt-2 pb-28 md:pb-0 ${align === 'left' ? 'sm:right-auto' : 'sm:left-auto'} sm:w-[30rem]`}>
          <div id={id} role="menu" aria-label="เมนูห้องเรียน" className="pointer-events-auto rounded-2xl border-2 border-line bg-white p-3 shadow-xl">
            {hint && <p className="mb-2 text-xs text-stone-500">{hint}</p>}
            {quick.length > 0 && (
              <div className="mb-1.5">
                <QuickRow items={quick} inMenu onPick={() => setOpen(false)} />
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {items.filter((m) => !m.quick).map((m) => (
                <Link
                  key={m.label}
                  role="menuitem"
                  to={m.to}
                  onClick={() => setOpen(false)}
                  className="rounded-xl bg-stone-50 px-3 py-2 text-sm font-bold hover:bg-board-soft"
                >
                  {m.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** เมนูหน้าแรกครู: แต่ละเมนูเปิดภาพรวมทุกห้อง (แยกโรงเรียน/ชั้น) */
export function OverviewMenu() {
  return (
    <MenuDropdown
      id="overview-menu"
      hint="เลือกเมนู → เห็นทุกห้องแยกโรงเรียน/ชั้น แล้วเลือกห้องที่จะจัดการ"
      items={CLASS_MENU.map((m) => ({ label: m.label, short: m.short, to: `/teacher/menu/${m.kind}`, quick: m.quick }))}
    />
  )
}

/** หน้าห้องเรียน: 4 งานประจำเป็นปุ่มไอคอนแถวเดียว · ที่เหลืออยู่ในเมนู (parent ต้องเป็น relative) */
export default function ClassMenu({ classId }: { classId: string }) {
  const items = CLASS_MENU.map((m) => ({ label: m.label, short: m.short, to: m.path(classId), quick: m.quick }))
  return (
    <>
      <QuickRow items={items.filter((m) => m.quick)} />
      <MenuDropdown id="class-menu" align="left" items={items.filter((m) => !m.quick)} />
    </>
  )
}
