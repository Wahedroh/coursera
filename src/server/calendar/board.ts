import { sql } from 'drizzle-orm'
import { todayBangkok } from '../../shared/attendance'
import { monthRange } from '../../shared/calendar'
import { joinClasses, shortSchool, sortEntries, type BoardEntry, type CalendarBoard } from '../../shared/calendarBoard'
import { CLOSURE_LABEL, closureText, type ClosureReason, type Stop } from '../../shared/workload'
import type { Db } from '../db/client'
import { teacherItems } from '../teacherWeek/service'
import { isPaused } from '../timetable/service'
import { workloadRange } from '../workload/service'

const SHORT_REASON: Record<ClosureReason, string> = { holiday: 'วันหยุด', 'school-event': 'กิจกรรม', exam: 'สอบ', disaster: 'ภัยธรรมชาติ', leave: 'ครูลา', other: 'งด' }
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const span = (s: Stop) => (s.end ? `${s.start}–${s.end}` : s.start)
const classList = (s: Stop) => s.classes.map((c) => `${c.name}${c.periods ? ` ${c.periods} คาบ` : ''}`).join(', ')

/** งดสอนที่ต้องชดเชย แต่ยังมีห้องที่ยังไม่ได้ชด */
const owed = (s: Stop) => !!s.closed?.makeupNeeded && s.classes.some((c) => !s.closed!.madeUp.some((m) => m.classId === c.id))

function stopEntries(stops: Stop[]): BoardEntry[] {
  const out: BoardEntry[] = []
  const allClosed = new Map<string, Stop[]>()
  for (const s of stops) {
    if (s.kind === 'appointment') {
      out.push({ kind: 'appt', short: `นัด ${s.name}`, full: `นัด: ${s.name} · ${s.start}`, time: s.start, url: '/teacher/route' })
      continue
    }
    if (s.kind === 'makeup') {
      const online = s.makeup?.mode === 'online'
      out.push({
        kind: 'makeup',
        short: `ชด${online ? 'ออนไลน์' : ''} ${shortSchool(s.name)} ${s.periods}คาบ`,
        full: `สอนชดเชย${online ? 'ออนไลน์' : ''} ${s.name} · ${span(s)} · ${classList(s)}${s.makeup?.note ? ` · ${s.makeup.note}` : ''}`,
        time: s.start,
        url: '/teacher/route',
      })
      continue
    }
    if (s.closed && s.closed.allSchools && !s.closed.classOnly) {
      allClosed.set(s.closed.closureId, [...(allClosed.get(s.closed.closureId) ?? []), s])
      continue
    }
    if (s.closed) {
      const r = s.closed.reason
      const what = s.closed.classOnly ? `${s.closed.reason === 'leave' ? 'ลา' : 'งด'} ${joinClasses(s.classes.map((c) => c.name))} ${s.periods}คาบ` : `งด ${shortSchool(s.name)} · ${SHORT_REASON[r]}`
      out.push({
        kind: 'closed',
        short: what,
        full: `งดสอน ${s.name} · ${span(s)} · ${classList(s)} · ${closureText(s.closed)}${owed(s) ? ' · ต้องสอนชดเชย' : ''}`,
        time: s.start,
        url: '/teacher/route',
        owed: owed(s),
      })
      continue
    }
    out.push({ kind: 'teach', short: `${shortSchool(s.name)} ${s.periods}คาบ`, full: `สอน ${s.name} · ${span(s)} · ${classList(s)}`, time: s.start, url: '/teacher/route' })
  }
  // ปิดทุกโรงเรียน (เช่นวันหยุดราชการ): รวมเป็นรายการเดียว
  for (const xs of allClosed.values()) {
    const c = xs[0].closed!
    const periods = xs.reduce((n, s) => n + s.periods, 0)
    const anyOwed = xs.some(owed)
    out.push({
      kind: 'closed',
      short: `งดทุกที่ · ${c.note || CLOSURE_LABEL[c.reason]}`,
      full: `งดสอนทุกโรงเรียน · ${closureText(c)} · ${periods} คาบ (${xs.map((s) => shortSchool(s.name)).join(', ')})${anyOwed ? ' · ต้องสอนชดเชย' : ''}`,
      time: xs[0].start,
      url: '/teacher/route',
      owed: anyOwed,
    })
  }
  return out
}

/** ปฏิทินใหญ่รายเดือน: สอน/งด/ชดเชย/นัด/สอบ/กิจกรรม/ครบส่ง/สอบย้อนหลัง/ต้องทำ/นักเรียนลา */
export async function calendarBoard(db: Db, month: string, t: number): Promise<CalendarBoard> {
  const { from, to } = monthRange(month)
  const today = todayBangkok(t)
  const paused = await isPaused(db)
  const range = await workloadRange(db, from, to, t)
  const byDate = new Map<string, BoardEntry[]>()
  const add = (date: string, e: BoardEntry) => byDate.set(date, [...(byDate.get(date) ?? []), e])

  for (const d of range.days) {
    // พักตารางสอนไว้: ไม่แสดงคาบประจำตั้งแต่วันนี้ไป (เหมือนลิงก์ปฏิทิน)
    const stops = paused && d.date >= today ? d.stops.filter((s) => s.kind !== 'school') : d.stops
    for (const e of stopEntries(stops)) add(d.date, e)
  }

  const items = await teacherItems(db, from, to)
  // รายการชื่อเดียวกันหลายห้องในวันเดียวกัน: รวมเป็นรายการเดียว
  const groups = new Map<string, typeof items>()
  for (const x of items) {
    const key = x.kind === 'makeup' ? `${x.date}|makeup` : x.kind === 'todo' ? `${x.date}|todo|${x.id}` : `${x.date}|${x.kind}|${x.title}`
    groups.set(key, [...(groups.get(key) ?? []), x])
  }
  for (const xs of groups.values()) {
    const x = xs[0]
    const cls = joinClasses(xs.map((y) => y.className))
    const allCls = [...new Set(xs.map((y) => y.className).filter(Boolean))].join(', ')
    if (x.kind === 'makeup') {
      const paper = xs.filter((y) => y.title.includes('ออนไซต์')).length
      add(x.date, {
        kind: 'makeupExam',
        short: `สอบย้อนหลัง ${xs.length} คน${paper ? ` (กระดาษ ${paper})` : ''}`,
        full: xs.map((y) => `${y.time} ${y.title} · ${y.className}`).join('\n'),
        time: xs.map((y) => y.time).sort()[0] ?? '',
        url: '/teacher/makeup-exams',
      })
    } else if (x.kind === 'todo') {
      add(x.date, { kind: 'todo', short: x.title, full: `${x.done ? '✓ ' : ''}${x.title}${x.className ? ` · ${x.className}` : ''}`, time: '', url: '/teacher', id: x.id, done: x.done })
    } else if (x.kind === 'due') {
      add(x.date, { kind: 'due', short: `ส่ง ${x.title}`, full: `ครบกำหนดส่ง ${x.time}: ${x.title} · ${allCls}`, time: x.time, url: xs.length === 1 ? x.url : '/teacher/menu/gradebook' })
    } else {
      const pre = x.kind === 'exam' ? 'สอบ' : x.kind === 'holiday' ? 'หยุด' : ''
      add(x.date, {
        kind: x.kind,
        // ชื่อขึ้นต้นด้วย "สอบ…" อยู่แล้ว ไม่ต้องเติมซ้ำ
        short: `${pre && !x.title.startsWith(pre) ? `${pre} ` : ''}${x.title}${cls && x.kind !== 'holiday' ? ` · ${cls}` : ''}`,
        full: `${pre || 'กิจกรรม'}: ${x.title}${x.time ? ` · ${x.time}` : ''}${allCls ? ` · ${allCls}` : ''}`,
        time: x.time,
        url: x.url,
      })
    }
  }

  // ใบลานักเรียน (รออนุมัติ + อนุมัติแล้ว) ที่ทับวันในเดือนนี้ · ช่องวันบอกแค่จำนวนคน
  const leaves = await db.all<{ fromDate: string; toDate: string; status: 'pending' | 'approved' }>(sql`
    SELECT l.from_date AS fromDate, l.to_date AS toDate, l.status FROM leave_requests l JOIN classes c ON c.id = l.class_id
    WHERE l.status IN ('pending', 'approved') AND l.from_date <= ${to} AND l.to_date >= ${from} AND c.archived = 0`)
  const leaveCount = new Map<string, { approved: number; pending: number }>()
  for (const l of leaves)
    for (let d = l.fromDate < from ? from : l.fromDate; d <= (l.toDate > to ? to : l.toDate); d = addDay(d, 1)) {
      const n = leaveCount.get(d) ?? { approved: 0, pending: 0 }
      n[l.status]++
      leaveCount.set(d, n)
    }
  for (const [d, n] of leaveCount)
    add(d, {
      kind: 'leave',
      short: `นร.ลา ${n.approved + n.pending}${n.pending ? ` (รอ ${n.pending})` : ''}`,
      full: `นักเรียนลา ${n.approved + n.pending} คน${n.pending ? ` · รออนุมัติ ${n.pending}` : ''}`,
      time: '',
      url: '/teacher/leaves',
    })

  const days = []
  for (let d = from; d <= to; d = addDay(d, 1)) days.push({ date: d, entries: sortEntries(byDate.get(d) ?? []) })
  return { month, today, paused, days }
}
