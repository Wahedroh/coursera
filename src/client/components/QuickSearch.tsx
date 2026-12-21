import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api'
import type { SearchResult } from '../../shared/search'
import { GROUPS } from '../pages/teacherNav'
import Icon, { type IconName } from './Icon'

type Hit = { key: string; group: string; label: string; sub?: string; to: string; icon: IconName }
const PAGES = GROUPS.flatMap((g) => g.items)
const CLASS_ACTIONS: { label: string; path: (id: string) => string; icon: IconName }[] = [
  { label: 'เช็กชื่อ', path: (id) => `/teacher/classes/${id}/attendance`, icon: 'check' },
  { label: 'ก่อนเข้าห้อง', path: (id) => `/teacher/classes/${id}/brief`, icon: 'books' },
  { label: 'ตารางทวงงาน', path: (id) => `/teacher/classes/${id}/gradebook`, icon: 'task' },
  { label: 'คะแนนสอบ', path: (id) => `/teacher/classes/${id}/scores`, icon: 'exam' },
]
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '')

/** ค้นหาด่วน ⌘K / Ctrl+K: เมนู · ห้อง · นักเรียน · งาน */
/** compact = แถบด้านข้างถูกย่อ (เหลือแต่ไอคอน) */
export default function QuickSearch({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [res, setRes] = useState<SearchResult | null>(null)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (open) {
      setQ('')
      setRes(null)
      setActive(0)
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])
  useEffect(() => {
    const t = q.trim()
    if (!t) return setRes(null)
    let stale = false
    const id = window.setTimeout(() => {
      api<SearchResult>(`/api/teacher/search?q=${encodeURIComponent(t)}`)
        .then((r) => !stale && setRes(r))
        .catch(() => {})
    }, 150)
    return () => {
      stale = true
      window.clearTimeout(id)
    }
  }, [q])

  const t = norm(q)
  const hits: Hit[] = t
    ? [
        ...PAGES.filter((p) => norm(p.label).includes(t)).map((p) => ({ key: `p${p.to}`, group: 'เมนู', label: p.label, to: p.to, icon: p.icon })),
        ...(res?.classes ?? []).flatMap((c) => [
          { key: `c${c.id}`, group: 'ห้องเรียน', label: c.name, to: `/teacher/classes/${c.id}`, icon: 'books' as IconName },
          ...CLASS_ACTIONS.map((a) => ({ key: `c${c.id}${a.label}`, group: 'ห้องเรียน', label: `${c.name} · ${a.label}`, to: a.path(c.id), icon: a.icon })),
        ]),
        ...(res?.students ?? []).map((s) => ({ key: `s${s.id}`, group: 'นักเรียน', label: s.name, sub: `${s.className} · ${s.zipgradeId}`, to: `/teacher/students/${s.id}`, icon: 'users' as IconName })),
        ...(res?.assignments ?? []).map((a) => ({ key: `a${a.id}`, group: 'งาน', label: a.title, sub: a.className, to: `/teacher/classes/${a.classId}/gradebook`, icon: 'task' as IconName })),
      ]
    : PAGES.slice(0, 8).map((p) => ({ key: `p${p.to}`, group: 'เมนู', label: p.label, to: p.to, icon: p.icon }))
  const go = (h: Hit | undefined) => {
    if (!h) return
    setOpen(false)
    navigate(h.to)
  }
  const sel = Math.min(active, Math.max(0, hits.length - 1))

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`no-print rounded-xl bg-white/10 py-1.5 text-sm text-green-50 flex items-center gap-2 md:mb-2 ${compact ? 'px-3 md:justify-center md:px-0' : 'px-3'}`}
        aria-label="ค้นหาด่วน (⌘K)"
        title="ค้นหาด่วน (⌘K)"
      >
        <Icon n="search" /> <span className={compact ? 'hidden' : 'hidden md:inline'}>ค้นหา</span>
        <kbd className={compact ? 'hidden' : 'hidden md:inline ml-auto rounded bg-white/15 px-1.5 text-[11px]'}>⌘K</kbd>
      </button>
      {open && (
        <div className="no-print fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 pt-[12vh]" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label="ค้นหาด่วน" className="w-full max-w-lg rounded-2xl bg-white text-stone-900 shadow-xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => (setQ(e.target.value), setActive(0))}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false)
                else if (e.key === 'ArrowDown') (e.preventDefault(), setActive((i) => Math.min(i + 1, hits.length - 1)))
                else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((i) => Math.max(i - 1, 0)))
                else if (e.key === 'Enter') (e.preventDefault(), go(hits[sel]))
              }}
              placeholder="ชื่อนักเรียน, รหัส, ห้อง, งาน หรือเมนู…"
              aria-label="คำค้นหา"
              className="w-full border-b border-line px-4 py-3 text-base outline-none"
            />
            <ul className="max-h-[55vh] overflow-y-auto py-1" role="listbox" aria-label="ผลการค้นหา">
              {hits.length === 0 && <li className="px-4 py-3 text-sm text-stone-500">{res ? 'ไม่พบ' : 'กำลังค้นหา…'}</li>}
              {hits.map((h, i) => (
                <li key={h.key} role="option" aria-selected={i === sel}>
                  {(i === 0 || hits[i - 1].group !== h.group) && <p className="px-4 pt-2 pb-0.5 text-[11px] font-bold text-stone-400">{h.group}</p>}
                  <button type="button" onMouseEnter={() => setActive(i)} onClick={() => go(h)} className={`w-full text-left px-4 py-2 flex items-center gap-2 text-sm ${i === sel ? 'bg-board-soft text-board' : ''}`}>
                    <Icon n={h.icon} />
                    <span className="font-semibold">{h.label}</span>
                    {h.sub && <span className="ml-auto text-xs text-stone-500">{h.sub}</span>}
                  </button>
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-4 py-1.5 text-[11px] text-stone-400">↑↓ เลือก · Enter ไป · Esc ปิด</p>
          </div>
        </div>
      )}
    </>
  )
}
