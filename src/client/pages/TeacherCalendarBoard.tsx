import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { monthTitle, shiftMonth, thaiDate } from '../components/MonthCalendar'
import { todayBangkok } from '../../shared/attendance'
import { BOARD_COLOR, BOARD_KINDS, BOARD_LABEL, type BoardEntry, type BoardKind, type CalendarBoard } from '../../shared/calendarBoard'
import { monthSchema } from '../../shared/calendar'
import { Button, Card, ErrorBox } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

/** หัวตาราง (เริ่มวันอาทิตย์) · เส้นใต้ใช้สีประจำวัน */
const DOW = [
  { l: 'อาทิตย์', s: 'อา', c: '#E53935' },
  { l: 'จันทร์', s: 'จ', c: '#E8B400' },
  { l: 'อังคาร', s: 'อ', c: '#EC6FA8' },
  { l: 'พุธ', s: 'พ', c: '#2E9D5B' },
  { l: 'พฤหัสบดี', s: 'พฤ', c: '#F08A24' },
  { l: 'ศุกร์', s: 'ศ', c: '#3B7DD8' },
  { l: 'เสาร์', s: 'ส', c: '#7B4FB8' },
]
const HIDE_KEY = 'calendarBoard.hidden'
const MAX_IN_CELL = 6

function loadHidden(): BoardKind[] {
  try {
    const v = JSON.parse(localStorage.getItem(HIDE_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((k): k is BoardKind => (BOARD_KINDS as readonly string[]).includes(k)) : []
  } catch {
    return []
  }
}

/** ช่องวันแน่น: รวมประเภทที่มีหลายรายการเป็นบรรทัดเดียว ("สอบ 6 รายการ") ให้ทุกประเภทยังเห็นในช่อง */
export function compact(xs: BoardEntry[], max = MAX_IN_CELL): BoardEntry[] {
  if (xs.length <= max) return xs
  const count = new Map<BoardKind, number>()
  for (const e of xs) count.set(e.kind, (count.get(e.kind) ?? 0) + 1)
  const seen = new Set<BoardKind>()
  const out: BoardEntry[] = []
  for (const e of xs) {
    const n = count.get(e.kind)!
    if (n === 1) out.push(e)
    else if (!seen.has(e.kind)) {
      seen.add(e.kind)
      out.push({ kind: e.kind, short: `${BOARD_LABEL[e.kind]} ${n} รายการ`, full: '', time: '', url: null, owed: xs.some((y) => y.kind === e.kind && y.owed) })
    }
  }
  return out
}

/** บรรทัดย่อในช่องวัน */
function Line({ e }: { e: BoardEntry }) {
  const showTime = (e.kind === 'teach' || e.kind === 'makeup' || e.kind === 'appt') && e.time
  return (
    <li className={`flex items-stretch gap-1 min-w-0 leading-tight ${e.done ? 'opacity-50 line-through' : ''}`} title={e.full}>
      <span aria-hidden="true" className="w-1 self-stretch rounded-full shrink-0" style={{ background: BOARD_COLOR[e.kind] }} />
      <span className="line-clamp-2 break-words">
        {e.kind === 'todo' && <span aria-hidden="true">{e.done ? '☑ ' : '☐ '}</span>}
        {showTime && <span className="font-bold tabular-nums">{e.time} </span>}
        {e.short}
        {e.owed && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] font-bold text-red-700">ต้องชด</span>}
      </span>
    </li>
  )
}

export default function TeacherCalendarBoard() {
  const handle = useTeacherErrorHandler()
  const [params, setParams] = useSearchParams()
  const today = todayBangkok()
  const q = params.get('month') ?? ''
  const month = monthSchema.safeParse(q).success ? q : today.slice(0, 7)
  const [board, setBoard] = useState<CalendarBoard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [hidden, setHidden] = useState<BoardKind[]>(loadHidden)
  const [todo, setTodo] = useState('')
  const [full, setFull] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    api<CalendarBoard>(`/api/teacher/calendar/board?month=${month}`)
      .then((b) => (setBoard(b), setError(null)))
      .catch((e) => setError(handle(e)))
  }, [month, handle])
  useEffect(load, [load])
  useEffect(() => {
    try {
      localStorage.setItem(HIDE_KEY, JSON.stringify(hidden))
    } catch {
      /* ไม่เป็นไร */
    }
  }, [hidden])
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === boxRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const go = (m: string) => (setSelected(null), setParams(m === today.slice(0, 7) ? {} : { month: m }, { replace: true }))
  const toggleKind = (k: BoardKind) => setHidden((xs) => (xs.includes(k) ? xs.filter((x) => x !== k) : [...xs, k]))
  const visible = (xs: BoardEntry[]) => xs.filter((e) => !hidden.includes(e.kind))
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await boxRef.current?.requestFullscreen()
    } catch {
      /* เบราว์เซอร์ไม่รองรับ */
    }
  }
  async function addTodo(e: React.FormEvent) {
    e.preventDefault()
    if (!selected || !todo.trim()) return
    try {
      await api('/api/teacher/todos', { body: { title: todo.trim(), date: selected } })
      setTodo('')
      load()
    } catch (err) {
      setError(handle(err))
    }
  }
  async function toggleTodo(x: BoardEntry) {
    if (!x.id) return
    try {
      await api(`/api/teacher/todos/${x.id}`, { method: 'PUT', body: { done: !x.done } })
      load()
    } catch (err) {
      setError(handle(err))
    }
  }

  const [y, m] = month.split('-').map(Number)
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const days = board?.month === month ? board.days : []
  const cells: (BoardEntry[] | null)[] = [...Array.from({ length: lead }, () => null), ...days.map((d) => d.entries)]
  while (cells.length % 7) cells.push(null)
  const weeks = cells.length / 7
  const dateAt = (i: number) => days[i - lead]?.date
  const sel = selected ? days.find((d) => d.date === selected) : null
  const busyDays = days.filter((d) => visible(d.entries).length > 0)

  return (
    <TeacherLayout>
      <div
        ref={boxRef}
        data-testid="calendar-board"
        className={`flex flex-col gap-3 ${full ? 'h-screen overflow-hidden bg-paper p-3' : ''}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" aria-label="เดือนก่อน" onClick={() => go(shiftMonth(month, -1))}>
            ‹ {monthTitle(shiftMonth(month, -1)).split(' ')[0]}
          </Button>
          <h1 className="text-2xl md:text-3xl font-extrabold flex-1 text-center">{monthTitle(month)}</h1>
          <Button type="button" variant="ghost" aria-label="เดือนถัดไป" onClick={() => go(shiftMonth(month, 1))}>
            {monthTitle(shiftMonth(month, 1)).split(' ')[0]} ›
          </Button>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2 text-xs">
          {month !== today.slice(0, 7) && (
            <button type="button" className="rounded-full border-2 border-line bg-white px-3 py-1 font-bold" onClick={() => go(today.slice(0, 7))}>
              เดือนนี้
            </button>
          )}
          <span className="font-semibold text-stone-500">แสดง:</span>
          {BOARD_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={!hidden.includes(k)}
              onClick={() => toggleKind(k)}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${hidden.includes(k) ? 'border-line bg-transparent text-stone-400 line-through' : 'border-line bg-white'}`}
            >
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: BOARD_COLOR[k] }} />
              {BOARD_LABEL[k]}
            </button>
          ))}
          <span className="ml-auto flex gap-2">
            <button type="button" className="hidden md:inline rounded-full border-2 border-line bg-white px-3 py-1 font-bold" onClick={() => void fullscreen()}>
              {full ? 'ออกจากเต็มจอ' : 'เต็มจอ'}
            </button>
            <button type="button" className="rounded-full border-2 border-line bg-white px-3 py-1 font-bold" onClick={() => window.print()}>
              พิมพ์
            </button>
          </span>
        </div>
        {board?.paused && <p className="text-xs font-semibold text-amber-700">พักตารางสอนอยู่: ไม่แสดงคาบประจำตั้งแต่วันนี้ (คาบชดเชย/นัดยังแสดง)</p>}
        <ErrorBox message={error} />

        {/* จอใหญ่/แท็บเล็ต: ตารางเดือน */}
        <div className={`hidden md:flex flex-col min-h-0 ${full ? 'flex-1' : ''}`}>
          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {DOW.map((d) => (
              <div key={d.l} className="text-center text-sm font-extrabold pb-1 border-b-4" style={{ borderColor: d.c, color: d.l === 'อาทิตย์' ? d.c : undefined }}>
                {d.l}
              </div>
            ))}
          </div>
          <div className={`grid grid-cols-7 gap-1.5 ${full ? 'flex-1 min-h-0' : ''}`} style={{ gridTemplateRows: `repeat(${weeks}, minmax(${full ? '0' : '8.5rem'}, 1fr))` }}>
            {cells.map((xs, i) => {
              const date = dateAt(i)
              if (!xs || !date) return <div key={i} className="rounded-xl bg-stone-100/60" />
              const v = visible(xs)
              const c = compact(v)
              const dow = i % 7
              const off = v.some((e) => e.kind === 'holiday' || (e.kind === 'closed' && e.short.startsWith('งดทุกที่')))
              const isToday = date === today
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelected(date === selected ? null : date)}
                  aria-label={`${thaiDate(date)}${v.length ? ` ${v.length} รายการ` : ' ว่าง'}`}
                  aria-pressed={selected === date}
                  data-testid={`board-day-${date}`}
                  className={`relative flex flex-col gap-1 overflow-hidden rounded-xl border-2 p-1.5 text-left text-[11px] lg:text-xs ${off ? 'bg-stone-100' : 'bg-white'} ${
                    isToday ? 'border-red-500' : selected === date ? 'border-amber-400' : 'border-line'
                  } ${date < today ? 'opacity-80' : ''}`}
                >
                  <span className="flex items-start justify-between">
                    <span className={`text-2xl lg:text-3xl font-extrabold leading-none ${dow === 0 || off ? 'text-red-600' : dow === 6 ? 'text-[#2F5C9E]' : ''}`}>{Number(date.slice(8))}</span>
                    {isToday && <span className="rounded-md bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">วันนี้</span>}
                  </span>
                  <ul className="flex min-h-0 flex-col gap-0.5">
                    {c.slice(0, MAX_IN_CELL).map((e, k) => (
                      <Line key={k} e={e} />
                    ))}
                  </ul>
                  {c.length > MAX_IN_CELL && <span className="mt-auto text-[10px] font-bold text-stone-500">+{c.length - MAX_IN_CELL} รายการ</span>}
                </button>
              )
            })}
          </div>
        </div>

        {/* มือถือ: รายการตามวัน */}
        <div className="md:hidden flex flex-col gap-2" data-testid="board-agenda">
          {busyDays.length === 0 && board && <p className="py-6 text-center text-sm text-stone-500">เดือนนี้ยังไม่มีรายการ</p>}
          {busyDays.map((d) => (
            <button key={d.date} type="button" onClick={() => setSelected(d.date)} className={`rounded-xl border-2 bg-white p-2 text-left text-sm ${d.date === today ? 'border-red-500' : 'border-line'}`}>
              <b className="block">
                {thaiDate(d.date)}
                {d.date === today && <span className="ml-2 rounded bg-red-500 px-1.5 text-xs text-white">วันนี้</span>}
              </b>
              <ul className="mt-1 flex flex-col gap-0.5">
                {visible(d.entries).map((e, k) => (
                  <Line key={k} e={e} />
                ))}
              </ul>
            </button>
          ))}
        </div>

        {sel && (
          <div className="no-print fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 p-0 md:p-6" onClick={() => setSelected(null)}>
            <div role="dialog" aria-label={`รายละเอียด ${thaiDate(sel.date)}`} className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl md:rounded-3xl bg-white p-4 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-extrabold">{thaiDate(sel.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
                <button type="button" className="text-sm underline" onClick={() => setSelected(null)}>
                  ปิด
                </button>
              </div>
              {sel.entries.length === 0 ? (
                <p className="py-4 text-center text-sm text-stone-500">วันนี้ว่าง</p>
              ) : (
                <ul className="flex flex-col gap-2" data-testid="board-detail">
                  {sel.entries.map((e, k) => (
                    <li key={k} className="flex gap-2 rounded-xl border border-line p-2 text-sm">
                      <span aria-hidden="true" className="w-1.5 shrink-0 rounded-full" style={{ background: BOARD_COLOR[e.kind] }} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold" style={{ color: BOARD_COLOR[e.kind] }}>
                          {BOARD_LABEL[e.kind]}
                          {e.owed && <span className="ml-1 rounded bg-red-100 px-1 text-red-700">ต้องสอนชดเชย</span>}
                        </p>
                        <p className={`whitespace-pre-line ${e.done ? 'line-through opacity-60' : ''}`}>{e.full}</p>
                      </div>
                      {e.kind === 'todo' && e.id ? (
                        <button type="button" className="shrink-0 self-center rounded-lg border border-line px-2 py-1 text-xs font-semibold" onClick={() => void toggleTodo(e)}>
                          {e.done ? 'ยังไม่เสร็จ' : 'ทำแล้ว ✓'}
                        </button>
                      ) : (
                        e.url && (
                          <Link to={e.url} className="shrink-0 self-center rounded-lg border border-line px-2 py-1 text-xs font-semibold">
                            เปิด
                          </Link>
                        )
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={addTodo} className="flex gap-2">
                <input aria-label="เพิ่มสิ่งที่ต้องทำ" className="min-w-0 flex-1 rounded-xl border-2 border-line bg-white px-3 py-2 text-sm" maxLength={120} placeholder="+ สิ่งที่ต้องทำวันนี้ เช่น ปริ้นข้อสอบ" value={todo} onChange={(e) => setTodo(e.target.value)} />
                <Button type="submit" disabled={!todo.trim()}>
                  เพิ่ม
                </Button>
              </form>
              <Link to="/teacher/calendar" className="text-center text-xs underline text-stone-500">
                เพิ่มวันสอบ / กิจกรรม / วันหยุด ที่หน้าปฏิทิน
              </Link>
            </div>
          </div>
        )}
      </div>
      <style>{'@media print { @page { size: A4 landscape; margin: 8mm } [data-testid="calendar-board"] .md\\:flex { display: flex !important } [data-testid="board-agenda"] { display: none !important } }'}</style>
      {!board && !error && <Card className="p-6 text-center text-sm text-stone-500">กำลังโหลด…</Card>}
    </TeacherLayout>
  )
}
