import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { WEEKDAY_LABEL } from '../../shared/timetable'
import { CLOSURE_LABEL, CLOSURE_REASONS, NAV_LEAD_OPTIONS, navLeadLabel, slotPeriods, type Appointment, type Closure, type ClosureReason, type DayPlan, type MakeupItem, type OwedMakeups, type SchoolPlace } from '../../shared/workload'
import { Button, Card, ErrorBox, Loading } from '../ui'
import CompanionDay from '../components/CompanionDay'
import MadeUpBadge from '../components/MadeUpBadge'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'
import PrepChecklist from '../components/PrepChecklist'
import { EMPTY_PREP, type PrepChecklist as Prep } from '../../shared/prep'

const input = 'border-2 border-line rounded-lg px-2 py-1.5 bg-white text-sm'
const todayStr = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const thai = (d: string) => new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(d))
const short = (d: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(d))

type CloseTarget = { schoolId: string | null; name: string }

/** เส้นทางรายวัน · ปิดโรงเรียน (พร้อมหมายเหตุ) · นัดพิเศษ · ตำแหน่งโรงเรียน */
export default function TeacherRoute() {
  const handle = useTeacherErrorHandler()
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [date, setDate] = useState(todayStr())
  const [plan, setPlan] = useState<DayPlan | null>(null)
  const [closures, setClosures] = useState<Closure[]>([])
  const [appts, setAppts] = useState<Appointment[]>([])
  const [places, setPlaces] = useState<SchoolPlace[] | null>(null)
  const [closing, setClosing] = useState<CloseTarget | null>(null)
  const [leaving, setLeaving] = useState<LeaveTarget | null>(null)
  const [prep, setPrep] = useState<Prep>(EMPTY_PREP)
  useEffect(() => {
    api<Prep>('/api/teacher/prep-checklists').then(setPrep).catch(() => {})
  }, [])
  const [makingUp, setMakingUp] = useState<{ closureId: string; school: string; forDate: string; label: string; classes: { id: string; name: string; periods: number }[] } | null>(null)

  const fail = useCallback((e: unknown) => setError(handle(e)), [handle])
  // เปลี่ยนวันเร็ว ๆ: รับเฉพาะผลของวันที่เลือกล่าสุด (คำตอบของวันก่อนหน้าที่มาช้าไม่ทับ)
  const latest = useRef(date)
  latest.current = date
  const loadDay = useCallback(
    () =>
      api<DayPlan>(`/api/teacher/route/day?date=${date}`)
        .then((p) => p.date === latest.current && setPlan(p))
        .catch(fail),
    [date, fail],
  )
  const loadLists = useCallback(() => {
    api<Closure[]>(`/api/teacher/closures?from=${addDays(todayStr(), -30)}`).then(setClosures).catch(fail)
    api<Appointment[]>('/api/teacher/appointments').then(setAppts).catch(fail)
  }, [fail])
  useEffect(() => void loadDay(), [loadDay])
  useEffect(() => {
    loadLists()
    api<SchoolPlace[]>('/api/teacher/places').then(setPlaces).catch(fail)
  }, [loadLists, fail])
  const [tick, setTick] = useState(0)
  const reload = () => {
    void loadDay()
    loadLists()
    setTick((n) => n + 1)
  }

  async function removeClosure(id: string) {
    if (!window.confirm('ยกเลิกการปิดนี้ (ทุกวันในช่วงที่ปิด) แล้วนับคาบตามปกติ?')) return
    try {
      await api(`/api/teacher/closures/${id}`, { method: 'DELETE' })
      setFlash('ยกเลิกการปิดแล้ว')
      reload()
    } catch (e) {
      fail(e)
    }
  }
  async function setNeeded(closureId: string, needed: boolean) {
    try {
      await api(`/api/teacher/closures/${closureId}/makeup`, { method: 'PUT', body: { needed } })
      reload()
    } catch (e) {
      fail(e)
    }
  }
  async function removeMakeup(id: string) {
    if (!window.confirm('ลบคาบชดเชยนี้? (ประกาศให้นักเรียนจะถูกลบด้วย)')) return
    try {
      await api(`/api/teacher/makeups/${id}`, { method: 'DELETE' })
      reload()
    } catch (e) {
      fail(e)
    }
  }
  async function removeAppt(id: string) {
    try {
      await api(`/api/teacher/appointments/${id}`, { method: 'DELETE' })
      reload()
    } catch (e) {
      fail(e)
    }
  }

  return (
    <TeacherLayout>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-extrabold mr-auto"><Icon n="compass" /> เส้นทาง & ปิดโรงเรียน</h1>
        <Link to="/teacher/workload" className="rounded-xl bg-board-soft text-board px-3 py-1.5 text-sm font-bold">
          <Icon n="chart" /> ภาระสอน & การเดินทาง
        </Link>
      </div>
      <ErrorBox message={error} />
      {flash && <p className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-semibold">{flash}</p>}
      <OwedCard refresh={tick} onPick={(d) => { setDate(d); window.scrollTo({ top: 0, behavior: 'smooth' }) }} onError={fail} />
      <div className="grid gap-4 xl:grid-cols-[1fr_420px] items-start">
        <div className="flex flex-col gap-4">
          <Card className="p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="วันก่อน" className="rounded-lg bg-board-soft text-board px-2.5 py-1 font-bold" onClick={() => setDate((d) => addDays(d, -1))}>
                ‹
              </button>
              <input type="date" aria-label="วันที่" className={input} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              <button type="button" aria-label="วันถัดไป" className="rounded-lg bg-board-soft text-board px-2.5 py-1 font-bold" onClick={() => setDate((d) => addDays(d, 1))}>
                ›
              </button>
              {date !== todayStr() && (
                <button type="button" className="text-sm underline text-board" onClick={() => setDate(todayStr())}>
                  วันนี้
                </button>
              )}
              <b className="ml-auto" data-testid="day-summary">
                {thai(date)} · {plan && <>{plan.periods} คาบ · <Icon n="car" /> {plan.trips} ที่</>}
              </b>
            </div>
            {!plan && <Loading />}
            {plan && !plan.stops.length && <p className="text-sm text-stone-500 py-3 text-center">วันนี้ไม่มีคาบสอนหรือนัด</p>}
            <ul className="flex flex-col gap-2" data-testid="day-stops">
              {plan?.stops.map((s) => (
                <li key={`${s.key}-${s.start}`} className={`rounded-xl border-2 p-3 text-sm ${s.closed ? 'border-rose-200 bg-rose-50' : s.makeup?.mode === 'online' ? 'border-violet-300 bg-violet-50' : s.makeup ? 'border-blue-300 bg-blue-50' : 'border-line bg-white'}`}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <b className="text-board tabular-nums">
                      {s.start}
                      {s.end ? `–${s.end}` : ''}
                    </b>
                    <b className={s.closed ? 'line-through text-rose-800' : ''}>
                      {s.kind === 'appointment' && <><Icon n="location" />{' '}</>}
                      {s.makeup && (s.makeup.mode === 'online' ? <><Icon n="laptop" /> สอนชดเชยออนไลน์{' '}</> : '↺ สอนชดเชย ')}
                      {s.makeup ? s.classes.map((c) => c.name).join(', ') : s.name}
                      {s.kind !== 'appointment' ? ` (${s.periods} คาบ)` : ''}
                    </b>
                    {s.kind === 'school' && <span className="text-xs text-stone-500">{s.classes.map((c) => `${c.name} ${c.periods}`).join(' · ')}</span>}
                  </div>
                  {s.makeup && (
                    <p className={`text-xs ${s.makeup.mode === 'online' ? 'text-violet-800' : 'text-blue-800'}`}>
                      {s.makeup.mode === 'online' ? 'Google Meet · ไม่นับการเดินทาง · ' : ''}
                      {s.makeup.forDate ? `แทนคาบที่ปิด ${new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(s.makeup.forDate))}${s.makeup.reason ? ` (${s.makeup.note || CLOSURE_LABEL[s.makeup.reason]})` : ''}` : 'คาบชดเชย'}
                    </p>
                  )}
                  {s.closed ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-rose-800">
                        <Icon n="closed" /> {s.closed.classOnly ? `ลา ${s.periods} คาบ: ${s.classes.map((c) => c.name).join(', ')} · ` : 'ปิด: '}
                        {CLOSURE_LABEL[s.closed.reason]}
                        {s.closed.note ? ` · ${s.closed.note}` : ''} {s.closed.allSchools ? '(ทุกโรงเรียน)' : ''} — {s.closed.classOnly ? 'ไม่นับคาบที่ลา · นัดสอนชดได้' : 'ไม่นับคาบ/การเดินทาง ไม่เตือน ไม่นำทาง'}
                      </span>
                      <MadeUpBadge stop={s} />
                      <div className="flex flex-wrap gap-2 w-full">
                        <button
                          type="button"
                          className="rounded-lg bg-blue-100 text-blue-900 px-2.5 py-1 text-xs font-bold"
                          onClick={() => setMakingUp({ closureId: s.closed!.closureId, school: s.name, forDate: date, label: s.closed!.note || CLOSURE_LABEL[s.closed!.reason], classes: s.classes })}
                        >
                          ↺ นัดสอนชดเชย…
                        </button>
                        <button type="button" className="rounded-lg bg-white border-2 border-line px-2 py-0.5 text-xs font-bold" onClick={() => void setNeeded(s.closed!.closureId, !s.closed!.makeupNeeded)}>
                          {s.closed.makeupNeeded ? 'ไม่ต้องชดเชย' : 'ต้องชดเชย'}
                        </button>
                        <button type="button" className="rounded-lg bg-white border-2 border-line px-2 py-0.5 text-xs font-bold" onClick={() => void removeClosure(s.closed!.closureId)}>
                          {s.closed.classOnly ? 'ยกเลิกการลา' : 'ยกเลิกการปิด'}
                        </button>
                      </div>
                    </div>
                  ) : s.makeup ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      {s.makeup.mode === 'online' ? (
                        s.nav ? (
                          <a href={s.nav} target="_blank" rel="noreferrer" className="rounded-lg bg-violet-600 text-white px-2.5 py-1 text-xs font-bold">
                            <Icon n="video" /> เปิด Meet
                          </a>
                        ) : (
                          <span className="text-xs text-violet-800">ยังไม่ได้ใส่ลิงก์ Meet</span>
                        )
                      ) : (
                        <a href={s.nav} target="_blank" rel="noreferrer" className="rounded-lg bg-board text-white px-2.5 py-1 text-xs font-bold">
                          <Icon n="compass" /> นำทาง
                        </a>
                      )}
                      <button type="button" className="rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-bold" onClick={() => void removeMakeup(s.makeup!.id)}>
                        ลบคาบชดเชย
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      {s.lat === null && s.kind === 'school' && <span className="text-xs text-amber-700">ยังไม่มีพิกัด (นำทางด้วยชื่อ)</span>}
                      <a href={s.nav} target="_blank" rel="noreferrer" className="rounded-lg bg-board text-white px-2.5 py-1 text-xs font-bold">
                        <Icon n="compass" /> นำทาง
                      </a>
                      {s.kind === 'school' ? (
                        <>
                          <button type="button" className="rounded-lg bg-amber-100 text-amber-900 px-2.5 py-1 text-xs font-bold" onClick={() => setLeaving({ school: s.name, classes: s.classes })}>
                            ลาบางคาบ…
                          </button>
                          <button type="button" className="rounded-lg bg-rose-100 text-rose-800 px-2.5 py-1 text-xs font-bold" onClick={() => setClosing({ schoolId: s.key, name: s.name })}>
                            ปิดโรงเรียนนี้…
                          </button>
                          <PrepChecklist key={`${date}-${s.key}`} prep={prep} schoolId={s.key} schoolName={s.name} date={date} onSaved={setPrep} onError={fail} />
                        </>
                      ) : (
                        <button type="button" className="rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-bold" onClick={() => void removeAppt(s.key.slice(5))}>
                          ลบนัด
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-lg bg-rose-100 text-rose-800 px-3 py-1.5 text-sm font-bold" onClick={() => setClosing({ schoolId: null, name: 'ทุกโรงเรียน' })}>
                <Icon n="closed" /> ปิดทุกโรงเรียน…
              </button>
            </div>
            {makingUp && (
              <MakeupForm
                target={makingUp}
                onCancel={() => setMakingUp(null)}
                onDone={(msg) => {
                  setMakingUp(null)
                  setFlash(msg)
                  reload()
                }}
                onError={fail}
              />
            )}
            {leaving && (
              <LeaveForm
                target={leaving}
                date={date}
                onCancel={() => setLeaving(null)}
                onDone={(msg) => {
                  setLeaving(null)
                  setFlash(msg)
                  reload()
                }}
                onError={fail}
              />
            )}
            {closing && (
              <CloseForm
                target={closing}
                date={date}
                onCancel={() => setClosing(null)}
                onDone={(msg) => {
                  setClosing(null)
                  setFlash(msg)
                  reload()
                }}
                onError={fail}
              />
            )}
            <AppointmentForm date={date} onDone={reload} onError={fail} />
          </Card>

          <Card className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-baseline gap-2">
              <b className="mr-auto">
                <Icon n="car" /> ครูร่วมเดินทาง · {thai(date)}
              </b>
              <Link to="/teacher/companions" className="text-sm text-board underline">
                สรุปรายเดือน
              </Link>
            </div>
            <CompanionDay date={date} refresh={tick} onError={fail} />
          </Card>

          <MakeupCard closures={closures} refresh={tick} onChanged={() => void loadDay()} onError={fail} />

          <Card className="p-4">
            <b>วันที่ปิด (30 วันที่ผ่านมา – ล่วงหน้า)</b>
            {!closures.length && <p className="text-sm text-stone-500 py-2">ยังไม่มี</p>}
            <ul className="flex flex-col" data-testid="closures">
              {closures.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 border-t border-stone-100 py-2 text-sm">
                  <b>{c.from === c.to ? short(c.from) : `${short(c.from)} – ${short(c.to)}`}</b>
                  <span>{c.className ? `${c.className} (ลา ${c.periods ? `${c.periods} คาบ` : 'ทั้งวัน'})` : (c.schoolName ?? 'ทุกโรงเรียน')}</span>
                  <span className="text-rose-800">
                    {CLOSURE_LABEL[c.reason]}
                    {c.note ? ` · ${c.note}` : ''}
                  </span>
                  <button type="button" className="ml-auto text-xs underline" onClick={() => void removeClosure(c.id)}>
                    ยกเลิก
                  </button>
                </li>
              ))}
            </ul>
            {appts.length > 0 && (
              <>
                <b className="block pt-3">นัดพิเศษที่จะถึง</b>
                <ul className="flex flex-col">
                  {appts.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 border-t border-stone-100 py-2 text-sm">
                      <b>
                        {short(a.date)} {a.start}
                      </b>
                      <span><Icon n="location" /> {a.title}</span>
                      <button type="button" className="ml-auto text-xs underline" onClick={() => void removeAppt(a.id)}>
                        ลบ
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-4 flex flex-col gap-2">
            <b><Icon n="location" /> ตำแหน่งโรงเรียน</b>
            <p className="text-xs text-stone-600">เปิด Google Maps หรือ Apple Maps → ค้นหาโรงเรียน → แชร์ → คัดลอกลิงก์ → วางที่ช่อง (หรือพิมพ์ “ละติจูด, ลองจิจูด”)</p>
            {!places && <Loading />}
            {places?.map((p) => (
              <PlaceRow key={p.id} p={p} onSaved={(np) => setPlaces((xs) => xs?.map((x) => (x.id === np.id ? np : x)) ?? null)} onError={fail} />
            ))}
          </Card>
        </div>
      </div>
    </TeacherLayout>
  )
}

type SchoolClasses = { schoolId: string; schoolName: string; classes: { id: string; name: string; grade: number | null }[] }
const shortDay = (d: string) => new Intl.DateTimeFormat('th-TH', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(d))

/** คาบสอนชดเชยทั้งหมด (60 วันย้อนหลัง – ล่วงหน้า) + เพิ่มเองได้ทั้งย้อนหลังและล่วงหน้า ไม่ต้องมีวันปิดก่อน */
const span = (from: string, to: string) => (from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`)

/** ยังต้องสอนชดเชยอีกกี่คาบ ที่ไหนบ้าง (ทั้งเทอม) · แตะวันที่ปิด → ไปวันนั้นเพื่อนัดชดเชย */
function OwedCard({ refresh, onPick, onError }: { refresh: number; onPick: (date: string) => void; onError: (e: unknown) => void }) {
  const [o, setO] = useState<OwedMakeups | null>(null)
  useEffect(() => {
    api<OwedMakeups>('/api/teacher/makeups/owed').then(setO).catch(onError)
  }, [refresh, onError])
  if (!o) return null
  if (!o.total)
    return (
      <p className="rounded-xl bg-green-50 border border-green-200 px-3 py-2 text-sm font-semibold text-green-800" data-testid="owed-makeups">
        ✓ ไม่มีคาบค้างสอนชดเชยในเทอมนี้
      </p>
    )
  return (
    <Card className="p-4 flex flex-col gap-3 border-amber-300" data-testid="owed-makeups">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <b className="text-lg">↺ ยังต้องสอนชดเชย <span className="text-red-700" data-testid="owed-total">{o.total} คาบ</span></b>
        <span className="text-sm text-stone-600">{o.schools.map((s) => `${s.name} ${s.owed}`).join(' · ')}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {o.schools.map((s) => (
          <div key={s.name} className="rounded-xl border-2 border-line bg-white p-3 text-sm" data-testid={`owed-school-${s.name}`}>
            <b className="flex items-center gap-1">
              <Icon n="school" /> {s.name} <span className="ml-auto text-red-700">ค้าง {s.owed} คาบ</span>
            </b>
            <ul className="mt-1 flex flex-col gap-1.5">
              {s.classes.map((k) => (
                <li key={k.id} className="border-t border-stone-100 pt-1.5">
                  <span className="font-semibold">{k.name}</span> <span className="text-red-700 font-bold">{k.owed} คาบ</span>
                  <span className="flex flex-wrap gap-1 mt-0.5">
                    {k.closures.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs text-rose-900"
                        aria-label={`ดูวันปิด ${span(c.from, c.to)} ${k.name}`}
                        onClick={() => onPick(c.from)}
                      >
                        ปิด {span(c.from, c.to)} · {c.note || CLOSURE_LABEL[c.reason]}
                        {c.madeUp > 0 ? ` (ชดแล้ว ${c.madeUp}/${c.closed})` : ''}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-xs text-stone-500">นับตั้งแต่เปิดเทอม รวมวันปิดที่ตั้งไว้ล่วงหน้า · ไม่นับวันที่ตั้ง "ไม่ต้องชดเชย" · แตะวันที่ปิดเพื่อไปนัดสอนชดเชย</p>
    </Card>
  )
}

function MakeupCard({ closures, refresh, onChanged, onError }: { closures: Closure[]; refresh: number; onChanged: () => void; onError: (e: unknown) => void }) {
  const [items, setItems] = useState<MakeupItem[] | null>(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(() => {
    api<MakeupItem[]>(`/api/teacher/makeups?from=${addDays(todayStr(), -60)}`).then(setItems).catch(onError)
  }, [onError])
  useEffect(load, [load, refresh])
  async function remove(m: MakeupItem) {
    if (!window.confirm(`ลบคาบชดเชย ${m.className} ${shortDay(m.date)} ${m.start}–${m.end}?`)) return
    try {
      await api(`/api/teacher/makeups/${m.id}`, { method: 'DELETE' })
      load()
      onChanged()
    } catch (e) {
      onError(e)
    }
  }
  const today = todayStr()
  return (
    <div data-testid="makeup-card">
    <Card className="p-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto">↺ คาบสอนชดเชย (60 วันที่ผ่านมา – ล่วงหน้า)</b>
        {!adding && (
          <Button type="button" onClick={() => setAdding(true)}>
            + เพิ่มคาบสอนชดเชย
          </Button>
        )}
      </div>
      <p className="text-xs text-stone-500">บันทึกคาบที่สอนชดเชยไปแล้ว หรือนัดล่วงหน้า · นับเป็นคาบสอน (ที่โรงเรียนนับการเดินทางด้วย · ออนไลน์ไม่นับ)</p>
      {adding && (
        <GeneralMakeupForm
          closures={closures}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false)
            load()
            onChanged()
          }}
          onError={onError}
        />
      )}
      {items && !items.length && <p className="text-sm text-stone-500 py-1">ยังไม่มี</p>}
      <ul className="flex flex-col" data-testid="makeup-list">
        {items?.map((m) => (
          <li key={m.id} className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-stone-100 py-2 text-sm ${m.date < today ? 'text-stone-600' : ''}`}>
            <b className="tabular-nums">
              {shortDay(m.date)} {m.start}–{m.end}
            </b>
            <span>
              <Icon n={m.mode === 'online' ? 'laptop' : 'school'} /> {m.className} ({m.periods} คาบ)
            </span>
            <span className="text-xs text-stone-500">
              {m.forDate ? `แทนคาบ ${shortDay(m.forDate)}` : ''}
              {m.closure ? ` · ${m.closure.note || CLOSURE_LABEL[m.closure.reason]}` : ''}
              {m.note ? ` · ${m.note}` : ''}
              {m.date < today ? ' · สอนแล้ว' : ' · นัดไว้'}
            </span>
            <button type="button" className="ml-auto text-xs underline" onClick={() => void remove(m)}>
              ลบ
            </button>
          </li>
        ))}
      </ul>
    </Card>
    </div>
  )
}

function GeneralMakeupForm({ closures, onCancel, onDone, onError }: { closures: Closure[]; onCancel: () => void; onDone: () => void; onError: (e: unknown) => void }) {
  const [schools, setSchools] = useState<SchoolClasses[]>([])
  const [schoolId, setSchoolId] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [day, setDay] = useState(todayStr())
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('10:40')
  const [periods, setPeriods] = useState('')
  const [mode, setMode] = useState<'onsite' | 'online'>('onsite')
  const [meetUrl, setMeetUrl] = useState('')
  const [forDate, setForDate] = useState('')
  const [closureId, setClosureId] = useState('')
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<SchoolClasses[]>('/api/teacher/classes')
      .then((s) => {
        setSchools(s)
        setSchoolId((x) => x || s[0]?.schoolId || '')
      })
      .catch(onError)
  }, [onError])
  const school = schools.find((s) => s.schoolId === schoolId)
  const linkable = closures.filter((c) => c.schoolId === null || c.schoolId === schoolId)
  const past = day < todayStr()
  const auto = start < end ? slotPeriods({ start, end }) : 0
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const cl = closures.find((c) => c.id === closureId)
      await api('/api/teacher/makeups', {
        body: {
          closureId: closureId || null,
          classIds: picked,
          date: day,
          start,
          end,
          mode,
          meetUrl,
          notifyStudents: notify && !past,
          forDate: forDate || cl?.from || null,
          note,
          periods: periods ? Number(periods) : null,
        },
      })
      onDone()
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} className="rounded-2xl border-2 border-blue-300 bg-white p-3 flex flex-col gap-2 text-sm" data-testid="general-makeup-form">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1">
          โรงเรียน
          <select
            aria-label="โรงเรียนของคาบชดเชย"
            className={input}
            value={schoolId}
            onChange={(e) => {
              setSchoolId(e.target.value)
              setPicked([])
              setClosureId('')
            }}
          >
            {schools.map((s) => (
              <option key={s.schoolId} value={s.schoolId}>
                {s.schoolName}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        ห้อง:
        {school?.classes.map((c) => (
          <label key={c.id} className="inline-flex items-center gap-1 rounded-lg border-2 border-line px-2 py-0.5">
            <input type="checkbox" aria-label={`ห้องชดเชย ${c.name}`} checked={picked.includes(c.id)} onChange={(e) => setPicked((xs) => (e.target.checked ? [...xs, c.id] : xs.filter((x) => x !== c.id)))} />
            {c.grade !== null ? `ชั้น ${c.grade}` : c.name}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="รูปแบบคาบชดเชย">
        {(['onsite', 'online'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`rounded-full border-2 px-3 py-1 ${mode === m ? 'border-board bg-board-soft font-extrabold' : 'border-line'}`}>
            <Icon n={m === 'onsite' ? 'school' : 'laptop'} /> {m === 'onsite' ? 'ที่โรงเรียน' : 'ออนไลน์ (Google Meet)'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        วันที่สอนชดเชย <input type="date" aria-label="วันที่สอนชดเชย (ย้อนหลังหรือล่วงหน้า)" className={input} value={day} onChange={(e) => setDay(e.target.value)} required />
        <input type="time" aria-label="เวลาเริ่มคาบชดเชย" className={input} value={start} onChange={(e) => setStart(e.target.value)} required />–
        <input type="time" aria-label="เวลาจบคาบชดเชย" className={input} value={end} onChange={(e) => setEnd(e.target.value)} required />
        <select aria-label="จำนวนคาบชดเชย" className={input} value={periods} onChange={(e) => setPeriods(e.target.value)}>
          <option value="">{auto} คาบ (อัตโนมัติ)</option>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n} คาบ
            </option>
          ))}
        </select>
        <span className={`text-xs font-bold ${past ? 'text-stone-600' : 'text-blue-800'}`}>{past ? 'ย้อนหลัง (สอนแล้ว)' : 'นัดล่วงหน้า'}</span>
      </div>
      {mode === 'online' && <input aria-label="ลิงก์ Google Meet ของคาบชดเชย" className={input} placeholder="https://meet.google.com/…" value={meetUrl} onChange={(e) => setMeetUrl(e.target.value)} />}
      <div className="flex flex-wrap items-center gap-2">
        {linkable.length > 0 && (
          <label className="flex items-center gap-1">
            แทนการปิด
            <select aria-label="แทนการปิดโรงเรียน" className={input} value={closureId} onChange={(e) => setClosureId(e.target.value)}>
              <option value="">— ไม่ผูก —</option>
              {linkable.map((c) => (
                <option key={c.id} value={c.id}>
                  {shortDay(c.from)} · {c.className ? `ลา ${c.className}` : (c.schoolName ?? 'ทุกโรงเรียน')} · {c.note || CLOSURE_LABEL[c.reason]}
                </option>
              ))}
            </select>
          </label>
        )}
        {!closureId && (
          <label className="flex items-center gap-1">
            แทนคาบวันที่ (ไม่บังคับ)
            <input type="date" aria-label="แทนคาบของวันที่" className={input} value={forDate} onChange={(e) => setForDate(e.target.value)} />
          </label>
        )}
      </div>
      <input aria-label="หมายเหตุคาบชดเชย" className={input} placeholder="หมายเหตุ เช่น “ครูไปอบรม” “สอนเสริมก่อนสอบ”" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      {!past && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          ประกาศให้นักเรียนห้องที่เลือก{mode === 'online' ? ' (พร้อมลิงก์ Meet)' : ''}
        </label>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !picked.length || start >= end}>
          บันทึกคาบชดเชย
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  )
}

function MakeupForm({
  target,
  onCancel,
  onDone,
  onError,
}: {
  target: { closureId: string; school: string; forDate: string; label: string; classes: { id: string; name: string; periods: number }[] }
  onCancel: () => void
  onDone: (msg: string) => void
  onError: (e: unknown) => void
}) {
  const [picked, setPicked] = useState<string[]>(target.classes.map((c) => c.id))
  const [mode, setMode] = useState<'onsite' | 'online'>('onsite')
  const [day, setDay] = useState(addDays(target.forDate, 1))
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('10:40')
  const [meetUrl, setMeetUrl] = useState('')
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState(false)
  const mins = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
  const periods = start < end ? Math.max(1, Math.round((mins(end) - mins(start)) / 50)) : 0
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/api/teacher/makeups', { body: { closureId: target.closureId, classIds: picked, date: day, start, end, mode, meetUrl, notifyStudents: notify } })
      onDone(`นัดสอนชดเชย${mode === 'online' ? 'ออนไลน์' : ''} ${short(day)} ${start}–${end} แล้ว`)
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} className="rounded-2xl border-2 border-blue-300 bg-white p-3 flex flex-col gap-2 text-sm" data-testid="makeup-form">
      <b>
        นัดสอนชดเชย: {target.school} (ปิด {short(target.forDate)} · {target.label})
      </b>
      <div className="flex flex-wrap items-center gap-2">
        ห้อง:
        {target.classes.map((c) => (
          <label key={c.id} className="inline-flex items-center gap-1 rounded-lg border-2 border-line px-2 py-0.5">
            <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((xs) => (e.target.checked ? [...xs, c.id] : xs.filter((x) => x !== c.id)))} />
            {c.name} ({c.periods})
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="รูปแบบการสอนชดเชย">
        {(['onsite', 'online'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`rounded-full border-2 px-3 py-1 ${mode === m ? 'border-board bg-board-soft font-extrabold' : 'border-line'}`}>
            <Icon n={m === 'onsite' ? 'school' : 'laptop'} /> {m === 'onsite' ? 'ที่โรงเรียน' : 'ออนไลน์ (Google Meet)'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        วันที่ <input type="date" aria-label="วันที่สอนชดเชย" className={input} value={day} onChange={(e) => setDay(e.target.value)} required />
        เวลา <input type="time" aria-label="เวลาเริ่มสอนชดเชย" className={input} value={start} onChange={(e) => setStart(e.target.value)} required />–
        <input type="time" aria-label="เวลาจบสอนชดเชย" className={input} value={end} onChange={(e) => setEnd(e.target.value)} required />
        <b>= {periods} คาบ</b>
      </div>
      {mode === 'online' && <input aria-label="ลิงก์ Google Meet" className={input} placeholder="https://meet.google.com/…" value={meetUrl} onChange={(e) => setMeetUrl(e.target.value)} />}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        ประกาศให้นักเรียนห้องที่เลือก{mode === 'online' ? ' (พร้อมลิงก์ Meet)' : ''}
      </label>
      <p className="text-xs text-stone-500">{mode === 'online' ? 'นับคาบ · ไม่นับการเดินทาง' : 'นับคาบ + การเดินทางตามปกติ'} · เตือนก่อนเข้าคาบ/ลืมเช็กชื่อเหมือนคาบปกติ</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !picked.length || start >= end}>
          บันทึกคาบชดเชย
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  )
}

function CloseForm({ target, date, onCancel, onDone, onError }: { target: CloseTarget; date: string; onCancel: () => void; onDone: (msg: string) => void; onError: (e: unknown) => void }) {
  const [from, setFrom] = useState(date)
  const [to, setTo] = useState(date)
  const [reason, setReason] = useState<ClosureReason>('holiday')
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(false)
  const [busy, setBusy] = useState(false)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/api/teacher/closures', { body: { schoolId: target.schoolId, from, to, reason, note, notifyStudents: notify } })
      onDone(`ปิด ${target.name} ${from === to ? short(from) : `${short(from)} – ${short(to)}`} แล้ว`)
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} className="rounded-2xl border-2 border-rose-200 bg-white p-3 flex flex-col gap-2" data-testid="close-form">
      <b>ปิดโรงเรียน: {target.name}</b>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label>
          ตั้งแต่ <input type="date" aria-label="ปิดตั้งแต่วันที่" className={input} value={from} onChange={(e) => setFrom(e.target.value)} required />
        </label>
        <label>
          ถึง <input type="date" aria-label="ปิดถึงวันที่" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="เหตุผลที่ปิด">
        {CLOSURE_REASONS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)} className={`rounded-full border-2 px-3 py-1 text-sm ${reason === r ? 'border-board bg-board-soft font-extrabold' : 'border-line'}`}>
            {CLOSURE_LABEL[r]}
          </button>
        ))}
      </div>
      <input aria-label="หมายเหตุการปิด" className={input} placeholder="หมายเหตุ เช่น “กีฬาสี” “วันลอยกระทง”" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        ประกาศ “งดเรียน” ให้นักเรียน{target.schoolId ? 'โรงเรียนนี้' : 'ทุกโรงเรียน'}เห็น
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          บันทึกการปิด
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  )
}

type LeaveTarget = { school: string; classes: { id: string; name: string; periods: number }[] }

/** ลาเฉพาะบางคาบของห้องเดียว (วันนี้) — สอนคาบแรก ๆ ตามปกติ คาบท้าย ๆ เป็นคาบที่ลา แล้วนัดสอนชดได้ */
function LeaveForm({ target, date, onCancel, onDone, onError }: { target: LeaveTarget; date: string; onCancel: () => void; onDone: (msg: string) => void; onError: (e: unknown) => void }) {
  const [classId, setClassId] = useState(target.classes[0]?.id ?? '')
  const cls = target.classes.find((c) => c.id === classId)
  const max = cls?.periods ?? 1
  const [periods, setPeriods] = useState(max)
  const [reason, setReason] = useState<ClosureReason>('leave')
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(false)
  const [busy, setBusy] = useState(false)
  const n = Math.min(periods, max)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/api/teacher/closures', { body: { schoolId: null, from: date, to: date, reason, note, notifyStudents: notify, classId, periods: n } })
      onDone(`บันทึกลา ${cls?.name} ${n} คาบ (${short(date)}) แล้ว — นัดสอนชดได้จากรายการค้างชดเชย`)
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} className="rounded-2xl border-2 border-amber-200 bg-white p-3 flex flex-col gap-2" data-testid="leave-form">
      <b>ลาบางคาบ: {target.school} · {short(date)}</b>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="ห้องที่ลา">
        {target.classes.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={classId === c.id}
            onClick={() => {
              setClassId(c.id)
              setPeriods(c.periods)
            }}
            className={`rounded-full border-2 px-3 py-1 text-sm ${classId === c.id ? 'border-board bg-board-soft font-extrabold' : 'border-line'}`}
          >
            {c.name} ({c.periods} คาบ)
          </button>
        ))}
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        ลา
        <select aria-label="จำนวนคาบที่ลา" className={input} value={n} onChange={(e) => setPeriods(Number(e.target.value))}>
          {Array.from({ length: max }, (_, i) => i + 1).map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        คาบ จาก {max} คาบ {n < max ? `(สอน ${max - n} คาบแรก)` : '(ทั้งหมดของห้องนี้)'}
      </label>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="เหตุผลที่ลา">
        {CLOSURE_REASONS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)} className={`rounded-full border-2 px-3 py-1 text-sm ${reason === r ? 'border-board bg-board-soft font-extrabold' : 'border-line'}`}>
            {CLOSURE_LABEL[r]}
          </button>
        ))}
      </div>
      <input aria-label="หมายเหตุการลา" className={input} placeholder="หมายเหตุ เช่น “ไม่สบาย”" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        ประกาศ “งดเรียน” ให้นักเรียนห้องนี้เห็น
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !classId}>
          บันทึกการลา
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ยกเลิก
        </Button>
      </div>
    </form>
  )
}

function AppointmentForm({ date, onDone, onError }: { date: string; onDone: () => void; onError: (e: unknown) => void }) {
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState('13:00')
  const [title, setTitle] = useState('')
  const [mapUrl, setMapUrl] = useState('')
  if (!open)
    return (
      <button type="button" className="rounded-xl border-2 border-dashed border-line py-2 text-sm font-bold text-board" onClick={() => setOpen(true)}>
        + เพิ่มนัด/สถานที่พิเศษ ({WEEKDAY_LABEL[(new Date(`${date}T00:00:00Z`).getUTCDay() || 7) as 1]} {short(date)})
      </button>
    )
  async function save(e: React.FormEvent) {
    e.preventDefault()
    try {
      await api('/api/teacher/appointments', { body: { date, start, title, mapUrl } })
      setTitle('')
      setMapUrl('')
      setOpen(false)
      onDone()
    } catch (err) {
      onError(err)
    }
  }
  return (
    <form onSubmit={save} className="rounded-2xl border-2 border-line bg-white p-3 flex flex-wrap items-end gap-2 text-sm">
      <label className="flex flex-col">
        เวลา
        <input type="time" aria-label="เวลานัด" className={input} value={start} onChange={(e) => setStart(e.target.value)} required />
      </label>
      <label className="flex flex-col flex-1 min-w-40">
        นัด/สถานที่
        <input aria-label="ชื่อนัด" className={input} placeholder="เช่น ประชุมเขตพื้นที่" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
      </label>
      <label className="flex flex-col flex-1 min-w-40">
        ลิงก์แผนที่ (ไม่ใส่ก็ได้)
        <input aria-label="ลิงก์แผนที่ของนัด" className={input} value={mapUrl} onChange={(e) => setMapUrl(e.target.value)} />
      </label>
      <Button type="submit">เพิ่มนัด</Button>
    </form>
  )
}

function PlaceRow({ p, onSaved, onError }: { p: SchoolPlace; onSaved: (p: SchoolPlace) => void; onError: (e: unknown) => void }) {
  const [v, setV] = useState(p.mapUrl ?? '')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (v.trim() === (p.mapUrl ?? '')) return
    setBusy(true)
    try {
      onSaved(await api<SchoolPlace>(`/api/teacher/places/${p.id}`, { method: 'PUT', body: { mapUrl: v.trim() } }))
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }
  async function saveLead(navLeadMinutes: number | null) {
    try {
      await api(`/api/teacher/schools/${p.id}/nav-lead`, { method: 'PUT', body: { navLeadMinutes } })
      onSaved({ ...p, navLeadMinutes })
    } catch (e) {
      onError(e)
    }
  }
  return (
    <div className="border-t border-stone-100 pt-2 text-sm">
      <div className="flex items-center gap-2">
        <b className="flex-1">{p.name}</b>
        {busy ? <span className="text-xs">กำลังบันทึก…</span> : p.lat !== null ? <span className="text-xs text-green-700" data-testid={`place-ok-${p.name}`}><Icon n="location" /> พิกัดพร้อม</span> : p.mapUrl ? <span className="text-xs text-amber-700">อ่านพิกัดไม่ได้ (นำทางด้วยชื่อ)</span> : <span className="text-xs text-stone-400">ยังไม่ใส่</span>}
      </div>
      <input aria-label={`ลิงก์แผนที่ ${p.name}`} className={`${input} w-full mt-1`} placeholder="วางลิงก์ Google/Apple Maps" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => void save()} onKeyDown={(e) => e.key === 'Enter' && void save()} />
      <label className="mt-1 flex items-center gap-2 text-xs text-stone-600">
        <Icon n="car" /> แจ้งเตือนนำทางก่อนเข้าสอน
        <select aria-label={`แจ้งเตือนนำทาง ${p.name}`} className={input} value={p.navLeadMinutes ?? ''} onChange={(e) => void saveLead(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">ไม่เตือน</option>
          {NAV_LEAD_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {navLeadLabel(m)}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
