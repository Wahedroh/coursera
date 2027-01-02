import { useEffect, useState } from 'react'
import { api } from '../api'
import { addMinutes, makeupPeriods, missedLeft, type MissedDay } from '../../shared/makeupReport'
import { CLOSURE_LABEL, MAX_LINKS } from '../../shared/workload'
import { Button, Loading } from '../ui'
import Icon from './Icon'

const input = 'min-h-11 border-2 border-line rounded-lg px-2 py-1.5 bg-white text-sm'
const todayStr = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10)
const dayFmt = new Intl.DateTimeFormat('th-TH', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const day = (d: string) => dayFmt.format(Date.parse(d))
const dayKey = (m: Pick<MissedDay, 'closureId' | 'date'>) => `${m.closureId}|${m.date}`

/**
 * นัด/บันทึกคาบสอนชดเชย: เลือกวันที่ขาดสอนก่อน → ห้อง → เวลา
 * ชดน้อยกว่าที่ขาดได้ แต่เกินไม่ได้ (เซิร์ฟเวอร์ตรวจซ้ำ) · preset = เปิดจากวันที่ปิดในหน้าเส้นทาง
 */
export default function MakeupForm({
  preset,
  onCancel,
  onDone,
  onError,
}: {
  preset?: { closureId: string; date: string; classIds: string[] }
  onCancel: () => void
  onDone: (msg: string) => void
  onError: (e: unknown) => void
}) {
  const [all, setAll] = useState<MissedDay[] | null>(null)
  const [schoolId, setSchoolId] = useState('')
  const [key, setKey] = useState(preset ? dayKey(preset) : '')
  const [picked, setPicked] = useState<string[]>([])
  const [mode, setMode] = useState<'onsite' | 'online'>('onsite')
  const [date, setDate] = useState(preset && nextDay(preset.date) > todayStr() ? nextDay(preset.date) : todayStr())
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('')
  const [manual, setManual] = useState('')
  const [meets, setMeets] = useState([''])
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(!!preset)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<MissedDay[]>('/api/teacher/makeup-report/missed')
      .then((rows) => {
        // เปิดจากวันที่ปิดโดยตรง: ให้ชดได้แม้ตั้งไว้ว่า "ไม่ต้องชดเชย"
        const open = rows.filter((m) => missedLeft(m) > 0 && (m.needed || (preset && dayKey(m) === dayKey(preset))))
        setAll(open)
        if (preset) {
          const mine = open.filter((m) => dayKey(m) === dayKey(preset) && preset.classIds.includes(m.classId))
          setSchoolId(mine[0]?.schoolId ?? '')
          setPicked(mine.map((m) => m.classId))
        } else setSchoolId(open[0]?.schoolId ?? '')
      })
      .catch(onError)
    // preset ไม่เปลี่ยนระหว่างเปิดฟอร์ม
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!all) return <Loading />

  const schools = [...new Map(all.map((m) => [m.schoolId, m.schoolName]))]
  const days = [...new Map(all.filter((m) => m.schoolId === schoolId).map((m) => [dayKey(m), m])).values()]
  const rooms = all.filter((m) => m.schoolId === schoolId && dayKey(m) === key)
  const chosen = rooms.filter((m) => picked.includes(m.classId))
  const left = Math.min(...chosen.map(missedLeft))
  // ยังไม่ได้ตั้งเวลาจบ: เสนอเท่าที่ขาด
  const until = end || (chosen.length ? addMinutes(start, Math.round(left * Math.min(...chosen.map((m) => m.minutesPerPeriod)))) : '')
  const count = (m: MissedDay) => (manual ? Number(manual) : makeupPeriods({ start, end: until }, m.minutesPerPeriod))
  const timeOk = !!until && start < until
  const over = timeOk ? chosen.find((m) => count(m) > missedLeft(m)) : undefined
  const past = date < todayStr()

  function pickDay(k: string) {
    setKey(k)
    const same = all!.filter((m) => m.schoolId === schoolId && dayKey(m) === k)
    setPicked(same.length === 1 ? [same[0].classId] : [])
    setEnd('')
    setManual('')
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/api/teacher/makeups', {
        body: { closureId: rooms[0].closureId, classIds: picked, date, start, end: until, mode, meetUrls: mode === 'online' ? meets.map((u) => u.trim()).filter(Boolean) : [], notifyStudents: notify && !past, forDate: rooms[0].date, note, periods: manual ? Number(manual) : null },
      })
      onDone(`${past ? 'บันทึก' : 'นัด'}สอนชดเชย${mode === 'online' ? 'ออนไลน์' : ''} ${day(date)} ${start}–${until} แล้ว`)
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!all.length)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-line bg-white p-3 text-sm" data-testid="makeup-form">
        <p className="mr-auto">ไม่มีคาบที่ขาดสอนค้างอยู่ ถ้าเพิ่งขาดสอน ให้บันทึก “ปิดโรงเรียน” หรือ “ลา” ของวันนั้นในหน้าเส้นทางก่อน</p>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ปิด
        </Button>
      </div>
    )
  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-2xl border-2 border-blue-300 bg-white p-3 text-sm" data-testid="makeup-form">
      <div className="grid gap-2 sm:grid-cols-[auto_1fr]">
        <label className="flex flex-col gap-1 font-semibold">
          โรงเรียน
          <select
            aria-label="โรงเรียนของคาบชดเชย"
            className={input}
            value={schoolId}
            onChange={(e) => {
              setSchoolId(e.target.value)
              setKey('')
              setPicked([])
            }}
          >
            {schools.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 font-semibold">
          ชดของวันที่ขาดสอน
          <select aria-label="ชดของวันที่ขาดสอน" className={`${input} w-full min-w-0`} value={days.some((d) => dayKey(d) === key) ? key : ''} onChange={(e) => pickDay(e.target.value)} required>
            <option value="">เลือกวันที่ขาด</option>
            {days.map((m) => (
              <option key={dayKey(m)} value={dayKey(m)}>
                {day(m.date)} · {m.note || CLOSURE_LABEL[m.reason]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {preset && key === dayKey(preset) && !rooms.length && <p className="rounded-xl bg-board-soft px-3 py-2 font-semibold text-board">วันที่ {day(preset.date)} ชดครบแล้ว เลือกวันอื่นที่ยังขาดได้</p>}
      {rooms.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ห้องที่ชด">
          {rooms.map((m) => (
            <label key={m.classId} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border-2 px-3 ${picked.includes(m.classId) ? 'border-board bg-board-soft' : 'border-line'}`}>
              <input type="checkbox" aria-label={`ห้องชดเชย ${m.className}`} checked={picked.includes(m.classId)} onChange={(e) => setPicked((xs) => (e.target.checked ? [...xs, m.classId] : xs.filter((x) => x !== m.classId)))} />
              <span>
                {m.className} <b>เหลือ {missedLeft(m)} คาบ</b>
              </span>
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="รูปแบบการสอนชดเชย">
        {(['onsite', 'online'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`min-h-11 rounded-full border-2 px-3 ${mode === m ? 'border-board bg-board-soft font-extrabold' : 'border-line'}`}>
            <Icon n={m === 'onsite' ? 'school' : 'laptop'} /> {m === 'onsite' ? 'ที่โรงเรียน' : 'ออนไลน์ (Google Meet)'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        สอนชดวันที่ <input type="date" aria-label="วันที่สอนชดเชย" className={input} value={date} onChange={(e) => setDate(e.target.value)} required />
        <span className="flex items-center gap-1">
          <input type="time" aria-label="เวลาเริ่มสอนชดเชย" className={input} value={start} onChange={(e) => setStart(e.target.value)} required />–
          <input type="time" aria-label="เวลาจบสอนชดเชย" className={input} value={until} onChange={(e) => setEnd(e.target.value)} required />
        </span>
        {chosen.length > 0 && (
          <select aria-label="จำนวนคาบชดเชย" className={input} value={manual} onChange={(e) => setManual(e.target.value)}>
            <option value="">นับตามเวลา{timeOk ? ` (${[...new Set(chosen.map((m) => makeupPeriods({ start, end: until }, m.minutesPerPeriod)))].join('/')} คาบ)` : ''}</option>
            {Array.from({ length: left }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                นับ {n} คาบ
              </option>
            ))}
          </select>
        )}
      </div>
      {over && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 font-semibold text-red-700">
          {over.className} ขาดอยู่ {missedLeft(over)} คาบ แต่เวลานี้เท่ากับ {count(over)} คาบ ลดเวลา หรือเลือกจำนวนคาบที่นับ
        </p>
      )}
      {mode === 'online' && (
        <>
          {meets.map((u, i) => (
            <input
              key={i}
              type="url"
              aria-label={`ลิงก์ Google Meet${i ? ` ${i + 1}` : ''}`}
              className={input}
              placeholder={i ? `ลิงก์ Meet ที่ ${i + 1}` : 'https://meet.google.com/…'}
              value={u}
              onChange={(e) => setMeets(meets.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
          {meets.length < MAX_LINKS && !!meets.at(-1)?.trim() && (
            <button type="button" className="min-h-11 self-start text-sm font-bold underline" onClick={() => setMeets([...meets, ''])}>
              + เพิ่มลิงก์ Meet
            </button>
          )}
        </>
      )}
      <input aria-label="หมายเหตุคาบชดเชย" className={input} placeholder="หมายเหตุ (ไม่บังคับ)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      {!past && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          ประกาศให้นักเรียนห้องที่เลือก{mode === 'online' ? ' (พร้อมลิงก์ Meet)' : ''}
        </label>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !chosen.length || !timeOk || !!over}>
          บันทึกคาบชดเชย
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  )
}
