import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { todayBangkok } from '../../shared/attendance'
import { attendanceSummary, evidenceTotal, makeupStarted, missingEvidence, type MakeupReportItem } from '../../shared/makeupReport'
import { CLOSURE_LABEL } from '../../shared/workload'
import Icon from '../components/Icon'
import MakeupForm from '../components/MakeupForm'
import MakeupPdfButton from '../components/MakeupPdfButton'
import { Button, Card, Chip, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

const addMonths = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7)
const thai = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('th-TH', { ...o, timeZone: 'UTC' })
  return (d: string) => f.format(Date.parse(d))
}
export const shortDay = thai({ weekday: 'short', day: 'numeric', month: 'short' })
const monthLabel = (m: string) => thai({ month: 'long', year: 'numeric' })(`${m}-01`)
const step = 'min-h-11 min-w-11 rounded-xl border-2 border-line bg-white text-lg font-bold'
const link = 'inline-flex min-h-11 items-center rounded-2xl px-4 font-bold'

export function AttendanceLine({ m }: { m: MakeupReportItem }) {
  const a = m.attendance && attendanceSummary(m.attendance)
  if (!a)
    return (
      <Link to={`/teacher/classes/${m.classId}/attendance?date=${m.date}`} className="font-semibold text-board underline">
        ยังไม่ได้เช็กชื่อ แตะเพื่อเช็ก
      </Link>
    )
  return (
    <span data-testid="makeup-attendance">
      มา <b>{a.came}</b> · ลา <b>{a.leave}</b> · ขาด <b>{a.absent}</b> <span className="text-stone-500">จาก {a.total} คน</span>
    </span>
  )
}
export function ModeChip({ m }: { m: MakeupReportItem }) {
  return (
    <Chip tone={m.mode === 'online' ? 'purple' : 'blue'}>
      <Icon n={m.mode === 'online' ? 'laptop' : 'school'} />
      <span className="pl-1">{m.mode === 'online' ? 'ออนไลน์' : 'ออนไซต์'}</span>
    </Chip>
  )
}
/** ชดของวันไหน · ขาดกี่คาบ เหลือกี่คาบ */
export function MissedLines({ m }: { m: MakeupReportItem }) {
  const d = m.missed
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-stone-500">ชดของ</dt>
      <dd>{d ? `${shortDay(d.date)} (${d.note || CLOSURE_LABEL[d.reason]})` : m.forDate ? shortDay(m.forDate) : 'ไม่ได้ผูกกับวันที่ขาด'}</dd>
      <dt className="text-stone-500">สอนชด</dt>
      <dd>
        {shortDay(m.date)} {m.start}–{m.end} · {m.periods} คาบ
      </dd>
      {d && (
        <>
          <dt className="text-stone-500">คาบที่ขาด</dt>
          <dd>
            ขาด {d.closed} · ชดแล้ว {Math.min(d.madeUp, d.closed)} · {d.madeUp >= d.closed ? <b className="text-ok">ครบ</b> : <b className="text-red-700">เหลือ {d.closed - d.madeUp}</b>}
          </dd>
        </>
      )}
      <dt className="text-stone-500">นักเรียน</dt>
      <dd>{makeupStarted(m) || m.attendance ? <AttendanceLine m={m} /> : 'ยังไม่ถึงเวลาสอน'}</dd>
    </dl>
  )
}

/** สรุปสอนชดเชย รายเดือน/ทั้งเทอม: ชดของห้องไหน วันไหน แบบไหน · หลักฐานครบไหม · ทำ PDF ส่งผู้ดูแล */
export default function TeacherMakeups() {
  const handle = useTeacherErrorHandler()
  const [params, setParams] = useSearchParams()
  const term = params.get('term') === '1'
  const q = params.get('month') ?? ''
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(q) ? q : todayBangkok().slice(0, 7)
  const [rows, setRows] = useState<MakeupReportItem[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [tick, setTick] = useState(0)
  const [flash, setFlash] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = useCallback((e: unknown) => setError(handle(e)), [handle])

  useEffect(() => {
    let live = true
    setRows(null)
    api<MakeupReportItem[]>(`/api/teacher/makeup-report${term ? '' : `?month=${month}`}`)
      .then((r) => live && setRows(r))
      .catch((e) => live && fail(e))
    return () => {
      live = false
    }
  }, [term, month, tick, fail])

  const label = term ? 'ทั้งเทอม' : monthLabel(month)
  const taught = rows?.filter((m) => makeupStarted(m)) ?? []
  const periods = (xs: MakeupReportItem[]) => xs.reduce((n, m) => n + m.periods, 0)
  const online = taught.filter((m) => m.mode === 'online')
  const lacking = taught.filter((m) => missingEvidence(m).length)

  return (
    <TeacherLayout>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold">
          <Icon n="undo" /> สรุปสอนชดเชย
        </h1>
        {!adding && (
          <Button type="button" onClick={() => setAdding(true)}>
            + เพิ่มคาบสอนชดเชย
          </Button>
        )}
      </div>
      <ErrorBox message={error} />
      {flash && <p className="rounded-xl bg-board-soft px-3 py-2 text-sm font-semibold text-board">{flash}</p>}
      {adding && (
        <MakeupForm
          onCancel={() => setAdding(false)}
          onDone={(msg) => {
            setAdding(false)
            setError(null)
            setFlash(msg)
            setTick((n) => n + 1)
          }}
          onError={fail}
        />
      )}
      <Card className="flex flex-col gap-3 p-4" data-testid="makeup-totals">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-extrabold">{label}</h2>
          {!term && (
            <>
              <button type="button" aria-label="เดือนก่อน" className={step} onClick={() => setParams({ month: addMonths(month, -1) }, { replace: true })}>
                ‹
              </button>
              <button type="button" aria-label="เดือนถัดไป" className={step} onClick={() => setParams({ month: addMonths(month, 1) }, { replace: true })}>
                ›
              </button>
            </>
          )}
          <button type="button" className={`${step} px-3 text-sm`} onClick={() => setParams(term ? {} : { term: '1' }, { replace: true })}>
            {term ? 'ดูรายเดือน' : 'ดูทั้งเทอม'}
          </button>
        </div>
        {!rows && <Loading />}
        {rows && !rows.length && <p className="text-sm text-stone-500">{term ? 'เทอมนี้' : 'เดือนนี้'}ยังไม่มีการสอนชดเชย</p>}
        {rows && rows.length > 0 && (
          <>
            <p>
              สอนชดแล้ว <b>{taught.length} ครั้ง</b> รวม <b>{periods(taught)} คาบ</b> (ออนไลน์ {periods(online)} · ออนไซต์ {periods(taught) - periods(online)})
              {rows.length > taught.length && ` · นัดไว้อีก ${rows.length - taught.length} ครั้ง`}
            </p>
            {lacking.length > 0 && <p className="text-sm font-semibold text-amber-800">หลักฐานยังไม่ครบ {lacking.length} ครั้ง</p>}
            {taught.length > 0 && <MakeupPdfButton items={taught} title={label} fileName={`สรุปสอนชดเชย-${term ? 'ทั้งเทอม' : month}.pdf`} label={`สร้าง PDF ${label}`} />}
          </>
        )}
      </Card>
      <ul className="grid items-start gap-3 lg:grid-cols-2" data-testid="makeup-report">
        {rows && [...rows].reverse().map((m) => {
          const started = makeupStarted(m)
          const missing = missingEvidence(m)
          const total = evidenceTotal(m.mode)
          return (
            <li key={m.id} data-testid="makeup-item">
              <Card className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="mr-auto font-extrabold">{m.className}</h3>
                  <ModeChip m={m} />
                </div>
                <MissedLines m={m} />
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <span className="mr-auto text-sm">
                    {!started ? (
                      'นัดไว้'
                    ) : missing.length ? (
                      <b className="text-amber-800">
                        หลักฐาน {total - missing.length}/{total}
                      </b>
                    ) : (
                      <b className="text-ok">✓ หลักฐานครบ</b>
                    )}
                  </span>
                  <Link to={`/teacher/makeups/${m.id}`} aria-label={`หลักฐาน ${m.className} ${shortDay(m.date)}`} className={`${link} ${started && missing.length ? 'bg-board text-white' : 'border-2 border-line bg-white'}`}>
                    {started && missing.length ? 'แนบหลักฐาน' : 'ดูและทำ PDF'}
                  </Link>
                </div>
              </Card>
            </li>
          )
        })}
      </ul>
    </TeacherLayout>
  )
}
