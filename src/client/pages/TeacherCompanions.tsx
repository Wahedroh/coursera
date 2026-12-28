import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { todayBangkok } from '../../shared/attendance'
import { companionText, type Companion, type CompanionMonth } from '../../shared/companions'
import CompanionDay, { CompanionForm } from '../components/CompanionDay'
import Icon from '../components/Icon'
import { Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const addMonths = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7)
const thai = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('th-TH', { ...o, timeZone: 'UTC' })
  return (d: string) => f.format(Date.parse(d))
}
const dayLabel = thai({ weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = thai({ weekday: 'short', day: 'numeric', month: 'short' })
const monthLabel = (m: string) => thai({ month: 'long', year: 'numeric' })(`${m}-01`)
const baht = (n: number) => n.toLocaleString('th-TH')
const step = 'min-h-11 min-w-11 rounded-xl border-2 border-line bg-white text-lg font-bold'

/** ครูร่วมเดินทาง: บันทึกรายวันว่าใครไปด้วยที่ไหน · สรุปรายเดือน กี่ครั้ง ที่ไหน กี่บาท */
export default function TeacherCompanions() {
  const handle = useTeacherErrorHandler()
  const today = todayBangkok()
  const [date, setDate] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [rows, setRows] = useState<CompanionMonth[] | null>(null)
  const [people, setPeople] = useState<Companion[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [copied, setCopied] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = useCallback((e: unknown) => setError(handle(e)), [handle])
  const changed = useCallback(() => {
    setError(null)
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let live = true
    setCopied(null)
    api<CompanionMonth[]>(`/api/teacher/companions/month?month=${month}`)
      .then((r) => live && setRows(r))
      .catch((e) => live && fail(e))
    return () => {
      live = false
    }
  }, [month, tick, fail])
  useEffect(() => void api<Companion[]>('/api/teacher/companions').then(setPeople).catch(fail), [tick, fail])

  /** เลือกวันที่จะบันทึก · สรุปเลื่อนไปเดือนเดียวกัน */
  function pickDate(d: string) {
    setDate(d)
    pickMonth(d.slice(0, 7))
  }
  function pickMonth(m: string) {
    if (m === month) return
    setRows(null)
    setMonth(m)
  }
  async function copy(c: CompanionMonth) {
    try {
      await navigator.clipboard.writeText(companionText(c, monthLabel(month)))
      setCopied(c.id)
    } catch {
      setError('คัดลอกไม่ได้ ลองกดอีกครั้ง')
    }
  }
  async function remove(c: Companion) {
    if (!window.confirm(`เอา “${c.name}” ออกจากรายชื่อ? ที่บันทึกไว้แล้วยังอยู่ในสรุปรายเดือน`)) return
    try {
      await api(`/api/teacher/companions/${c.id}`, { method: 'DELETE' })
      changed()
    } catch (e) {
      fail(e)
    }
  }
  const total = rows?.reduce((n, r) => ({ count: n.count + r.count, amount: n.amount + r.amount }), { count: 0, amount: 0 })

  return (
    <TeacherLayout>
      <div>
        <h1 className="text-2xl font-extrabold">
          <Icon n="car" /> ครูร่วมเดินทาง
        </h1>
        <p className="text-sm text-stone-500">วันไหนมีครูไปด้วย แตะชื่อไว้ สิ้นเดือนดูสรุปได้เลย</p>
      </div>
      <ErrorBox message={error} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="วันก่อน" className={step} onClick={() => pickDate(addDays(date, -1))}>
              ‹
            </button>
            <input type="date" aria-label="วันที่เดินทาง" className="min-h-11 rounded-xl border-2 border-line bg-white px-2" value={date} onChange={(e) => e.target.value && pickDate(e.target.value)} />
            <button type="button" aria-label="วันถัดไป" className={step} onClick={() => pickDate(addDays(date, 1))}>
              ›
            </button>
            {date !== today && (
              <button type="button" className="text-sm text-board underline" onClick={() => pickDate(today)}>
                วันนี้
              </button>
            )}
          </div>
          <h2 className="text-lg font-extrabold">{dayLabel(date)}</h2>
          <CompanionDay date={date} refresh={tick} onChanged={changed} onError={fail} />
        </Card>

        <Card className="flex flex-col gap-3 p-4" data-testid="companion-month">
          <div className="flex items-center gap-2">
            <h2 className="mr-auto text-lg font-extrabold">{monthLabel(month)}</h2>
            <button type="button" aria-label="เดือนก่อน" className={step} onClick={() => pickMonth(addMonths(month, -1))}>
              ‹
            </button>
            <button type="button" aria-label="เดือนถัดไป" className={step} onClick={() => pickMonth(addMonths(month, 1))}>
              ›
            </button>
          </div>
          {!rows && <Loading />}
          {rows && !rows.length && <p className="text-sm text-stone-500">เดือนนี้ยังไม่มีครูร่วมเดินทาง</p>}
          {rows?.map((r) => (
            <section key={r.id} className="flex flex-col gap-2 border-t border-line pt-3" data-testid="companion-row">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="mr-auto font-extrabold">{r.name}</h3>
                <span className="text-sm">{r.count} ครั้ง</span>
                <b className="tabular-nums">{baht(r.amount)} บาท</b>
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {r.places.map((p) => (
                  <li key={p.name} className="rounded-full bg-board-soft px-3 py-0.5 text-sm">
                    {p.name} <b className="tabular-nums">{p.count}</b>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col items-start gap-2">
                <details className="w-full text-sm">
                  <summary className="cursor-pointer py-2 font-semibold">ดูรายวัน ({r.days.length} วัน)</summary>
                  <ul>
                    {r.days.map((d) => (
                      <li key={d.date} className="flex items-baseline gap-2 border-t border-line">
                        <button type="button" className="min-h-11 w-24 shrink-0 text-left font-semibold text-board underline" onClick={() => (pickDate(d.date), window.scrollTo({ top: 0, behavior: 'smooth' }))}>
                          {shortDay(d.date)}
                        </button>
                        <span className="min-w-0 flex-1 break-words">{d.places.join(', ')}</span>
                        <span className="tabular-nums">{baht(d.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
                <button type="button" aria-label={`คัดลอกสรุปของ ${r.name}`} className="min-h-11 rounded-xl border-2 border-line bg-white px-3 text-sm font-bold" onClick={() => void copy(r)}>
                  {copied === r.id ? '✓ คัดลอกแล้ว' : 'คัดลอกสรุป'}
                </button>
              </div>
            </section>
          ))}
          {rows && rows.length > 1 && total && (
            <p className="flex justify-between border-t-2 border-line pt-2 font-extrabold" data-testid="companion-total">
              <span>รวม {total.count} ครั้ง</span>
              <span className="tabular-nums">{baht(total.amount)} บาท</span>
            </p>
          )}
        </Card>

        {people.length > 0 && (
          <Card className="p-4">
            <details>
              <summary className="cursor-pointer font-bold">รายชื่อครูและค่าเดินทาง</summary>
              <ul className="mt-2 flex flex-col">
                {people.map((c) => (
                  <li key={c.id} className="border-t border-line py-2">
                    {editing === c.id ? (
                      <CompanionForm
                        companion={c}
                        onCancel={() => setEditing(null)}
                        onDone={() => {
                          setEditing(null)
                          changed()
                        }}
                        onError={fail}
                      />
                    ) : (
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="mr-auto">
                          <b>{c.name}</b> · {baht(c.rate)} บาท
                        </span>
                        <button type="button" aria-label={`แก้ไข ${c.name}`} className="min-h-11 underline" onClick={() => setEditing(c.id)}>
                          แก้ไข
                        </button>
                        <button type="button" aria-label={`เอา ${c.name} ออก`} className="min-h-11 text-rose-700 underline" onClick={() => void remove(c)}>
                          เอาออก
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </Card>
        )}
      </div>
    </TeacherLayout>
  )
}
