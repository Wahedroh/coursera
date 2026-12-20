import { EXP_RULES } from '../../shared/points'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { FaceImg, useClassFaces } from '../components/FaceImg'
import { api } from '../api'
import { ATTENDANCE_STATUSES, STATUS_LABEL, todayBangkok, type AttendanceDay, type AttendanceRange, type AttendanceStatus } from '../../shared/attendance'
import { exportAttendance } from '../lib/excel'
import { Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'
import { OFFLINE_DAY_ID, cachedDay, enqueue, flushQueue, isNetworkError, offlineDay, queued, rememberDay } from '../lib/offlineAttendance'

const TONE: Record<AttendanceStatus, string> = {
  present: 'bg-board text-white',
  late: 'bg-amber-400 text-amber-950',
  sick: 'bg-blue-500 text-white',
  leave: 'bg-violet-500 text-white',
  absent: 'bg-red-500 text-white',
}
const input = 'border-2 border-line rounded-xl px-3 py-1.5 bg-white'

export default function TeacherAttendance() {
  const { id = '' } = useParams()
  const faces = useClassFaces(id)
  const [search, setSearch] = useSearchParams()
  const date = search.get('date') ?? todayBangkok()
  const handle = useTeacherErrorHandler()
  const [data, setData] = useState<AttendanceDay | null>(null)
  const [className, setClassName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [from, setFrom] = useState(date.slice(0, 8) + '01')
  const [to, setTo] = useState(date)
  // เปลี่ยนวันที่ด้านบน → ช่วงส่งออกตามเป็นต้นเดือนถึงวันนั้น
  useEffect(() => {
    setFrom(date.slice(0, 8) + '01')
    setTo(date)
  }, [date])

  const [offline, setOffline] = useState(false)
  const [pending, setPending] = useState(() => queued(id).length)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)

  const load = useCallback(() => {
    setData(null)
    setError(null)
    api<AttendanceDay>(`/api/teacher/classes/${id}/attendance?date=${date}`)
      .then((d) => {
        setOffline(false)
        rememberDay(id, date, d)
        setData(d)
      })
      .catch((e) => {
        if (!isNetworkError(e)) return setError(handle(e))
        // ออฟไลน์: ใช้ผลล่าสุดที่จำไว้ (ถ้ามีวันที่เริ่มแบบออฟไลน์ค้างอยู่ก็ใช้อันนั้น)
        setOffline(true)
        setData(cachedDay(id, date) ?? { day: null, records: [] })
      })
  }, [id, date, handle])

  const sync = useCallback(async () => {
    if (!queued().length) return
    const r = await flushQueue()
    setPending(queued(id).length)
    if (r.offline) return setOffline(true)
    if (r.sent || r.dropped) setSyncMsg(`ส่งเช็กชื่อที่ค้างไว้แล้ว ${r.sent} รายการ${r.dropped ? ` · ส่งไม่ได้ ${r.dropped} รายการ` : ''}`)
    load()
  }, [id, load])
  // เปิดหน้า: ส่งของค้างก่อนแล้วค่อยโหลด · กลับมาออนไลน์: ส่งอัตโนมัติ
  useEffect(() => {
    if (queued().length) void sync()
    else load()
  }, [load, sync])
  useEffect(() => {
    const on = () => void sync()
    window.addEventListener('online', on)
    return () => window.removeEventListener('online', on)
  }, [sync])
  useEffect(() => {
    api<{ class: { name: string } }>(`/api/teacher/classes/${id}/students`).then((d) => setClassName(d.class.name)).catch(() => {})
  }, [id])

  async function setStatus(studentId: string, status: AttendanceStatus) {
    const day = data?.day
    if (!data || !day) return
    const next: AttendanceDay = { ...data, records: data.records.map((r) => (r.studentId === studentId ? { ...r, status, source: 'teacher' as const } : r)) }
    setData(next)
    rememberDay(id, date, next)
    const keep = () => {
      enqueue({ classId: id, date, studentId, status })
      setPending(queued(id).length)
      setOffline(true)
    }
    if (day.id === OFFLINE_DAY_ID) return keep()
    try {
      await api(`/api/teacher/attendance/${day.id}/records/${studentId}`, { method: 'PUT', body: { status } })
    } catch (e) {
      if (isNetworkError(e)) return keep()
      setError(handle(e))
      load()
    }
  }

  async function startDay() {
    try {
      const d = await api<AttendanceDay>(`/api/teacher/classes/${id}/attendance`, { method: 'POST', body: { date } })
      rememberDay(id, date, d)
      setData(d)
    } catch (e) {
      if (!isNetworkError(e)) return setError(handle(e))
      const d = offlineDay(id, date)
      if (!d) return setError('ออฟไลน์อยู่ และเครื่องนี้ยังไม่เคยเปิดเช็กชื่อห้องนี้ตอนมีเน็ต — เปิดหน้านี้ตอนมีเน็ตสักครั้งเพื่อจำรายชื่อไว้')
      enqueue({ classId: id, date, studentId: null, status: null })
      rememberDay(id, date, d)
      setPending(queued(id).length)
      setOffline(true)
      setData(d)
    }
  }

  async function exportRange() {
    try {
      const r = await api<AttendanceRange>(`/api/teacher/classes/${id}/attendance-range?from=${from}&to=${to}`)
      await exportAttendance(r, className, from, to)
    } catch (e) {
      setError(handle(e))
    }
  }

  const counts = Object.fromEntries(ATTENDANCE_STATUSES.map((s) => [s, data?.records.filter((r) => r.status === s).length ?? 0]))

  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
        ← {className || 'หน้าห้อง'}
      </Link>
      <div className="flex flex-wrap justify-between items-end gap-2">
        <div>
          <h1 className="text-2xl font-extrabold">เช็กชื่อ</h1>
          <label className="text-sm text-stone-500 flex items-center gap-2 mt-1">
            วันที่
            <input type="date" className={input} value={date} onChange={(e) => e.target.value && setSearch({ date: e.target.value })} />
          </label>
        </div>
        {data?.day && data.day.id !== OFFLINE_DAY_ID && !offline && (
          <Link to={`/teacher/attendance/${data.day.id}/qr`} className="rounded-2xl bg-amber-400 text-amber-950 px-4 py-2 font-bold">
            เปิด QR ให้นักเรียนเช็กอินเอง
          </Link>
        )}
      </div>
      <ErrorBox message={error} />
      {(offline || pending > 0) && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm flex flex-wrap items-center gap-2" data-testid="offline-banner" role="status">
          <span>
            {offline ? 'ออฟไลน์อยู่ — แตะเช็กชื่อต่อได้ ระบบเก็บไว้ในเครื่อง' : 'มีเช็กชื่อที่ยังไม่ได้ส่ง'}
            {pending > 0 && <b> · รอส่ง {pending} รายการ</b>}
          </span>
          <button type="button" className="ml-auto rounded-lg bg-amber-400 text-amber-950 px-3 py-1 font-bold" onClick={() => void sync().then(() => !queued().length && load())}>
            ส่งตอนนี้
          </button>
        </div>
      )}
      {syncMsg && (
        <p className="text-sm text-board" role="status">
          ✓ {syncMsg}
        </p>
      )}
      <div className="grid grid-cols-5 gap-2">
        {ATTENDANCE_STATUSES.map((s) => (
          <Card key={s} className="p-2 text-center">
            <div className="text-xs text-stone-500">{STATUS_LABEL[s]}</div>
            <div className="text-2xl font-extrabold">{counts[s]}</div>
          </Card>
        ))}
      </div>
      {!data && !error && <Loading />}
      {data && !data.day && (
        <Card className="p-6 flex flex-col items-center gap-3 text-center">
          <p className="text-stone-500">ยังไม่ได้เช็กชื่อวันนี้</p>
          {date > todayBangkok() ? (
            <p className="text-sm text-stone-400">เช็กชื่อล่วงหน้าไม่ได้</p>
          ) : (
            <button type="button" onClick={startDay} className="rounded-2xl bg-board text-white px-5 py-2 font-bold">
              เริ่มเช็กชื่อวันนี้
            </button>
          )}
        </Card>
      )}
      {data?.day && (
        <Card className="p-2 divide-y divide-stone-100">
          {data.records.map((r, i) => (
            <div key={r.studentId} className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
              <span className="text-sm flex items-center gap-2">
                <span className="text-stone-400 inline-block w-5">{i + 1}</span>
                <FaceImg k={faces.get(r.studentId)} name={r.firstName} size={36} />
                <span>
                {r.firstName} {r.lastName}
                {r.source === 'self' && <span className="ml-1 text-xs text-board">· เช็กอินเอง</span>}
                </span>
              </span>
              <span className="flex gap-1">
                {ATTENDANCE_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-label={`${r.firstName} ${r.lastName} ${STATUS_LABEL[s]}`}
                    aria-pressed={r.status === s}
                    onClick={() => setStatus(r.studentId, s)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${r.status === s ? TONE[s] : 'bg-stone-100 text-stone-500'}`}
                  >
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </Card>
      )}
      {data?.day && data.day.id !== OFFLINE_DAY_ID && !offline && <DayBonus dayId={data.day.id} present={counts.present} late={counts.late} onError={(e) => setError(handle(e))} />}
      <Card className="p-3 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          ตั้งแต่
          <input type="date" className={`${input} block`} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          ถึง
          <input type="date" className={`${input} block`} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button type="button" onClick={exportRange} className="rounded-xl border-2 border-line bg-white px-3 py-1.5 font-bold">
          <Icon n="download" /> Excel เช็กชื่อ
        </button>
      </Card>
      <p className="text-xs text-stone-500">ทุกคนเริ่มต้นเป็น "มา" แตะเพื่อเปลี่ยน · บันทึกอัตโนมัติ · มาหรือสายได้ +{EXP_RULES.attendance} EXP</p>
    </TeacherLayout>
  )
}

type Bonus = { itemId: string | null; points: number; includeLate: boolean; count: number }
/** คะแนนพิเศษ (คะแนนเก็บ) ให้ทั้งห้อง: คนที่มาวันนี้ได้เต็ม คนอื่นได้ 0 · เป็นรายการในสมุดคะแนน */
function DayBonus({ dayId, present, late, onError }: { dayId: string; present: number; late: number; onError: (e: unknown) => void }) {
  const [b, setB] = useState<Bonus | null>(null)
  const [points, setPoints] = useState(1)
  const [includeLate, setIncludeLate] = useState(true)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    api<Bonus>(`/api/teacher/attendance/${dayId}/bonus`)
      .then((x) => {
        if (!live) return
        setB(x)
        if (x.itemId) {
          setPoints(x.points)
          setIncludeLate(x.includeLate)
        }
      })
      .catch(onError)
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayId])
  async function give() {
    setBusy(true)
    try {
      const r = await api<{ itemId: string; count: number }>(`/api/teacher/attendance/${dayId}/bonus`, { method: 'PUT', body: { points, includeLate } })
      setB({ itemId: r.itemId, points, includeLate, count: r.count })
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }
  async function cancel() {
    if (!window.confirm('ยกเลิกคะแนนพิเศษของวันนี้? (ลบรายการนี้ออกจากสมุดคะแนน)')) return
    setBusy(true)
    try {
      await api(`/api/teacher/attendance/${dayId}/bonus`, { method: 'DELETE' })
      setB({ itemId: null, points: 0, includeLate, count: 0 })
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }
  if (!b) return null
  const willGet = present + (includeLate ? late : 0)
  return (
    <div data-testid="day-bonus">
      <Card className="p-3 flex flex-col gap-2 bg-amber-50 border-amber-200">
        <b>⭐ คะแนนพิเศษสำหรับคนที่มาวันนี้ (คะแนนเก็บ)</b>
        {b.itemId ? (
          <p className="text-sm">
            ให้แล้ว <b>{b.count} คน</b> คนละ <b>{b.points}</b> คะแนน ·{' '}
            <Link to={`/teacher/score-items/${b.itemId}`} className="font-semibold text-board underline">
              ดูในสมุดคะแนน
            </Link>
          </p>
        ) : (
          <p className="text-xs text-stone-600">สร้างรายการ “คะแนนพิเศษ มาเรียน (วันที่)” ในสมุดคะแนน · มา{includeLate ? '/สาย' : ''} ได้เต็ม · ขาด/ลา/ป่วย ได้ 0 · นับรวมในคะแนนเก็บและเกรด</p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>คนละ</span>
          {[1, 2, 3, 5].map((n) => (
            <button key={n} type="button" aria-pressed={points === n} onClick={() => setPoints(n)} className={`h-8 w-8 rounded-full border-2 font-bold ${points === n ? 'border-board bg-board text-white' : 'border-line bg-white'}`}>
              {n}
            </button>
          ))}
          <span>คะแนน</span>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={includeLate} onChange={(e) => setIncludeLate(e.target.checked)} /> รวมคนมาสาย
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || willGet === 0} onClick={() => void give()} className="rounded-xl bg-amber-400 px-4 py-1.5 font-bold text-amber-950 disabled:opacity-50">
            {b.itemId ? `อัปเดตตามเช็กชื่อล่าสุด (${willGet} คน)` : `ให้คะแนนพิเศษ ${willGet} คน`}
          </button>
          {b.itemId && (
            <button type="button" disabled={busy} onClick={() => void cancel()} className="rounded-xl border-2 border-line bg-white px-3 py-1.5 text-sm font-semibold">
              ยกเลิก
            </button>
          )}
        </div>
      </Card>
    </div>
  )
}
