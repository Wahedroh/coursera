import { eq, sql } from 'drizzle-orm'
import { todayBangkok } from '../../shared/attendance'
import { weekStartBangkok } from '../../shared/quests'
import { bangkokClock, currentSlot, rangesOverlap, slotActiveOn, nextClassStart, slotTimes, upcomingSlots, type PublishInput, type Slot, type SlotInput } from '../../shared/timetable'
import { newId, type Db } from '../db/client'
import { classes, settings, timetableSlots } from '../db/schema'
import { apiError } from '../http'
import { closedChecker, makeupsOn } from '../workload/service'

const PAUSE_KEY = 'timetable_paused'

/** ทุกคาบในตารางสอน (ทุกช่วงเวลา · เฉพาะห้องที่ยังใช้งาน) */
export async function listAllSlots(db: Db): Promise<Slot[]> {
  return db
    .select({ id: timetableSlots.id, classId: timetableSlots.classId, weekday: timetableSlots.weekday, start: timetableSlots.start, end: timetableSlots.end, periods: timetableSlots.periods, validFrom: timetableSlots.validFrom, validTo: timetableSlots.validTo })
    .from(timetableSlots)
    .innerJoin(classes, eq(classes.id, timetableSlots.classId))
    .where(eq(classes.archived, false))
    .orderBy(timetableSlots.weekday, timetableSlots.start)
}

/** คาบที่ใช้อยู่ในวันที่ date (ค่าเริ่มต้น = วันนี้) */
export async function listSlots(db: Db, date = todayBangkok(Date.now())): Promise<Slot[]> {
  return (await listAllSlots(db)).filter((s) => slotActiveOn(s, date))
}

export async function addSlot(db: Db, input: SlotInput, t: number): Promise<string> {
  const [c] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, input.classId))
  if (!c) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  const range = { validFrom: input.validFrom ?? null, validTo: null }
  const clash = (await listAllSlots(db)).find((s) => s.weekday === input.weekday && s.start < input.end && input.start < s.end && rangesOverlap(s, range))
  if (clash) throw apiError('slot_overlap', 'เวลานี้ซ้อนกับคาบอื่นในวันเดียวกัน', 409)
  const id = newId()
  await db.insert(timetableSlots).values({ id, classId: input.classId, weekday: input.weekday, start: input.start, end: input.end, validFrom: range.validFrom, createdAt: t })
  return id
}

/** เลิกใช้คาบนี้ตั้งแต่วันที่ from (คาบก่อนหน้านั้นยังนับในยอดย้อนหลัง) · ถ้ายังไม่เคยเริ่มใช้ = ลบทิ้ง */
export async function endSlot(db: Db, id: string, from: string): Promise<'ended' | 'deleted'> {
  const [s] = await db.select().from(timetableSlots).where(eq(timetableSlots.id, id))
  if (!s) throw apiError('slot_not_found', 'ไม่พบคาบนี้', 404)
  if (s.validFrom && s.validFrom >= from) {
    await db.delete(timetableSlots).where(eq(timetableSlots.id, id))
    return 'deleted'
  }
  const validTo = new Date(Date.parse(`${from}T00:00:00Z`) - 86400_000).toISOString().slice(0, 10)
  await db.update(timetableSlots).set({ validTo }).where(eq(timetableSlots.id, id))
  return 'ended'
}

export async function deleteSlot(db: Db, id: string): Promise<void> {
  const r = await db.delete(timetableSlots).where(eq(timetableSlots.id, id)).returning({ id: timetableSlots.id })
  if (!r.length) throw apiError('slot_not_found', 'ไม่พบคาบนี้', 404)
}

export async function isPaused(db: Db): Promise<boolean> {
  const [r] = await db.select().from(settings).where(eq(settings.key, PAUSE_KEY))
  return r?.value === 'true'
}
export async function setPaused(db: Db, paused: boolean): Promise<void> {
  const value = paused ? 'true' : 'false'
  await db.insert(settings).values({ key: PAUSE_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
}

export type TimetableNow = {
  paused: boolean
  hasSlots: boolean
  current: (Slot & { startAt: number; endAt: number }) | null
  upcoming: (Slot & { startAt: number; endAt: number })[]
  /** คาบที่ผ่านไปแล้วในสัปดาห์นี้แต่ยังไม่ได้เช็กชื่อ */
  missingAttendance: { classId: string; date: string; weekday: number }[]
  /** คาบนี้: วันนี้เปิดเช็กชื่อแล้วหรือยัง */
  currentDayId: string | null
}

export async function timetableNow(db: Db, t: number): Promise<TimetableNow> {
  const slots = await listSlots(db, todayBangkok(t))
  const paused = await isPaused(db)
  if (!slots.length || paused) return { paused, hasSlots: slots.length > 0, current: null, upcoming: [], missingAttendance: [], currentDayId: null }
  // วันที่โรงเรียนปิด/งดสอน: ไม่นับเป็นคาบที่กำลังสอน/คาบถัดไป/ลืมเช็กชื่อ
  const closed = await closedChecker(db, todayBangkok(t - 7 * 86400_000), todayBangkok(t + 8 * 86400_000))
  const dateOf = (at: number) => todayBangkok(at)
  // คาบสอนชดเชยที่นัดไว้วันนี้
  const clock = bangkokClock(t)
  const makeups = (await makeupsOn(db, todayBangkok(t))).map((m) => {
    const occ = slotTimes(m, clock.dayStart)
    return { id: `mk:${m.id}`, classId: m.classId, weekday: clock.weekday, start: m.start, end: m.end, startAt: occ.start, endAt: occ.end }
  })
  const cur = currentSlot(slots, t)
  let current = cur && !closed(cur.classId, dateOf(cur.startAt)) ? cur : null
  if (!current) {
    // คาบสอนชดเชยที่กำลังสอนอยู่
    current = makeups.find((m) => m.startAt <= t && t < m.endAt) ?? null
  }
  const upcoming = [...upcomingSlots(slots, t, 12).filter((s) => !closed(s.classId, dateOf(s.startAt))), ...makeups.filter((m) => m.startAt > t)]
    .sort((a, b) => a.startAt - b.startAt)
    .slice(0, 12)
  // คาบในสัปดาห์นี้ที่จบแล้ว (หรือกำลังสอน) แต่ยังไม่มีวันเช็กชื่อ
  const mon = weekStartBangkok(t)
  const days = await db.all<{ classId: string; date: string; id: string }>(sql`
    SELECT class_id AS classId, date, id FROM attendance_days WHERE date >= ${todayBangkok(mon)} AND date <= ${todayBangkok(t)}`)
  const has = new Map(days.map((d) => [`${d.classId}|${d.date}`, d.id]))
  const { weekday } = clock
  const missingAttendance: TimetableNow['missingAttendance'] = []
  for (const s of slots) {
    if (s.weekday > weekday) continue
    const dayStart = mon + (s.weekday - 1) * 86400_000
    if (slotTimes(s, dayStart).end > t) continue
    const date = todayBangkok(dayStart + 12 * 3600_000)
    if (!has.has(`${s.classId}|${date}`) && !closed(s.classId, date)) missingAttendance.push({ classId: s.classId, date, weekday: s.weekday })
  }
  const currentDayId = current ? (has.get(`${current.classId}|${todayBangkok(t)}`) ?? null) : null
  return { paused, hasSlots: true, current, upcoming, missingAttendance, currentDayId }
}

/**
 * เวลาเผยแพร่ของแต่ละห้องตามที่ครูเลือก
 * คืน published (เผยแพร่เลยไหม) และ publishAt (ตั้งเวลา) · ห้องที่ไม่มีตารางสอน + "คาบถัดไป" = เผยแพร่ทันที
 */
export async function resolvePublish(db: Db, classIds: string[], p: PublishInput | undefined, t: number): Promise<Map<string, { published: boolean; publishAt: number | null }>> {
  const out = new Map<string, { published: boolean; publishAt: number | null }>()
  const mode = p?.publishMode ?? 'now'
  const slots = mode === 'next-period' ? await listSlots(db, todayBangkok(t)) : []
  for (const id of classIds) {
    if (mode === 'draft') out.set(id, { published: false, publishAt: null })
    else if (mode === 'at') {
      if (!p?.publishAt) throw apiError('invalid_request', 'กรุณาเลือกวันเวลาที่จะเผยแพร่', 400)
      out.set(id, p.publishAt <= t ? { published: true, publishAt: null } : { published: false, publishAt: p.publishAt })
    } else if (mode === 'next-period') {
      const at = nextClassStart(slots, id, t)
      out.set(id, at === null ? { published: true, publishAt: null } : { published: false, publishAt: at })
    } else out.set(id, { published: true, publishAt: null })
  }
  return out
}

/** กำหนดส่งตามที่ครูเลือกตอนคัดลอก: เท่าเดิม · คาบถัดไปของห้องนั้น (หลังเวลาเผยแพร่) · ไม่มี */
export async function nextStartFor(db: Db, classId: string, after: number): Promise<number | null> {
  return nextClassStart(await listSlots(db), classId, after)
}

