import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { api } from '../api'
import Icon, { type IconName } from '../components/Icon'
import ThemeToggle from '../components/ThemeToggle'
import IconCredit from '../components/IconCredit'
import QuickSearch from '../components/QuickSearch'
import { GROUPS, type Item } from './teacherNav'

const BADGE_ARIA: Record<NonNullable<Item['badge']>, (n: number) => string> = {
  unread: (n) => `แจ้งเตือน ${n} รายการใหม่`,
  leaves: (n) => `ใบลา ${n} รายการรออนุมัติ`,
  makeups: (n) => `สอบย้อนหลัง ${n} รายการรอครู`,
}

/** จำนวนแจ้งเตือนที่ยังไม่อ่าน + ใบลารออนุมัติ (โหลดซ้ำทุก 2 นาที) */
function useBadges() {
  const [b, setB] = useState({ unread: 0, leaves: 0, makeups: 0 })
  useEffect(() => {
    const load = () => {
      api<{ unread: number }>('/api/teacher/notifications')
        .then((r) => setB((x) => ({ ...x, unread: r.unread })))
        .catch(() => {})
      api<{ pending: number }>('/api/teacher/leaves/count')
        .then((r) => setB((x) => ({ ...x, leaves: r.pending })))
        .catch(() => {})
      api<{ pending: number }>('/api/teacher/makeup-exams/count')
        .then((r) => setB((x) => ({ ...x, makeups: r.pending })))
        .catch(() => {})
    }
    load()
    const id = window.setInterval(load, 120_000)
    return () => window.clearInterval(id)
  }, [])
  return b
}

const side = ({ isActive }: { isActive: boolean }) => `relative rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap ${isActive ? 'bg-white/15 text-white' : 'text-green-100'}`
const sideIcon = ({ isActive }: { isActive: boolean }) => `relative flex h-10 items-center justify-center rounded-xl text-lg ${isActive ? 'bg-white/15 text-white' : 'text-green-100'}`

/** ซ่อนแถบด้านข้าง (จอใหญ่): เหลือแต่ไอคอน · จำค่าไว้ในเครื่อง · ⌘\ / Ctrl+\ สลับ */
const COLLAPSE_KEY = 'teacherSidebar.collapsed'
function useCollapsed(): [boolean, () => void] {
  const [c, setC] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggle = useCallback(
    () =>
      setC((v) => {
        try {
          localStorage.setItem(COLLAPSE_KEY, v ? '0' : '1')
        } catch {
          /* ไม่เป็นไร */
        }
        return !v
      }),
    [],
  )
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])
  return [c, toggle]
}

/** ไอคอนแถบด้านข้าง (กรอบ + แถบซ้าย) */
const SidebarGlyph = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <rect x="3" y="4.5" width="18" height="15" rx="3" />
    <path d="M9 4.5v15" />
    <path d="M5.6 8.5h1.2M5.6 11h1.2" />
  </svg>
)
const Count = ({ n, tone }: { n: number; tone: 'red' | 'amber' }) =>
  n > 0 ? <span className={`ml-1.5 inline-block rounded-full px-1.5 text-xs font-extrabold ${tone === 'red' ? 'bg-red-500 text-white' : 'bg-amber-400 text-amber-950'}`}>{n}</span> : null

export default function TeacherLayout({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const badges = useBadges()
  const [menu, setMenu] = useState(false)
  const [collapsed, toggleCollapsed] = useCollapsed()
  async function logout() {
    await api('/api/logout', { body: {} }).catch(() => {})
    navigate('/teacher/login', { replace: true })
  }
  /** จอใหญ่ที่ย่อแถบ: ไอคอนอย่างเดียว (ชื่อเมนูยังอ่านได้ด้วยโปรแกรมอ่านหน้าจอ + tooltip) */
  const rail = () =>
    GROUPS.map((g) => (
      <section key={g.title} aria-label={g.title} className="mt-2 first:mt-0 flex flex-col gap-0.5 border-t border-white/10 pt-2 first:border-0 first:pt-0">
        {g.items.map((n) => {
          const count = n.badge ? badges[n.badge] : 0
          return (
            <NavLink key={n.to} to={n.to} end={n.end ?? false} title={n.label} aria-label={n.badge && count ? BADGE_ARIA[n.badge](count) : n.label} className={sideIcon}>
              <Icon n={n.icon} />
              {n.badge && count > 0 && <span aria-hidden="true" className={`absolute right-0.5 top-0.5 min-w-4 rounded-full px-1 text-center text-[10px] font-extrabold leading-4 ${n.badge === 'unread' ? 'bg-red-500 text-white' : 'bg-amber-400 text-amber-950'}`}>{count}</span>}
            </NavLink>
          )
        })}
      </section>
    ))
  const links = (mobile: boolean) =>
    GROUPS.map((g) => (
      <section key={g.title} aria-label={g.title} className={mobile ? 'mt-2 first:mt-0' : 'mt-3 first:mt-0 flex flex-col gap-0.5'}>
        <p aria-hidden="true" className="px-3 pb-1 text-[11px] font-bold tracking-wide text-green-200/70">{g.title}</p>
        <div className={mobile ? 'grid grid-cols-2 gap-1' : 'flex flex-col gap-0.5'}>
          {g.items.map((n) => {
            const count = n.badge ? badges[n.badge] : 0
            return (
              <NavLink key={n.to} to={n.to} end={n.end ?? false} aria-label={n.badge && count ? BADGE_ARIA[n.badge](count) : undefined} className={side}>
                <Icon n={n.icon} /> {n.label}
                {n.badge && <Count n={count} tone={n.badge === 'unread' ? 'red' : 'amber'} />}
              </NavLink>
            )
          })}
        </div>
      </section>
    ))
  return (
    <div className="min-h-screen md:flex">
      <aside
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`no-print bg-board text-green-50 md:min-h-screen py-3 md:py-6 flex md:flex-col items-center md:items-stretch gap-2 md:transition-[width] md:duration-200 ${collapsed ? 'px-4 md:w-[4.25rem] md:px-2' : 'px-4 md:w-56'}`}
      >
        <div className={`flex items-center gap-2 mr-auto md:mr-0 md:mb-4 ${collapsed ? 'md:flex-col' : ''}`}>
          <Link to="/teacher" className={`font-extrabold text-white text-lg whitespace-nowrap ${collapsed ? '' : 'md:px-2'}`} title="หน้าแรก">
            <span className="inline-flex items-center gap-2">
              <span className={`inline-flex items-center justify-center rounded-full bg-white p-1 shrink-0 ${collapsed ? 'w-10 h-10' : 'w-10 h-10 md:w-12 md:h-12'}`}>
                <img src="/logo.png" alt="" className="max-w-full max-h-full" />
              </span>
              <span className={collapsed ? 'md:sr-only' : ''}>ผู้ช่วยครู</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'แสดงแถบด้านข้าง' : 'ซ่อนแถบด้านข้าง'}
            aria-expanded={!collapsed}
            title={`${collapsed ? 'แสดง' : 'ซ่อน'}แถบด้านข้าง (⌘\\)`}
            className={`hidden md:inline-flex h-9 w-9 items-center justify-center rounded-lg text-green-100 hover:bg-white/10 ${collapsed ? '' : 'ml-auto'}`}
          >
            <SidebarGlyph />
          </button>
        </div>
        {/* มือถือ: เมนูอยู่ที่แถบล่าง · จอใหญ่: เมนูข้าง */}
        <QuickSearch compact={collapsed} />
        <nav aria-label="เมนูหลัก" className="hidden md:flex md:flex-col">
          {collapsed ? rail() : links(false)}
        </nav>
        {!collapsed && <ThemeToggle className="hidden md:flex md:mt-auto text-green-50" />}
        <button type="button" onClick={logout} title="ออกจากระบบ" aria-label="ออกจากระบบ" className={`hidden md:block text-xs text-green-100/80 py-2 whitespace-nowrap ${collapsed ? 'md:mt-auto text-center text-base' : 'px-3 text-left'}`}>
          <Icon n="logout" /> {!collapsed && 'ออกจากระบบ'}
        </button>
        {!collapsed && <IconCredit className="hidden md:block px-3 text-green-100/60" />}
      </aside>
      <main className="flex-1 p-4 pb-28 md:p-7 flex flex-col gap-4 min-w-0">{children}</main>
      <BottomBar unread={badges.unread} leaves={badges.leaves + badges.makeups} onMenu={() => setMenu(true)} />
      {menu && (
        <div className="no-print md:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setMenu(false)}>
          <div role="dialog" aria-label="เมนูทั้งหมด" className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl bg-board p-4 pb-8 text-green-50" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-white/30" />
            <nav aria-label="เมนูครู (มือถือ)" className="flex flex-col gap-1" onClick={() => setMenu(false)}>
              {links(true)}
            </nav>
            <ThemeToggle className="mt-3 text-green-50" />
            <button type="button" onClick={logout} className="mt-1 text-sm text-green-100/80 px-3 py-2">
              <Icon n="logout" /> ออกจากระบบ
            </button>
            <IconCredit className="px-3 text-green-100/60" />
          </div>
        </div>
      )}
    </div>
  )
}

/** แถบเมนูล่างบนมือถือ (แคปซูล): หน้าแรก · ห้องเรียน · แจ้งเตือน · เมนู */
function BottomBar({ unread, leaves, onMenu }: { unread: number; leaves: number; onMenu: () => void }) {
  const { pathname } = useLocation()
  const tab = (on: boolean) => `relative flex h-12 flex-col items-center justify-center rounded-3xl text-[11px] font-semibold transition-all ${on ? 'w-24 bg-board text-white' : 'w-16 text-stone-600'}`
  const inClass = pathname.startsWith('/teacher/classes') || pathname.startsWith('/teacher/menu')
  return (
    <nav aria-label="แถบเมนูล่าง" className="no-print md:hidden fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-[1.75rem] bg-white p-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.15)]">
      <Link to="/teacher" className={tab(pathname === '/teacher')}>
        <Icon n="home" className="text-xl" />
        หน้าแรก
      </Link>
      <Link to="/teacher/menu/gradebook" className={tab(inClass)}>
        <Icon n="books" className="text-xl" />
        ห้องเรียน
      </Link>
      <Link to="/teacher/notifications" aria-label={unread ? `แจ้งเตือน ${unread} รายการใหม่` : 'แจ้งเตือน'} className={tab(pathname === '/teacher/notifications')}>
        <Icon n="bell" className="text-xl" />
        แจ้งเตือน
        {unread > 0 && <span className="absolute right-2 top-0.5 rounded-full bg-red-500 px-1.5 text-[10px] font-extrabold text-white">{unread}</span>}
      </Link>
      <button type="button" onClick={onMenu} className={tab(false)} aria-label={leaves ? `เมนูทั้งหมด (ใบลารอ ${leaves})` : 'เมนูทั้งหมด'}>
        <Icon n="settings" className="text-xl" />
        เมนู
        {leaves > 0 && <span className="absolute right-3 top-0.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-amber-950">{leaves}</span>}
      </button>
    </nav>
  )
}
