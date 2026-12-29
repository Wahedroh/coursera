import { and, asc, eq, gte, inArray, isNotNull, lte, or, type SQL } from 'drizzle-orm'
import { todayBangkok } from '../../shared/attendance'
import {
  closureText,
  countTrips,
  navUrl,
  parsePlace,
  slotPeriods,
  type Appointment,
  type AppointmentInput,
  type MakeupInput,
  type MakeupItem,
  type MakeupMode,
  type MakeupSummary,
  type OwedMakeups,
  type Closure,
  type ClosureInput,
  type ClosureReason,
  type DayPlan,
  type SchoolPlace,
  type Stop,
  type WorkloadRange,
  type WorkloadTargets,
} from '../../shared/workload'
import { newId, type Db } from '../db/client'
import { announcements, classes, makeupClasses, makeupEvidence, schoolClosures, schools, settings, teacherAppointments, timetableSlots } from '../db/schema'
import { slotActiveOn } from '../../shared/timetable'
import { apiError } from '../http'
import type { PayDayLine } from '../../shared/teachingPay'
import { createAnnouncements } from '../announcements/service'
import { currentTerm } from '../terms/service'
import { missedLeft, makeupPeriods, splitClips, type MissedDay } from '../../shared/makeupReport'
import { removeFiles } from '../storage/service'

const DAY = 86400_000
/** ตารางสอนหยุดชั่วคราว (ช่วงปิดเทอม) — อ่านตรงจาก settings เพื่อไม่ให้ import วนกับ timetable/service */
async function isPaused(db: Db): Promise<boolean> {
  const [r] = await db.select().from(settings).where(eq(settings.key, 'timetable_paused'))
  return r?.value === 'true'
}
const MAX_RANGE_DAYS = 200
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
/** 1 = จันทร์ … 7 = อาทิตย์ */
export const isoWeekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7
const thaiDate = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const dateText = (from: string, to: string) => (from === to ? thaiDate.format(Date.parse(from)) : `${thaiDate.format(Date.parse(from))} – ${thaiDate.format(Date.parse(to))}`)

type ClassRow = { id: string; name: string; schoolId: string; weeklyPeriods: number | null; archivedOn?: string | null }
type SlotRow = { id: string; classId: string; weekday: number; start: string; end: string; periods: number | null; validFrom: string | null; validTo: string | null }
type MakeupRow = typeof makeupClasses.$inferSelect
type ClosureRow = typeof schoolClosures.$inferSelect
type SchoolRow = SchoolPlace & { countPeriods: boolean; countTrips: boolean }
type Ctx = { classes: Map<string, ClassRow>; schools: Map<string, SchoolRow>; slots: SlotRow[]; closures: ClosureRow[]; appts: Appointment[]; makeups: MakeupRow[]; makeupFor: Map<string, ClosureRow>; /** คาบชดที่นับให้การปิดในช่วงนี้ + วันที่นับให้ */ madeUpFor: { row: MakeupRow; day: string }[] }

async function activeClasses(db: Db): Promise<ClassRow[]> {
  return db.select({ id: classes.id, name: classes.name, schoolId: classes.schoolId, weeklyPeriods: classes.weeklyPeriods }).from(classes).where(eq(classes.archived, false)).orderBy(classes.name)
}
/** ห้องทั้งหมดที่ยังนับย้อนหลังได้: ห้องปัจจุบัน + ห้องที่เก็บถาวรแล้ว (นับเฉพาะวันก่อนเก็บถาวร) */
async function historyClasses(db: Db): Promise<ClassRow[]> {
  return db
    .select({ id: classes.id, name: classes.name, schoolId: classes.schoolId, weeklyPeriods: classes.weeklyPeriods, archivedOn: classes.archivedOn })
    .from(classes)
    .where(or(eq(classes.archived, false), isNotNull(classes.archivedOn)))
    .orderBy(classes.name)
}
/** ห้องนี้ยังสอนอยู่ในวันที่ date ไหม (ห้องที่เก็บถาวรแล้วนับถึงวันก่อนเก็บ) */
const classOn = (c: ClassRow | undefined, date: string) => !!c && (!c.archivedOn || date < c.archivedOn)
async function historySlots(db: Db): Promise<SlotRow[]> {
  return db
    .select({ id: timetableSlots.id, classId: timetableSlots.classId, weekday: timetableSlots.weekday, start: timetableSlots.start, end: timetableSlots.end, periods: timetableSlots.periods, validFrom: timetableSlots.validFrom, validTo: timetableSlots.validTo })
    .from(timetableSlots)
    .innerJoin(classes, eq(classes.id, timetableSlots.classId))
    .where(or(eq(classes.archived, false), isNotNull(classes.archivedOn)))
    .orderBy(timetableSlots.weekday, timetableSlots.start)
}
async function allSlots(db: Db): Promise<SlotRow[]> {
  return db
    .select({ id: timetableSlots.id, classId: timetableSlots.classId, weekday: timetableSlots.weekday, start: timetableSlots.start, end: timetableSlots.end, periods: timetableSlots.periods, validFrom: timetableSlots.validFrom, validTo: timetableSlots.validTo })
    .from(timetableSlots)
    .innerJoin(classes, eq(classes.id, timetableSlots.classId))
    .where(eq(classes.archived, false))
    .orderBy(timetableSlots.weekday, timetableSlots.start)
}
export async function closuresBetween(db: Db, from: string, to: string): Promise<ClosureRow[]> {
  return db.select().from(schoolClosures).where(and(lte(schoolClosures.fromDate, to), gte(schoolClosures.toDate, from))).orderBy(asc(schoolClosures.fromDate))
}

async function loadCtx(db: Db, from: string, to: string, withSlots = true): Promise<Ctx> {
  const [cls, sch, slots, closures, appts, makeups] = await Promise.all([
    historyClasses(db),
    db.select({ id: schools.id, name: schools.name, mapUrl: schools.mapUrl, lat: schools.lat, lng: schools.lng, countPeriods: schools.countPeriods, countTrips: schools.countTrips, navLeadMinutes: schools.navLeadMinutes }).from(schools),
    withSlots ? historySlots(db) : Promise.resolve([]),
    closuresBetween(db, from, to),
    db
      .select({ id: teacherAppointments.id, date: teacherAppointments.date, start: teacherAppointments.start, title: teacherAppointments.title, mapUrl: teacherAppointments.mapUrl, lat: teacherAppointments.lat, lng: teacherAppointments.lng })
      .from(teacherAppointments)
      .where(and(gte(teacherAppointments.date, from), lte(teacherAppointments.date, to)))
      .orderBy(teacherAppointments.date, teacherAppointments.start),
    db.select().from(makeupClasses).where(and(gte(makeupClasses.date, from), lte(makeupClasses.date, to))).orderBy(makeupClasses.date, makeupClasses.start),
  ])
  const classMap = new Map(cls.map((c) => [c.id, c]))
  const linked = [...new Set(makeups.map((m) => m.closureId).filter((x): x is string => !!x))]
  const linkedRows = linked.length ? await db.select().from(schoolClosures).where(inArray(schoolClosures.id, linked)) : []
  // คาบชดเชยที่ผูกกับการปิดในช่วงนี้ (วันที่ชดอยู่นอกช่วงก็ได้) — ใช้บอกว่าคาบที่ปิด "ชดแล้ว"
  const made = await makeupsFor(db, closures.map((c) => c.id))
  const { dayOf } = assignMissed(closures, cls, slots, made, () => '')
  const madeUpFor = made.flatMap((row) => {
    const day = dayOf.get(row.id)?.date
    return day ? [{ row, day }] : []
  })
  return {
    classes: classMap,
    schools: new Map(sch.map((s) => [s.id, s])),
    slots: slots.filter((s) => classMap.has(s.classId)),
    closures,
    appts,
    makeups: makeups.filter((m) => classMap.has(m.classId)),
    makeupFor: new Map(linkedRows.map((c) => [c.id, c])),
    madeUpFor,
  }
}

/** ปิดทั้งโรงเรียน (หรือทุกโรงเรียน) วันนี้ — ไม่รวมการลาเฉพาะห้อง */
const closureOf = (ctx: Pick<Ctx, 'closures'>, schoolId: string, date: string) =>
  ctx.closures.find((c) => !c.classId && c.fromDate <= date && date <= c.toDate && c.schoolId === schoolId) ??
  ctx.closures.find((c) => !c.classId && c.fromDate <= date && date <= c.toDate && c.schoolId === null) ??
  null
/** ลาเฉพาะห้องนี้วันนี้ (บางคาบหรือทุกคาบของห้อง) */
const classClosureOf = (ctx: Pick<Ctx, 'closures'>, classId: string, date: string) => ctx.closures.find((c) => c.classId === classId && c.fromDate <= date && date <= c.toDate) ?? null
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** ตรวจว่าห้องนี้งดสอนวันนี้ไหม (ใช้กับแจ้งเตือน/การ์ดกำลังสอน) */
export async function closedChecker(db: Db, from: string, to: string): Promise<(classId: string, date: string) => { reason: ClosureReason; note: string } | null> {
  const [closures, cls] = await Promise.all([closuresBetween(db, from, to), db.select({ id: classes.id, schoolId: classes.schoolId }).from(classes)])
  if (!closures.length) return () => null
  const school = new Map(cls.map((c) => [c.id, c.schoolId]))
  return (classId, date) => {
    const sid = school.get(classId)
    // ลาเฉพาะห้องแบบบางคาบ: ห้องนี้ยังมีสอน จึงไม่นับว่างดทั้งวัน
    const c = (sid ? closureOf({ closures }, sid, date) : null) ?? closures.find((x) => x.classId === classId && x.periods === null && x.fromDate <= date && date <= x.toDate) ?? null
    return c ? { reason: c.reason as ClosureReason, note: c.note } : null
  }
}

function planDay(ctx: Ctx, date: string, paused: boolean): DayPlan {
  const weekday = isoWeekday(date)
  type Entry = { start: string; end: string | null; slot?: SlotRow; appt?: Appointment; makeup?: MakeupRow }
  const entries: Entry[] = [
    ...(paused ? [] : ctx.slots.filter((s) => s.weekday === weekday && slotActiveOn(s, date) && classOn(ctx.classes.get(s.classId), date)).map((s) => ({ start: s.start, end: s.end, slot: s }))),
    ...ctx.appts.filter((a) => a.date === date).map((a) => ({ start: a.start, end: null, appt: a })),
    ...ctx.makeups.filter((m) => m.date === date && classOn(ctx.classes.get(m.classId), date)).map((m) => ({ start: m.start, end: m.end, makeup: m })),
  ].sort((a, b) => a.start.localeCompare(b.start))
  const stops: Stop[] = []
  // ห้องที่ลาบางคาบวันนี้: ยังสอนได้อีกกี่คาบ (คาบทั้งหมดของห้องวันนี้ − คาบที่ลา)
  const teachLeft = new Map<string, number>()
  for (const e of entries) {
    if (!e.slot) continue
    const cc = classClosureOf(ctx, e.slot.classId, date)
    if (!cc || teachLeft.has(e.slot.classId)) continue
    const total = entries.filter((x) => x.slot?.classId === e.slot!.classId).reduce((n, x) => n + slotPeriods(x.slot!), 0)
    teachLeft.set(e.slot.classId, total - Math.min(cc.periods ?? total, total))
  }
  /** เพิ่มคาบของโรงเรียน: ต่อกับจุดก่อนหน้าถ้าเป็นโรงเรียนเดียวกันและสถานะปิดเดียวกัน */
  const addSchool = (c: ClassRow, start: string, end: string, periods: number, cl: ClosureRow | null) => {
    const last = stops.at(-1)
    if (last && last.kind === 'school' && last.key === c.schoolId && (last.closed?.closureId ?? null) === (cl?.id ?? null)) {
      last.end = end
      last.periods += periods
      const same = last.classes.find((x) => x.id === c.id)
      if (same) same.periods += periods
      else last.classes.push({ id: c.id, name: c.name, periods })
      return
    }
    const sch = ctx.schools.get(c.schoolId)
    stops.push({
      kind: 'school',
      key: c.schoolId,
      name: sch?.name ?? '',
      start,
      end,
      periods,
      classes: [{ id: c.id, name: c.name, periods }],
      closed: cl ? { reason: cl.reason as ClosureReason, note: cl.note, closureId: cl.id, allSchools: cl.schoolId === null, classOnly: !!cl.classId, makeupNeeded: cl.makeupNeeded, madeUp: [] } : null,
      lat: sch?.lat ?? null,
      lng: sch?.lng ?? null,
      nav: navUrl({ lat: sch?.lat ?? null, lng: sch?.lng ?? null, name: sch?.name ?? '' }),
      countPeriods: sch?.countPeriods ?? true,
      countTrips: sch?.countTrips ?? true,
    })
  }
  for (const e of entries) {
    if (e.makeup) {
      const m = e.makeup
      const c = ctx.classes.get(m.classId)!
      const sch = ctx.schools.get(c.schoolId)
      const periods = slotPeriods(m)
      const cl = m.closureId ? ctx.makeupFor.get(m.closureId) : undefined
      const online = m.mode === 'online'
      stops.push({
        kind: 'makeup',
        key: online ? `online:${m.id}` : c.schoolId,
        name: sch?.name ?? '',
        start: m.start,
        end: m.end,
        periods,
        classes: [{ id: c.id, name: c.name, periods }],
        closed: null,
        lat: online ? null : (sch?.lat ?? null),
        lng: online ? null : (sch?.lng ?? null),
        nav: online ? (m.meetUrl ?? '') : navUrl({ lat: sch?.lat ?? null, lng: sch?.lng ?? null, name: sch?.name ?? '' }),
        countPeriods: sch?.countPeriods ?? true,
        countTrips: online ? false : (sch?.countTrips ?? true),
        makeup: { id: m.id, mode: m.mode as MakeupMode, meetUrl: m.meetUrl, forDate: m.forDate ?? (cl ? cl.fromDate : null), reason: cl ? (cl.reason as ClosureReason) : null, note: m.note || (cl?.note ?? '') },
      })
      continue
    }
    if (e.appt) {
      const a = e.appt
      stops.push({ kind: 'appointment', key: `appt:${a.id}`, name: a.title, start: a.start, end: null, periods: 0, classes: [], closed: null, lat: a.lat, lng: a.lng, nav: navUrl({ lat: a.lat, lng: a.lng, name: a.title }), countPeriods: false, countTrips: true })
      continue
    }
    const s = e.slot!
    const c = ctx.classes.get(s.classId)!
    const periods = slotPeriods(s)
    const cl = closureOf(ctx, c.schoolId, date)
    if (cl) {
      addSchool(c, s.start, s.end, periods, cl)
      continue
    }
    // ลาเฉพาะห้องบางคาบ: สอนคาบแรก ๆ ของห้องนั้นตามปกติ คาบที่เหลือ (ท้าย ๆ) เป็นคาบที่ลา
    const teach = Math.min(periods, teachLeft.get(c.id) ?? periods)
    if (teachLeft.has(c.id)) teachLeft.set(c.id, (teachLeft.get(c.id) ?? 0) - teach)
    const split = hhmm(Math.round(mins(s.start) + ((mins(s.end) - mins(s.start)) * teach) / periods))
    if (teach > 0) addSchool(c, s.start, teach === periods ? s.end : split, teach, null)
    if (teach < periods) addSchool(c, teach > 0 ? split : s.start, s.end, periods - teach, classClosureOf(ctx, c.id, date))
  }
  // คาบที่ปิด: ห้องไหนสอนชดแล้วกี่คาบ (วันที่นับให้ = เหมือนหน้าสรุปสอนชดเชย)
  // ห้องเดียวกันมีหลายช่วงในวันนั้น → นับเติมทีละช่วง ไม่นับซ้ำ
  const pool = ctx.madeUpFor.filter((m) => m.day === date).map((m) => ({ row: m.row, left: slotPeriods(m.row) }))
  for (const st of stops) {
    if (!st.closed) continue
    for (const c of st.classes) {
      let need = c.periods
      for (const m of pool) {
        if (!need) break
        if (!m.left || m.row.closureId !== st.closed.closureId || m.row.classId !== c.id) continue
        const periods = Math.min(need, m.left)
        need -= periods
        m.left -= periods
        st.closed.madeUp.push({ classId: c.id, date: m.row.date, mode: m.row.mode, periods })
      }
    }
  }
  const counted = stops.filter((s) => s.countPeriods)
  return {
    date,
    weekday,
    stops,
    periods: counted.filter((s) => !s.closed).reduce((n, s) => n + s.periods, 0),
    closedPeriods: counted.filter((s) => s.closed).reduce((n, s) => n + s.periods, 0),
    trips: countTrips(stops),
  }
}

export async function dayPlan(db: Db, date: string): Promise<DayPlan> {
  return planDay(await loadCtx(db, date, date), date, await isPaused(db))
}

// visits = ไปที่โรงเรียนนั้นกี่ครั้ง (นับแม้ตั้ง "ไม่นับการเดินทาง") — ใช้คิดค่าเดินทาง
// onlinePeriods = คาบออนไลน์ (รวมอยู่ใน periods ด้วย) — ใช้คิดค่าสอนออนไลน์
type SchoolTotal = Omit<PayDayLine, 'date' | 'classes'>

/** ยอดรายวันรายโรงเรียน (คาบที่โรงเรียน/ออนไลน์ · ครั้งที่ไป) — รวมกันได้ยอดรายโรงเรียนของ workloadRange และใช้ทำใบสรุปค่าสอนรายวัน */
function payLines(ctx: Ctx, days: DayPlan[]): PayDayLine[] {
  const out: PayDayLine[] = []
  for (const d of days) {
    const lines = new Map<string, PayDayLine>()
    const line = (id: string, name: string) => {
      const l = lines.get(id) ?? { date: d.date, id, name, periods: 0, onlinePeriods: 0, trips: 0, visits: 0, closedPeriods: 0, classes: [] }
      lines.set(id, l)
      return l
    }
    const addClasses = (l: PayDayLine, s: Stop) => {
      for (const c of s.classes) if (!l.classes.includes(c.name)) l.classes.push(c.name)
    }
    let prev: string | null = null
    for (const s of d.stops) {
      if (s.kind === 'appointment' || (s.kind === 'makeup' && s.makeup?.mode === 'online')) {
        prev = s.key
        if (s.kind === 'makeup' && s.countPeriods) {
          const schoolId = s.classes[0] ? ctx.classes.get(s.classes[0].id)?.schoolId : undefined
          const school = schoolId ? ctx.schools.get(schoolId) : undefined
          if (schoolId && school) {
            // ชดออนไลน์ก่อนไปโรงเรียนนั้นในเดือนนี้ก็ต้องนับ (สร้างแถวให้)
            const l = line(schoolId, school.name)
            l.periods += s.periods
            l.onlinePeriods += s.periods
            addClasses(l, s)
          }
        }
        continue
      }
      if (!s.countPeriods && !s.countTrips) {
        if (!s.closed) prev = s.key
        continue
      }
      const l = line(s.key, s.name)
      if (s.closed) l.closedPeriods += s.countPeriods ? s.periods : 0
      else {
        if (s.countPeriods) l.periods += s.periods
        if (s.key !== prev) l.visits++
        if (s.key !== prev && s.countTrips) l.trips++
        prev = s.key
        addClasses(l, s)
      }
    }
    out.push(...lines.values())
  }
  return out
}

/** ใบสรุปค่าสอนรายวัน (วันที่ผ่านมาแล้วในช่วงนั้น) */
export async function payDetail(db: Db, from: string, to: string, t: number): Promise<PayDayLine[]> {
  if (from > to) throw apiError('invalid_range', 'วันเริ่มต้องไม่หลังวันสิ้นสุด', 400)
  if ((Date.parse(to) - Date.parse(from)) / DAY >= MAX_RANGE_DAYS) throw apiError('invalid_range', `ดูได้ครั้งละไม่เกิน ${MAX_RANGE_DAYS} วัน`, 400)
  const ctx = await loadCtx(db, from, to)
  const today = todayBangkok(t)
  const days: DayPlan[] = []
  // ไม่สนสถานะ "พักเทอม" เหมือน workloadRange เพื่อให้ยอดรวมตรงกับการ์ดค่าสอน
  for (let d = from; d <= to && d <= today; d = addDays(d, 1)) days.push(planDay(ctx, d, false))
  return payLines(ctx, days).filter((l) => l.periods > 0 || l.visits > 0)
}

/** นับคาบและการเดินทางในช่วงวันที่ (คาบตามตารางสอนปัจจุบัน หักวันที่ปิด) */
export async function workloadRange(db: Db, from: string, to: string, t: number): Promise<WorkloadRange> {
  if (from > to) throw apiError('invalid_range', 'วันเริ่มต้องไม่หลังวันสิ้นสุด', 400)
  if ((Date.parse(to) - Date.parse(from)) / DAY >= MAX_RANGE_DAYS) throw apiError('invalid_range', `ดูได้ครั้งละไม่เกิน ${MAX_RANGE_DAYS} วัน`, 400)
  const ctx = await loadCtx(db, from, to)
  const today = todayBangkok(t)
  const days: DayPlan[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(planDay(ctx, d, false))
  const mk = (d: DayPlan, online: boolean) => d.stops.filter((s) => s.kind === 'makeup' && s.countPeriods && (!online || s.makeup?.mode === 'online')).reduce((n, s) => n + s.periods, 0)
  const sum = (xs: DayPlan[]) => ({
    periods: xs.reduce((n, d) => n + d.periods, 0),
    trips: xs.reduce((n, d) => n + d.trips, 0),
    closedPeriods: xs.reduce((n, d) => n + d.closedPeriods, 0),
    makeupPeriods: xs.reduce((n, d) => n + mk(d, false), 0),
    onlinePeriods: xs.reduce((n, d) => n + mk(d, true), 0),
  })
  const bySchool = new Map<string, SchoolTotal>()
  for (const l of payLines(ctx, days.filter((x) => x.date <= today))) {
    const row = bySchool.get(l.id) ?? { id: l.id, name: l.name, periods: 0, onlinePeriods: 0, trips: 0, visits: 0, closedPeriods: 0 }
    row.periods += l.periods
    row.onlinePeriods += l.onlinePeriods
    row.trips += l.trips
    row.visits += l.visits
    row.closedPeriods += l.closedPeriods
    bySchool.set(l.id, row)
  }
  return { from, to, today, days, done: sum(days.filter((d) => d.date <= today)), planned: sum(days), bySchool: [...bySchool.values()].sort((a, b) => a.name.localeCompare(b.name, 'th')) }
}

/** เป้าคาบต่อสัปดาห์ เทียบกับคาบในตารางสอน */
export async function workloadTargets(db: Db, today = todayBangkok(Date.now())): Promise<WorkloadTargets> {
  const [cls, sch, slots] = await Promise.all([activeClasses(db), db.select({ id: schools.id, name: schools.name, countPeriods: schools.countPeriods, countTrips: schools.countTrips, navLeadMinutes: schools.navLeadMinutes }).from(schools), allSlots(db)])
  const out: WorkloadTargets['schools'] = []
  for (const s of sch.sort((a, b) => a.name.localeCompare(b.name, 'th'))) {
    const rows = cls
      .filter((c) => c.schoolId === s.id)
      .map((c) => {
        const mine = slots.filter((x) => x.classId === c.id && slotActiveOn(x, today))
        return { id: c.id, name: c.name, target: c.weeklyPeriods, scheduled: mine.reduce((n, x) => n + slotPeriods(x), 0), slots: mine.map((x) => ({ id: x.id, weekday: x.weekday, start: x.start, end: x.end, periods: slotPeriods(x), custom: x.periods !== null })) }
      })
    if (!rows.length) continue
    out.push({ id: s.id, name: s.name, countPeriods: s.countPeriods, countTrips: s.countTrips, classes: rows, target: rows.reduce((n, r) => n + (r.target ?? 0), 0), scheduled: rows.reduce((n, r) => n + r.scheduled, 0) })
  }
  const counted = out.filter((s) => s.countPeriods)
  return { schools: out, target: counted.reduce((n, s) => n + s.target, 0), scheduled: counted.reduce((n, s) => n + s.scheduled, 0) }
}

/** ตั้งรายโรงเรียน: นับคาบ / นับการเดินทาง */
export async function setSchoolCounting(db: Db, schoolId: string, v: { countPeriods: boolean; countTrips: boolean }): Promise<void> {
  const r = await db.update(schools).set(v).where(eq(schools.id, schoolId)).returning({ id: schools.id })
  if (!r.length) throw apiError('school_not_found', 'ไม่พบโรงเรียนนี้', 404)
}

export async function setSchoolNavLead(db: Db, schoolId: string, navLeadMinutes: number | null): Promise<void> {
  const r = await db.update(schools).set({ navLeadMinutes }).where(eq(schools.id, schoolId)).returning({ id: schools.id })
  if (!r.length) throw apiError('school_not_found', 'ไม่พบโรงเรียนนี้', 404)
}

export async function setWeeklyPeriods(db: Db, classId: string, weeklyPeriods: number | null): Promise<void> {
  const r = await db.update(classes).set({ weeklyPeriods }).where(eq(classes.id, classId)).returning({ id: classes.id })
  if (!r.length) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
}
export async function setSlotPeriods(db: Db, slotId: string, periods: number | null): Promise<void> {
  const r = await db.update(timetableSlots).set({ periods }).where(eq(timetableSlots.id, slotId)).returning({ id: timetableSlots.id })
  if (!r.length) throw apiError('slot_not_found', 'ไม่พบคาบนี้', 404)
}

// ---------- ปิดโรงเรียน ----------
export async function listClosures(db: Db, from: string): Promise<Closure[]> {
  const rows = await db
    .select({ c: schoolClosures, schoolName: schools.name, className: classes.name })
    .from(schoolClosures)
    .leftJoin(schools, eq(schools.id, schoolClosures.schoolId))
    .leftJoin(classes, eq(classes.id, schoolClosures.classId))
    .where(gte(schoolClosures.toDate, from))
    .orderBy(asc(schoolClosures.fromDate))
  return rows.map(({ c, schoolName, className }) => ({
    id: c.id,
    schoolId: c.schoolId,
    schoolName: schoolName ?? null,
    classId: c.classId,
    className: c.classId ? (className ?? null) : null,
    periods: c.periods,
    from: c.fromDate,
    to: c.toDate,
    reason: c.reason as ClosureReason,
    note: c.note,
    createdAt: c.createdAt,
  }))
}

export async function createClosure(db: Db, input: ClosureInput, t: number): Promise<string> {
  let schoolName: string | null = null
  let schoolId = input.schoolId
  let className: string | null = null
  if (input.classId) {
    // ลาเฉพาะห้อง: โรงเรียนตามห้องนั้นเสมอ
    const [k] = await db.select({ name: classes.name, schoolId: classes.schoolId }).from(classes).where(eq(classes.id, input.classId))
    if (!k) throw apiError('class_not_found', 'ไม่พบห้องนี้', 404)
    schoolId = k.schoolId
    className = k.name
    const same = await closuresBetween(db, input.from, input.to)
    if (same.some((c) => !c.classId && (c.schoolId === null || c.schoolId === schoolId))) throw apiError('already_closed', 'วันนั้นปิดทั้งโรงเรียนอยู่แล้ว', 409)
    if (same.some((c) => c.classId === input.classId)) throw apiError('already_closed', 'ห้องนี้ลาวันนั้นไว้แล้ว — ยกเลิกของเดิมก่อน', 409)
  }
  if (schoolId) {
    const [s] = await db.select({ name: schools.name }).from(schools).where(eq(schools.id, schoolId))
    if (!s) throw apiError('school_not_found', 'ไม่พบโรงเรียนนี้', 404)
    schoolName = s.name
  }
  const id = newId()
  let announcementIds: string[] = []
  if (input.notifyStudents) {
    const cls = input.classId ? [{ id: input.classId }] : (await activeClasses(db)).filter((c) => !schoolId || c.schoolId === schoolId)
    const what = input.classId ? `${className}${input.periods ? ` งด ${input.periods} คาบ` : ''}` : (schoolName ?? 'ทุกโรงเรียน')
    if (cls.length)
      announcementIds = await createAnnouncements(
        db,
        cls.map((c) => c.id),
        { title: `งดเรียน ${dateText(input.from, input.to)}`, body: `${what}: ${closureText(input)}`, pinned: true, expiresOn: input.to },
        t,
      )
  }
  await db.insert(schoolClosures).values({
    id,
    schoolId,
    classId: input.classId,
    periods: input.classId ? input.periods : null,
    fromDate: input.from,
    toDate: input.to,
    reason: input.reason,
    note: input.note,
    announcementIds,
    makeupNeeded: true, // ทุกเหตุผลต้องชดเชย (รวมวันหยุดราชการ) · เปลี่ยนเป็น "ไม่ต้องชดเชย" ได้ทีละรายการ
    createdAt: t,
  })
  return id
}

export async function deleteClosure(db: Db, id: string): Promise<void> {
  // คาบชดเชยที่ผูกไว้ยังอยู่ (นับเป็นคาบสอนปกติ) แค่ไม่ผูกกับการปิดนี้แล้ว
  await db.update(makeupClasses).set({ closureId: null }).where(eq(makeupClasses.closureId, id))
  const [c] = await db.delete(schoolClosures).where(eq(schoolClosures.id, id)).returning()
  if (!c) throw apiError('closure_not_found', 'ไม่พบรายการปิดนี้', 404)
  if (c.announcementIds.length) await db.delete(announcements).where(inArray(announcements.id, c.announcementIds))
}

// ---------- สถานที่ ----------
/** ลิงก์ย่อ (maps.app.goo.gl ฯลฯ) ไม่มีพิกัดในตัว → ตามลิงก์ไปหาปลายทาง (ไม่เกิน 4 ครั้ง) */
async function resolvePlace(mapUrl: string): Promise<{ lat: number; lng: number } | null> {
  const direct = parsePlace(mapUrl)
  if (direct || !/^https:\/\//.test(mapUrl)) return direct
  let url = mapUrl
  try {
    for (let i = 0; i < 4; i++) {
      const host = new URL(url).hostname
      if (!/(^|\.)(goo\.gl|google\.[a-z.]+|g\.co|apple\.com)$/.test(host)) return null
      const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0' } })
      const next = res.headers.get('location')
      if (!next) {
        const body = res.status === 200 ? (await res.text()).slice(0, 200_000) : ''
        return parsePlace(body.match(/https:\/\/www\.google\.[^"'\s]*\/maps[^"'\s]*/)?.[0] ?? '') ?? parsePlace(body.match(/!3d-?\d+\.\d+!4d-?\d+\.\d+/)?.[0] ?? '')
      }
      url = new URL(next, url).toString()
      const p = parsePlace(url)
      if (p) return p
    }
  } catch {
    return null
  }
  return null
}

export async function listPlaces(db: Db): Promise<SchoolPlace[]> {
  const used = new Set((await activeClasses(db)).map((c) => c.schoolId))
  const rows = await db.select({ id: schools.id, name: schools.name, mapUrl: schools.mapUrl, lat: schools.lat, lng: schools.lng, navLeadMinutes: schools.navLeadMinutes }).from(schools).orderBy(schools.name)
  return rows.filter((r) => used.has(r.id))
}

export async function setSchoolPlace(db: Db, schoolId: string, mapUrl: string): Promise<SchoolPlace> {
  const p = mapUrl ? await resolvePlace(mapUrl) : null
  const [r] = await db
    .update(schools)
    .set({ mapUrl: mapUrl || null, lat: p?.lat ?? null, lng: p?.lng ?? null })
    .where(eq(schools.id, schoolId))
    .returning({ id: schools.id, name: schools.name, mapUrl: schools.mapUrl, lat: schools.lat, lng: schools.lng, navLeadMinutes: schools.navLeadMinutes })
  if (!r) throw apiError('school_not_found', 'ไม่พบโรงเรียนนี้', 404)
  return r
}

// ---------- นัดพิเศษ ----------
export async function listAppointments(db: Db, from: string): Promise<Appointment[]> {
  return db
    .select({ id: teacherAppointments.id, date: teacherAppointments.date, start: teacherAppointments.start, title: teacherAppointments.title, mapUrl: teacherAppointments.mapUrl, lat: teacherAppointments.lat, lng: teacherAppointments.lng })
    .from(teacherAppointments)
    .where(gte(teacherAppointments.date, from))
    .orderBy(teacherAppointments.date, teacherAppointments.start)
}
export async function createAppointment(db: Db, input: AppointmentInput, t: number): Promise<string> {
  const p = input.mapUrl ? await resolvePlace(input.mapUrl) : null
  const id = newId()
  await db.insert(teacherAppointments).values({ id, date: input.date, start: input.start, title: input.title, mapUrl: input.mapUrl || null, lat: p?.lat ?? null, lng: p?.lng ?? null, createdAt: t })
  return id
}
export async function deleteAppointment(db: Db, id: string): Promise<void> {
  const r = await db.delete(teacherAppointments).where(eq(teacherAppointments.id, id)).returning({ id: teacherAppointments.id })
  if (!r.length) throw apiError('appointment_not_found', 'ไม่พบนัดนี้', 404)
}

// ---------- สอนชดเชย ----------
const thaiDay = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

export async function createMakeups(db: Db, input: MakeupInput, t: number): Promise<string[]> {
  if (input.mode === 'online' && input.meetUrl && !/^https:\/\//.test(input.meetUrl)) throw apiError('invalid_request', 'ลิงก์ต้องขึ้นต้นด้วย https://', 400)
  const [closure] = input.closureId ? await db.select().from(schoolClosures).where(eq(schoolClosures.id, input.closureId)) : []
  if (input.closureId && !closure) throw apiError('closure_not_found', 'ไม่พบรายการปิดนี้', 404)
  const ids = [...new Set(input.classIds)]
  const cls = await db.select({ id: classes.id }).from(classes).where(and(inArray(classes.id, ids), eq(classes.archived, false)))
  if (cls.length !== ids.length) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  // ชดได้ไม่เกินคาบที่ขาดของวันนั้น (ตรวจครบทุกห้องก่อนบันทึก)
  const fits = new Map(closure ? await fitMissed(db, closure, ids, input) : [])
  let annIds: string[] = []
  if (input.notifyStudents) {
    const where = input.mode === 'online' ? `ออนไลน์ทาง Google Meet${input.meetUrl ? `\n${input.meetUrl}` : ' (ครูจะส่งลิงก์ให้)'}` : 'ที่โรงเรียน (เรียนในห้องตามปกติ)'
    annIds = await createAnnouncements(db, ids, { title: `สอนชดเชย ${thaiDay.format(Date.parse(input.date))} ${input.start}–${input.end}`, body: where, pinned: true, expiresOn: input.date }, t)
  }
  const out: string[] = []
  for (const [i, classId] of ids.entries()) {
    const id = newId()
    await db.insert(makeupClasses).values({
      id,
      closureId: input.closureId,
      classId,
      date: input.date,
      start: input.start,
      end: input.end,
      mode: input.mode,
      meetUrl: input.mode === 'online' ? input.meetUrl || null : null,
      forDate: fits.get(classId)?.date ?? input.forDate,
      note: input.note,
      periods: fits.get(classId)?.periods ?? input.periods,
      announcementId: annIds[i] ?? null,
      createdAt: t,
    })
    out.push(id)
  }
  return out
}

/** คาบที่งดของแต่ละห้องในแต่ละวันของการปิด ตามตารางที่ใช้ในวันนั้น */
function closedDays(c: ClosureRow, cls: ClassRow[], slots: SlotRow[]): { classId: string; date: string; periods: number; minutes: number }[] {
  const out = new Map<string, { classId: string; date: string; periods: number; minutes: number }>()
  for (let d = c.fromDate; d <= c.toDate; d = addDays(d, 1)) {
    const wd = isoWeekday(d)
    for (const sl of slots) {
      if (sl.weekday !== wd || !slotActiveOn(sl, d)) continue
      const k = cls.find((x) => x.id === sl.classId)
      if (!k || !classOn(k, d) || (c.schoolId && k.schoolId !== c.schoolId) || (c.classId && k.id !== c.classId)) continue
      const x = out.get(`${k.id}|${d}`) ?? { classId: k.id, date: d, periods: 0, minutes: 0 }
      x.periods += slotPeriods(sl)
      x.minutes += mins(sl.end) - mins(sl.start)
      out.set(`${k.id}|${d}`, x)
    }
  }
  return [...out.values()]
}
/** ลาบางคาบ: งดเท่าที่ลา (ไม่เกินคาบของห้องวันนั้น) */
const closedCount = (c: ClosureRow, periods: number) => (c.classId && c.periods ? Math.min(periods, c.periods) : periods)
/** ลาเฉพาะห้องในวันที่ปิดทั้งโรงเรียนอยู่แล้ว → นับที่การปิดโรงเรียน (ไม่นับซ้ำ) */
const coveredBySchool = (c: ClosureRow, all: ClosureRow[]) =>
  !!c.classId && all.some((x) => !x.classId && (x.schoolId === null || x.schoolId === c.schoolId) && x.fromDate <= c.fromDate && c.fromDate <= x.toDate)
async function makeupsFor(db: Db, closureIds: string[]): Promise<MakeupRow[]> {
  const out: MakeupRow[] = []
  for (let i = 0; i < closureIds.length; i += 90) out.push(...(await db.select().from(makeupClasses).where(inArray(makeupClasses.closureId, closureIds.slice(i, i + 90))).orderBy(makeupClasses.date, makeupClasses.start)))
  return out
}

export async function missedDays(db: Db, closures: ClosureRow[]): Promise<{ days: MissedDay[]; dayOf: Map<string, MissedDay> }> {
  if (!closures.length) return { days: [], dayOf: new Map() }
  const [cls, sch, slots, made] = await Promise.all([
    historyClasses(db),
    db.select({ id: schools.id, name: schools.name }).from(schools),
    historySlots(db),
    makeupsFor(db, closures.map((c) => c.id)),
  ])
  return assignMissed(closures, cls, slots, made, (id) => sch.find((s) => s.id === id)?.name ?? '')
}
/** คาบที่ขาดแยก ห้อง × วัน และคาบชดแต่ละครั้งนับให้วันไหน (ไม่ได้ระบุวัน → เติมวันแรกที่ยังไม่ครบ) */
function assignMissed(closures: ClosureRow[], cls: ClassRow[], slots: SlotRow[], made: MakeupRow[], schoolName: (id: string) => string): { days: MissedDay[]; dayOf: Map<string, MissedDay> } {
  const days: MissedDay[] = []
  const dayOf = new Map<string, MissedDay>()
  for (const c of closures) {
    if (coveredBySchool(c, closures)) continue
    const mine: MissedDay[] = closedDays(c, cls, slots).map((x) => {
      const k = cls.find((y) => y.id === x.classId)!
      return {
        closureId: c.id,
        classId: k.id,
        className: k.name,
        schoolId: k.schoolId,
        schoolName: schoolName(k.schoolId),
        date: x.date,
        reason: c.reason as ClosureReason,
        note: c.note,
        needed: c.makeupNeeded,
        closed: closedCount(c, x.periods),
        madeUp: 0,
        minutesPerPeriod: x.minutes / x.periods,
      }
    })
    const linked = made.filter((m) => m.closureId === c.id)
    // ที่ระบุวันไว้ก่อน แล้วค่อยเติมที่ไม่ระบุ
    const named = (m: MakeupRow) => mine.find((d) => d.classId === m.classId && d.date === m.forDate)
    for (const m of [...linked.filter(named), ...linked.filter((x) => !named(x))]) {
      const own = mine.filter((d) => d.classId === m.classId)
      const day = named(m) ?? own.find((d) => missedLeft(d) > 0) ?? own.at(-1)
      if (!day) continue
      day.madeUp += slotPeriods(m)
      dayOf.set(m.id, day)
    }
    days.push(...mine)
  }
  return { days, dayOf }
}

/** คาบที่ขาดทั้งเทอม (รวมวันปิดที่ตั้งไว้ล่วงหน้า) — ให้ครูเลือกว่าจะชดของวันไหน */
export async function termMissedDays(db: Db): Promise<MissedDay[]> {
  const term = await currentTerm(db)
  const { days } = await missedDays(db, await closuresBetween(db, todayBangkok(term.startedAt), '9999-12-31'))
  return days.sort((a, b) => a.date.localeCompare(b.date) || a.className.localeCompare(b.className, 'th'))
}

/** ชดแต่ละห้องนับให้วันไหน กี่คาบ · เกินคาบที่ขาด = ไม่ให้บันทึก */
async function fitMissed(db: Db, closure: ClosureRow, classIds: string[], input: MakeupInput): Promise<[string, { date: string; periods: number }][]> {
  const { days } = await missedDays(db, [closure])
  return classIds.map((id) => {
    const own = days.filter((d) => d.classId === id)
    const need = (d: MissedDay) => input.periods ?? makeupPeriods(input, d.minutesPerPeriod)
    const day = input.forDate ? own.find((d) => d.date === input.forDate) : (own.find((d) => need(d) <= missedLeft(d)) ?? own.find((d) => missedLeft(d) > 0) ?? own[0])
    if (!day) throw apiError('not_missed', 'ห้องที่เลือกไม่ได้ขาดสอนในวันนั้น', 400)
    const left = missedLeft(day)
    if (!left) throw apiError('makeup_over', `${day.className} ชดของวันที่ ${thaiDate.format(Date.parse(day.date))} ครบแล้ว (${day.closed} คาบ)`, 400)
    if (need(day) > left) throw apiError('makeup_over', `${day.className} ยังขาดของวันที่ ${thaiDate.format(Date.parse(day.date))} อยู่ ${left} คาบ แต่ครั้งนี้ ${need(day)} คาบ ลดเวลาหรือจำนวนคาบลง`, 400)
    return [id, { date: day.date, periods: need(day) }]
  })
}

/** คาบสอนชดเชยตั้งแต่วันที่ from (ย้อนหลังและล่วงหน้า) */
export async function listMakeups(db: Db, from: string): Promise<MakeupItem[]> {
  return makeupItems(db, and(gte(makeupClasses.date, from), eq(classes.archived, false)))
}
export async function makeupItems(db: Db, where: SQL | undefined): Promise<MakeupItem[]> {
  const rows = await db
    .select({ m: makeupClasses, className: classes.name, schoolName: schools.name, cReason: schoolClosures.reason, cNote: schoolClosures.note })
    .from(makeupClasses)
    .innerJoin(classes, eq(classes.id, makeupClasses.classId))
    .innerJoin(schools, eq(schools.id, classes.schoolId))
    .leftJoin(schoolClosures, eq(schoolClosures.id, makeupClasses.closureId))
    .where(where)
    .orderBy(makeupClasses.date, makeupClasses.start)
  return rows.map(({ m, className, schoolName, cReason, cNote }) => ({
    id: m.id,
    classId: m.classId,
    className,
    schoolName,
    date: m.date,
    start: m.start,
    end: m.end,
    periods: slotPeriods(m),
    mode: m.mode as MakeupMode,
    meetUrl: m.meetUrl,
    videoUrls: splitClips(m.videoUrl),
    forDate: m.forDate,
    note: m.note,
    closure: cReason ? { reason: cReason as ClosureReason, note: cNote ?? '' } : null,
  }))
}

export async function deleteMakeup(db: Db, bucket: R2Bucket, id: string): Promise<void> {
  const files = await db.delete(makeupEvidence).where(eq(makeupEvidence.makeupId, id)).returning({ key: makeupEvidence.key })
  if (files.length) await removeFiles(db, bucket, files.map((f) => f.key))
  const [m] = await db.delete(makeupClasses).where(eq(makeupClasses.id, id)).returning()
  if (!m) throw apiError('makeup_not_found', 'ไม่พบคาบชดเชยนี้', 404)
  if (m.announcementId) await db.delete(announcements).where(eq(announcements.id, m.announcementId))
}

export async function setMakeupNeeded(db: Db, closureId: string, needed: boolean): Promise<void> {
  const r = await db.update(schoolClosures).set({ makeupNeeded: needed }).where(eq(schoolClosures.id, closureId)).returning({ id: schoolClosures.id })
  if (!r.length) throw apiError('closure_not_found', 'ไม่พบรายการปิดนี้', 404)
}

/** คาบชดเชยคงค้าง: การปิดที่ทับช่วงวันที่ → คาบที่งดของแต่ละห้อง (ตามตารางที่ใช้ในวันนั้น) เทียบกับคาบชดเชยที่ผูกไว้ */
export async function makeupSummary(db: Db, from: string, to: string): Promise<MakeupSummary> {
  const closures = await closuresBetween(db, from, to)
  const [cls, sch, slots] = await Promise.all([activeClasses(db), db.select({ id: schools.id, name: schools.name, countPeriods: schools.countPeriods }).from(schools), allSlots(db)])
  const made = await makeupsFor(db, closures.map((c) => c.id))
  const school = new Map(sch.map((s) => [s.id, s]))
  const out: MakeupSummary['closures'] = []
  for (const c of closures) {
    if (coveredBySchool(c, closures)) continue
    const rows = new Map<string, { id: string; name: string; schoolName: string; closed: number; madeUp: number; online: number }>()
    const blank = (k: ClassRow) => ({ id: k.id, name: k.name, schoolName: school.get(k.schoolId)?.name ?? '', closed: 0, madeUp: 0, online: 0 })
    for (const x of closedDays(c, cls, slots)) {
      const k = cls.find((y) => y.id === x.classId)!
      if (school.get(k.schoolId)?.countPeriods === false) continue
      const row = rows.get(k.id) ?? blank(k)
      row.closed += x.periods
      rows.set(k.id, row)
    }
    for (const r of rows.values()) r.closed = closedCount(c, r.closed)
    for (const m of made.filter((x) => x.closureId === c.id)) {
      const k = cls.find((x) => x.id === m.classId)
      if (!k) continue
      const row = rows.get(k.id) ?? blank(k)
      row.madeUp += slotPeriods(m)
      if (m.mode === 'online') row.online += slotPeriods(m)
      rows.set(k.id, row)
    }
    if (!rows.size) continue
    out.push({
      id: c.id,
      schoolName: c.schoolId ? (school.get(c.schoolId)?.name ?? null) : null,
      from: c.fromDate,
      to: c.toDate,
      reason: c.reason as ClosureReason,
      note: c.note,
      makeupNeeded: c.makeupNeeded,
      classes: [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'th')),
    })
  }
  const all = out.flatMap((c) => c.classes.map((r) => ({ ...r, needed: c.makeupNeeded })))
  return {
    closures: out,
    totals: {
      closed: all.reduce((n, r) => n + r.closed, 0),
      madeUp: all.reduce((n, r) => n + r.madeUp, 0),
      online: all.reduce((n, r) => n + r.online, 0),
      notNeeded: all.filter((r) => !r.needed).reduce((n, r) => n + r.closed, 0),
      owed: all.filter((r) => r.needed).reduce((n, r) => n + Math.max(0, r.closed - r.madeUp), 0),
    },
  }
}

/** คาบที่ยังต้องสอนชดเชยทั้งเทอม (ตั้งแต่เปิดเทอม รวมวันปิดที่นัดไว้ล่วงหน้า) · ไม่นับการปิดที่ "ไม่ต้องชดเชย" */
export async function owedMakeups(db: Db): Promise<OwedMakeups> {
  const term = await currentTerm(db)
  const sum = await makeupSummary(db, todayBangkok(term.startedAt), '9999-12-31')
  const bySchool = new Map<string, OwedMakeups['schools'][number]>()
  for (const c of sum.closures) {
    if (!c.makeupNeeded) continue
    for (const r of c.classes) {
      const owed = r.closed - r.madeUp
      if (owed <= 0) continue
      const s = bySchool.get(r.schoolName) ?? { name: r.schoolName, owed: 0, classes: [] }
      bySchool.set(r.schoolName, s)
      let k = s.classes.find((x) => x.id === r.id)
      if (!k) s.classes.push((k = { id: r.id, name: r.name, owed: 0, closures: [] }))
      k.owed += owed
      s.owed += owed
      k.closures.push({ id: c.id, from: c.from, to: c.to, reason: c.reason, note: c.note, closed: r.closed, madeUp: r.madeUp })
    }
  }
  const schoolsOut = [...bySchool.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'))
  for (const s of schoolsOut) s.classes.sort((a, b) => a.name.localeCompare(b.name, 'th'))
  return { total: schoolsOut.reduce((n, s) => n + s.owed, 0), schools: schoolsOut }
}

/** คาบชดเชยของวันนี้ (ใช้กับแจ้งเตือนครู) */
export async function makeupsOn(db: Db, date: string) {
  const rows = await db
    .select({ id: makeupClasses.id, classId: makeupClasses.classId, start: makeupClasses.start, end: makeupClasses.end, mode: makeupClasses.mode, meetUrl: makeupClasses.meetUrl, videoUrl: makeupClasses.videoUrl })
    .from(makeupClasses)
    .innerJoin(classes, eq(classes.id, makeupClasses.classId))
    .where(and(eq(makeupClasses.date, date), eq(classes.archived, false)))
  return rows.map(({ videoUrl, ...m }) => ({ ...m, videoUrls: splitClips(videoUrl) }))
}
