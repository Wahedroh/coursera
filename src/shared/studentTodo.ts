import type { StudentAnnouncement } from './announcements'
import type { StudentAssignment } from './assignments'
import { thaiDay, todayBangkok } from './attendance'
import { baht } from './fees'
import type { PracticeSet } from './practice'
import { REMEDIAL_STATUS_LABEL } from './remedial'
import type { StudentHomeCards } from './studentHome'

/** งานค้าง: ใกล้กำหนดก่อน (ไม่มีกำหนดไว้ท้าย) · แยกงานที่เลยกำหนด */
export function sortPending(items: StudentAssignment[], now = Date.now()) {
  const byDue = (a: StudentAssignment, b: StudentAssignment) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)
  const open = items.filter((a) => a.dueAt === null || a.dueAt >= now).sort(byDue)
  const overdue = items.filter((a) => a.dueAt !== null && a.dueAt < now).sort((a, b) => b.dueAt! - a.dueAt!)
  return { open, overdue }
}

const hm = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' })
const dm = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' })
/** ห่างกันกี่วันตามปฏิทินไทย (0 = วันนี้ · 1 = พรุ่งนี้ · -1 = เมื่อวาน) */
const dayGap = (t: number, now: number) => Math.round((Date.parse(todayBangkok(t)) - Date.parse(todayBangkok(now))) / 86400_000)

export function dueText(dueAt: number | null, now: number): { text: string; hot: boolean } {
  if (dueAt === null) return { text: 'ไม่มีกำหนดส่ง', hot: false }
  if (dueAt < now) return { text: 'เลยกำหนดแล้ว ยังส่งได้ (สาย)', hot: true }
  const n = dayGap(dueAt, now)
  const at = `${hm.format(dueAt)} น.`
  if (n === 0) return { text: `ส่งวันนี้ ${at}`, hot: true }
  if (n === 1) return { text: `ส่งพรุ่งนี้ ${at}`, hot: true }
  return { text: `ส่งภายใน ${dm.format(dueAt)} (อีก ${n} วัน)`, hot: false }
}

export function announcedText(createdAt: number, now: number): string {
  const n = dayGap(createdAt, now)
  return `ครูประกาศ${n === 0 ? 'วันนี้' : n === -1 ? 'เมื่อวาน' : `เมื่อ ${dm.format(createdAt)}`}`
}

/** แถวใน "วันนี้ต้องทำ": แตะแล้วไปหน้า `to` · ประกาศเปิดอ่านในแถว */
export type TodoRow = { key: string; title: string; detail: string; hot: boolean } & (
  | { kind: 'exam' | 'assignment' | 'returned' | 'remedial' | 'clip' | 'practice' | 'fee'; to: string; action: string }
  | { kind: 'announcement'; body: string; pinned: boolean }
)

export type TodoInput = {
  assignments: StudentAssignment[]
  announcements: StudentAnnouncement[]
  practice: PracticeSet[]
  feeOwed: number
  cards: Pick<StudentHomeCards, 'remedials' | 'upcoming'> & Partial<Pick<StudentHomeCards, 'clips'>> | null
}

/** ข้อสอบลองทำที่ยังไม่เคยทำ หรือทำค้างไว้ */
export const practiceWaiting = (sets: PracticeSet[]) => sets.some((s) => s.unfinished || !s.tries)
export function practiceRow(sets: PracticeSet[]): Exclude<TodoRow, { kind: 'announcement' }> {
  const doing = sets.some((s) => s.unfinished)
  return { kind: 'practice', key: 'practice', title: 'ลองทำข้อสอบ', detail: `ครูเปิดให้ลอง ${sets.length} ชุด ไม่เก็บคะแนน`, hot: false, to: '/me/practice', action: doing ? 'ทำต่อ' : practiceWaiting(sets) ? 'เริ่ม' : 'ทำอีกรอบ' }
}

/** รวมสิ่งที่ต้องทำไว้ที่เดียว เรียงตามความเร่ง: สอบวันนี้/พรุ่งนี้ → งานชิ้นที่ใกล้ส่งที่สุด → งานส่งกลับ → งานซ่อม → คลิปที่ต้องดู → ประกาศที่ยังไม่อ่าน → ลองทำ → ค่าเอกสาร */
export function todoRows({ assignments, announcements, practice, feeOwed, cards }: TodoInput, now: number): TodoRow[] {
  const rows: TodoRow[] = []
  const today = Date.parse(todayBangkok(now))
  for (const x of cards?.upcoming ?? []) {
    const n = Math.round((Date.parse(x.date) - today) / 86400_000)
    if (x.kind === 'exam' && n <= 1) rows.push({ kind: 'exam', key: `exam-${x.id}`, title: x.title, detail: `สอบ${n <= 0 ? 'วันนี้' : 'พรุ่งนี้'}${x.detail ? ` ${x.detail}` : ''}`, hot: true, to: '/me/calendar', action: 'ดู' })
  }
  const { open, overdue } = sortPending(assignments.filter((a) => a.status === 'missing' && !a.closed), now)
  const next = open[0] ?? overdue[0]
  if (next) {
    const due = dueText(next.dueAt, now)
    rows.push({ kind: 'assignment', key: `assignment-${next.id}`, title: next.title, detail: due.text, hot: due.hot, to: `/me/assignments/${next.id}`, action: 'ส่งงาน' })
  }
  for (const a of assignments) if (a.status === 'returned' && !a.closed) rows.push({ kind: 'returned', key: `returned-${a.id}`, title: a.title, detail: 'ครูส่งกลับให้แก้', hot: true, to: `/me/assignments/${a.id}`, action: 'แก้งาน' })
  for (const r of cards?.remedials ?? []) if (r.status === 'assigned' || r.status === 'returned') rows.push({ kind: 'remedial', key: `remedial-${r.id}`, title: r.title, detail: `งานซ่อม ${REMEDIAL_STATUS_LABEL[r.status]}`, hot: true, to: `/me/remedial/${r.id}`, action: 'ทำ' })
  for (const c of (cards?.clips ?? []).slice(0, 3)) {
    const n = c.dueOn ? Math.round((Date.parse(c.dueOn) - today) / 86400_000) : null
    const due = n === null || n < 0 ? '' : n === 0 ? 'ดูภายในวันนี้' : n === 1 ? 'ดูภายในพรุ่งนี้' : `ดูภายใน ${thaiDay(c.dueOn!)}`
    const why = c.missed && c.taughtOn ? `คลิปวันที่ไม่ได้มาเรียน (${thaiDay(c.taughtOn)})` : 'คลิปย้อนหลัง'
    rows.push({ kind: 'clip', key: `clip-${c.id}`, title: c.title, detail: due ? `${why} · ${due}` : why, hot: n !== null && n >= 0 && n <= 1, to: `/me/videos/${c.id}`, action: 'ดู' })
  }
  for (const a of announcements) if (!a.read) rows.push({ kind: 'announcement', key: `announcement-${a.id}`, title: a.title, detail: announcedText(a.createdAt, now), hot: false, body: a.body, pinned: a.pinned })
  if (practice.length && practiceWaiting(practice)) rows.push(practiceRow(practice))
  if (feeOwed > 0) rows.push({ kind: 'fee', key: 'fee', title: `ค้างค่าเอกสาร ${baht(feeOwed)}`, detail: 'แตะเพื่อดูรายการและวิธีจ่าย', hot: false, to: '/me/fees', action: 'ดู' })
  return rows
}
