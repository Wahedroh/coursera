import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { REMEDIAL_STATUS_LABEL } from '../../shared/remedial'
import type { StudentHomeCards as Data, UpcomingItem } from '../../shared/studentHome'
import { todayBangkok } from '../../shared/attendance'
import { topicName } from '../../shared/lessons'
import LessonBar from './LessonBar'
import type { IconName } from './Icon'
import Icon from './Icon'

const hm = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', day: 'numeric', month: 'short' })

function until(ms: number): string {
  const m = Math.round(ms / 60000)
  if (m < 60) return `อีก ${m} นาที`
  const h = Math.floor(m / 60)
  if (h < 24) return `อีก ${h} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}`
  return `อีก ${Math.round(h / 24)} วัน`
}

const card = 'rounded-2xl border-2 border-line bg-white p-3 text-sm flex flex-col gap-1.5'

/** การ์ดหน้าแรกนักเรียน: คาบถัดไป · เวลาเรียน · ครูตอบงาน · งานซ่อม · กำหนดการข้างหน้า
 *  shown = แถวที่อยู่ใน "วันนี้ต้องทำ" แล้ว (`exam-…`, `assignment-…`, `remedial-…`) ไม่แสดงซ้ำ */
export default function StudentHomeCards({ data: d, shown }: { data: Data | null; shown: Set<string> }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])
  if (!d) return null
  const remedials = d.remedials.filter((r) => !shown.has(`remedial-${r.id}`))
  return (
    <div className="flex flex-col gap-3" data-testid="home-cards">
      {d.next && <NextClass n={d.next} now={now} />}
      <Upcoming items={d.upcoming.filter((x) => !shown.has(`${x.kind}-${x.id}`))} now={now} />
      {remedials.length > 0 && <Remedials items={remedials} />}
      {d.lessons && <Lessons l={d.lessons} />}
      <Attendance a={d.attendance} />
      {d.feedback.length > 0 && <Feedback items={d.feedback} />}
    </div>
  )
}

function NextClass({ n, now }: { n: NonNullable<Data['next']>; now: number }) {
  const live = n.start <= now
  const today = dayFmt.format(n.start) === dayFmt.format(now)
  return (
    <section className={card} aria-label="คาบถัดไป">
      <b className="text-base">
        <Icon n="alarm" /> {live ? 'กำลังเรียนอยู่' : until(n.start - now)} · {today ? 'วันนี้' : dayFmt.format(n.start)} {hm.format(n.start)}–{hm.format(n.end)} น.
      </b>
      {n.online && (
        <p className="flex flex-wrap gap-x-3">
          <span>
            <Icon n="laptop" /> เรียนออนไลน์
          </span>
          {n.meetUrls.map((u, i) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="font-bold text-board underline">
              เข้า Google Meet{n.meetUrls.length > 1 ? ` ${i + 1}` : ''}
            </a>
          ))}
        </p>
      )}
      {n.note && <p className="text-stone-600">{n.note}</p>}
      {n.due.map((a) => (
        <Link key={a.id} to={`/me/assignments/${a.id}`} className="text-amber-800">
          <Icon n="warning" /> ต้องส่งก่อนจบคาบ: <b className="underline">{a.title}</b> ({hm.format(a.dueAt)} น.)
        </Link>
      ))}
    </section>
  )
}

/** ห้องของเราเรียนถึงไหนแล้ว · แตะเพื่อดูทุกหัวข้อ */
function Lessons({ l }: { l: NonNullable<Data['lessons']> }) {
  return (
    <Link to="/me/lessons" className={card} data-testid="home-lessons">
      <span className="flex items-center gap-2">
        <b className="flex-1 text-base">
          <Icon n="books" /> เรียนแล้ว {l.done}/{l.total} หัวข้อ
        </b>
        <span className="font-semibold text-board">
          ดูทั้งหมด <span aria-hidden>›</span>
        </span>
      </span>
      <LessonBar done={l.done} total={l.total} />
      <span className="text-stone-600">{l.next ? <>ต่อไป: {topicName(l.next)}</> : 'เรียนครบทุกหัวข้อแล้ว 🎉'}</span>
    </Link>
  )
}

function Attendance({ a }: { a: Data['attendance'] }) {
  if (!a.days) return null
  const bad = a.pct !== null && a.pct < a.min
  const pct = a.pct ?? 0
  return (
    <section className={card} aria-label="เวลาเรียน">
      <b className="text-base">
        <Icon n="check" /> มาเรียน {a.days - a.absent}/{a.days} ครั้ง ({a.pct}%)
      </b>
      <div className="relative h-2.5 rounded-full bg-stone-200 overflow-hidden" role="img" aria-label={`เวลาเรียน ${a.pct}% เกณฑ์ ${a.min}%`}>
        <span className={`block h-full ${bad ? 'bg-red-600' : 'bg-ok'}`} style={{ width: `${pct}%` }} />
        <span className="absolute -top-1 -bottom-1 w-0.5 bg-red-700" style={{ left: `${a.min}%` }} />
      </div>
      <p className={`text-xs ${bad ? 'text-red-700 font-semibold' : 'text-stone-500'}`}>
        {bad ? `ต่ำกว่า ${a.min}% เสี่ยงติด มส — มาเรียนให้ครบ แล้วคุยกับครูนะ` : a.left > 0 ? `ต้องมาเรียน ≥ ${a.min}% · ขาดได้อีก ${a.left} ครั้งก่อนติด มส` : `ต้องมาเรียน ≥ ${a.min}% · ห้ามขาดเพิ่มแล้ว!`}
        {a.sick + a.leave > 0 && ` · ป่วย/ลา ${a.sick + a.leave} ครั้ง (ไม่นับขาด)`}
      </p>
    </section>
  )
}

function Feedback({ items }: { items: Data['feedback'] }) {
  return (
    <section className={card} aria-label="ครูตอบงานของฉัน">
      <b className="text-base">
        <Icon n="megaphone" /> ครูตอบงานของฉัน
      </b>
      <ul>
        {items.map((f) => (
          <li key={f.assignmentId} className="border-b border-stone-100 last:border-0 py-1">
            <Link to={`/me/assignments/${f.assignmentId}`} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">
                {f.title}
                {f.comment && <i className="text-stone-500"> · “{f.comment}”</i>}
              </span>
              {f.status === 'returned' ? <span className="rounded-full bg-violet-100 text-violet-700 px-2 text-xs font-bold whitespace-nowrap">ส่งแก้</span> : <b className="tabular-nums whitespace-nowrap">{f.score ?? 0}/{f.maxScore}</b>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Remedials({ items }: { items: Data['remedials'] }) {
  return (
    <section className={`${card} border-amber-300 bg-amber-50`} aria-label="งานซ่อมของฉัน">
      <b className="text-base">
        <Icon n="edit" /> งานซ่อมของฉัน
      </b>
      {items.map((r) => (
        <Link key={r.id} to={`/me/remedial/${r.id}`} className="flex items-center gap-2">
          <span className="flex-1 underline font-semibold">{r.title}</span>
          <span className="text-xs">{REMEDIAL_STATUS_LABEL[r.status]}</span>
        </Link>
      ))}
    </section>
  )
}

const monthFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', month: 'short' })
const wdFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short' })
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000)
const inDays = (n: number) => (n <= 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : `อีก ${n} วัน`)
const KIND: Record<UpcomingItem['kind'], { icon: IconName; label: string }> = {
  assignment: { icon: 'task', label: 'งาน' },
  exam: { icon: 'exam', label: 'สอบ' },
  activity: { icon: 'calendar', label: 'กิจกรรม' },
  holiday: { icon: 'calendar', label: 'วันหยุด' },
}
const linkOf = (x: UpcomingItem) => (x.kind === 'assignment' ? `/me/assignments/${x.id}` : '/me/calendar')

/** ปฏิทินแผ่น: เดือน · วันที่ · วัน */
function CalendarTile({ date }: { date: string }) {
  const t = Date.parse(`${date}T00:00:00Z`)
  return (
    <span className="w-[4.5rem] shrink-0 overflow-hidden rounded-xl bg-white text-center text-ink shadow" aria-hidden="true">
      <span className="block bg-amber-400 text-xs font-extrabold py-0.5">{monthFmt.format(t)}</span>
      <span className="block text-3xl font-extrabold leading-tight">{Number(date.slice(8))}</span>
      <span className="block text-[11px] text-stone-500 pb-1">{wdFmt.format(t)}</span>
    </span>
  )
}

/** สอบครั้งหน้า (การ์ดเด่น) + ภายใน 7 วัน / 30 วัน */
function Upcoming({ items, now }: { items: UpcomingItem[]; now: number }) {
  const today = todayBangkok(now)
  if (!items.length) return null
  const hero = items.find((x) => x.kind === 'exam')
  const rest = items.filter((x) => x !== hero)
  const week = rest.filter((x) => daysBetween(today, x.date) < 7)
  const month = rest.filter((x) => daysBetween(today, x.date) >= 7)
  return (
    <>
      {hero && (
        <Link to={linkOf(hero)} className="flex items-center gap-4 rounded-3xl bg-gradient-to-br from-board-2 to-board p-4 text-white shadow-lg shadow-board/30" data-testid="next-exam">
          <CalendarTile date={hero.date} />
          <span className="min-w-0">
            <span className="block text-sm opacity-85">สอบ{inDays(daysBetween(today, hero.date))}</span>
            <b className="text-xl leading-tight line-clamp-2">{hero.title}</b>
            <span className="block text-sm opacity-95">
              {[hero.maxScore !== null && `${hero.maxScore} คะแนน`, hero.detail].filter(Boolean).join(' · ')}
            </span>
          </span>
        </Link>
      )}
      {week.length > 0 && <Group title="ภายใน 7 วัน" items={week} today={today} />}
      {month.length > 0 && <Group title="ภายใน 30 วัน" items={month} today={today} />}
    </>
  )
}

function Group({ title, items, today }: { title: string; items: UpcomingItem[]; today: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="px-1">
        <b className="text-lg">{title}</b>
        <span className="block text-xs text-stone-500">{items.length} รายการ</span>
      </h2>
      {items.map((x) => {
        const n = daysBetween(today, x.date)
        return (
          <Link key={`${x.kind}-${x.id}`} to={linkOf(x)} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm border border-line">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl">
              <Icon n={KIND[x.kind].icon} />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate">{x.title}</b>
              {x.detail && <span className="block truncate text-xs text-stone-500">{x.detail}</span>}
            </span>
            <span className="text-right text-sm">
              <b className="block whitespace-nowrap">{x.maxScore !== null ? `${x.maxScore} คะแนน` : KIND[x.kind].label}</b>
              <span className={`text-xs whitespace-nowrap ${n <= 3 ? 'font-bold text-amber-700' : 'text-stone-500'}`}>{inDays(n)}</span>
            </span>
          </Link>
        )
      })}
    </section>
  )
}
