import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { summarySchools, summaryWeek, weekOf, weeklySummaryText, type WorkloadRange } from '../../shared/workload'
import { Button, Card } from '../ui'
import { makeupStarted, missingEvidence, type MakeupReportItem } from '../../shared/makeupReport'
import Icon from './Icon'
import MakeupPdfButton from './MakeupPdfButton'

const NAME_KEY = 'weeklySummaryName'
/** จำโรงเรียนที่ครูเอาออก (โรงเรียนใหม่จึงถูกเลือกไว้ก่อน) */
const EXCLUDE_KEY = 'weeklySummaryExclude'
const todayStr = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const label = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const fmt = (d: string) => label.format(Date.parse(`${d}T00:00:00Z`))
const longDay = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const load = (k: string) => {
  try {
    return localStorage.getItem(k) ?? ''
  } catch {
    return ''
  }
}

/** สรุปรายสัปดาห์ (เสาร์–ศุกร์) แบบที่ครูส่งทุกสัปดาห์ · แก้ข้อความได้ก่อนคัดลอก */
export default function WeeklySummary() {
  const [week, setWeek] = useState(() => summaryWeek(todayStr()))
  const [name, setName] = useState(() => load(NAME_KEY))
  const [excluded, setExcluded] = useState<string[]>(() => {
    try {
      const v: unknown = JSON.parse(load(EXCLUDE_KEY) || '[]')
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const [range, setRange] = useState<WorkloadRange | null>(null)
  const [makeups, setMakeups] = useState<MakeupReportItem[] | null>(null)
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setRange(null)
    setMakeups(null)
    api<WorkloadRange>(`/api/teacher/workload?from=${week.from}&to=${week.to}`)
      .then((r) => live && setRange(r))
      .catch((e) => live && setError((e as Error).message))
    api<MakeupReportItem[]>(`/api/teacher/makeup-report?from=${week.from}&to=${week.to}`)
      .then((r) => live && setMakeups(r))
      .catch((e) => live && setError((e as Error).message))
    return () => {
      live = false
    }
  }, [week])
  // ข้อความใหม่ทุกครั้งที่เปลี่ยนสัปดาห์/ชื่อ (แก้ในกล่องได้ก่อนคัดลอก)
  const schools = range ? summarySchools(range.days) : []
  useEffect(() => {
    if (range) setText(weeklySummaryText(range.days, name, new Set(summarySchools(range.days).filter((n) => !excluded.includes(n)))))
    setCopied(false)
  }, [range, name, excluded])

  function toggleSchool(school: string, on: boolean) {
    const next = on ? excluded.filter((x) => x !== school) : [...excluded, school]
    setExcluded(next)
    try {
      localStorage.setItem(EXCLUDE_KEY, JSON.stringify(next))
    } catch {
      // ไม่จำก็ได้
    }
  }

  function changeName(v: string) {
    setName(v)
    try {
      localStorage.setItem(NAME_KEY, v)
    } catch {
      // ไม่จำก็ได้
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setError('คัดลอกไม่ได้ — กดค้างในกล่องข้อความแล้วเลือก "คัดลอก" แทน')
    }
  }
  // PDF สอนชดเชยของสัปดาห์นี้: เฉพาะโรงเรียนที่ติ๊ก และคาบที่ถึงเวลาสอนแล้ว
  const mine = makeups?.filter((m) => !excluded.includes(m.schoolName)) ?? []
  const taught = mine.filter((m) => makeupStarted(m))
  const lacking = taught.filter((m) => missingEvidence(m).length).length
  const move = (n: number) => setWeek(weekOf(shift(week.from, n * 7)))

  return (
    <Card className="p-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto">
          <Icon n="clipboard" /> สรุปรายสัปดาห์ (ส.–ศ.)
        </b>
        <button type="button" onClick={() => move(-1)} aria-label="สัปดาห์ก่อน" className="rounded-lg border-2 border-line bg-white px-2">
          ◀
        </button>
        <span className="text-sm font-semibold" data-testid="summary-week">
          {fmt(week.from)} – {fmt(week.to)}
        </span>
        <button type="button" onClick={() => move(1)} aria-label="สัปดาห์ถัดไป" className="rounded-lg border-2 border-line bg-white px-2">
          ▶
        </button>
      </div>
      <label className="text-xs font-semibold text-stone-600">
        ชื่อครู (บรรทัดแรก)
        <input className="block w-full rounded-lg border-2 border-line bg-white px-2 py-1 text-sm" value={name} maxLength={60} onChange={(e) => changeName(e.target.value)} placeholder="เช่น อับดุลวาเหตุ" />
      </label>
      {schools.length > 1 && (
        <fieldset className="flex flex-wrap items-center gap-2 text-sm" aria-label="โรงเรียนที่จะคัดลอก">
          <span className="text-xs font-semibold text-stone-600">โรงเรียนที่ใส่ในสรุป</span>
          {schools.map((n) => {
            const on = !excluded.includes(n)
            return (
              <label key={n} className={`flex items-center gap-1 rounded-full border-2 px-3 py-0.5 cursor-pointer ${on ? 'border-board bg-board-soft text-board font-semibold' : 'border-line bg-white text-stone-500'}`}>
                <input type="checkbox" checked={on} onChange={(e) => toggleSchool(n, e.target.checked)} aria-label={`คัดลอก ${n}`} />
                {n}
              </label>
            )
          })}
        </fieldset>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <textarea aria-label="ข้อความสรุปรายสัปดาห์" className="min-h-48 rounded-xl border-2 border-line bg-stone-50 p-3 text-sm leading-relaxed" value={range ? text : 'กำลังโหลด…'} onChange={(e) => (setText(e.target.value), setCopied(false))} rows={12} />
      <div className="flex items-center gap-2">
        <Button onClick={() => void copy()} disabled={!range || !text.trim()}>
          {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกสรุปรายสัปดาห์'}
        </Button>
        <span className="text-xs text-stone-500">คิดจากตารางสอน · วันที่ปิดไม่นับ · สอนชดเชยแยกบรรทัด · แก้ข้อความได้ก่อนคัดลอก</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3" data-testid="weekly-makeup-pdf">
        <MakeupPdfButton
          key={`${week.from}|${name}|${excluded.join('|')}`}
          items={taught}
          title={`${fmt(week.from)} – ${longDay.format(Date.parse(week.to))}`}
          fileName={`สรุปสอนชดเชย-${week.from}-ถึง-${week.to}.pdf`}
          label="PDF สรุปสอนชดเชย"
        />
        <span className="text-sm text-stone-600">
          {!makeups ? 'กำลังโหลด…' : !taught.length ? 'สัปดาห์นี้ยังไม่มีคาบที่สอนชดแล้ว' : `สอนชด ${taught.length} ครั้ง รวม ${taught.reduce((n, m) => n + m.periods, 0)} คาบ`}
          {mine.length > taught.length && ` (นัดไว้อีก ${mine.length - taught.length} ครั้ง)`}
          {lacking > 0 && <b className="text-amber-800"> หลักฐานยังไม่ครบ {lacking} ครั้ง</b>}
        </span>
        <Link to="/teacher/makeups" className="text-sm text-board underline">
          แนบหลักฐาน
        </Link>
      </div>
    </Card>
  )
}
