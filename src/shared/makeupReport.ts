import { z } from 'zod'
import type { AttendanceStatus } from './attendance'
import { parseYouTubeId } from './videos'
import type { ClosureReason, MakeupItem, MakeupMode } from './workload'

/** คาบที่ขาดสอนของห้องหนึ่งในวันหนึ่ง */
export type MissedDay = {
  closureId: string
  classId: string
  className: string
  schoolId: string
  schoolName: string
  date: string
  reason: ClosureReason
  note: string
  /** false = ครูตั้งไว้ว่าไม่ต้องชดเชย */
  needed: boolean
  closed: number
  madeUp: number
  /** ความยาวหนึ่งคาบตามตารางของวันที่ขาด (แต่ละโรงเรียนไม่เท่ากัน) */
  minutesPerPeriod: number
}
export const missedLeft = (m: Pick<MissedDay, 'closed' | 'madeUp'>) => Math.max(0, m.closed - m.madeUp)

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
/** เวลาที่สอนชดคิดเป็นกี่คาบของห้องนั้น */
export const makeupPeriods = (s: { start: string; end: string }, minutesPerPeriod: number) => Math.max(1, Math.round((mins(s.end) - mins(s.start)) / minutesPerPeriod))
export const addMinutes = (t: string, n: number) => {
  const m = Math.max(0, Math.min(mins(t) + n, 24 * 60 - 1))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// ---------- หลักฐาน ----------
export const EVIDENCE_KINDS = ['start', 'end', 'chat'] as const
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]
/** ถ่าย/แคปหลังเริ่มสอน และก่อนหมดคาบ กี่นาที */
export const EVIDENCE_MINUTES = 10
export const evidenceKinds = (mode: MakeupMode): EvidenceKind[] => (mode === 'online' ? ['start', 'end', 'chat'] : ['start', 'end'])
export function evidenceLabel(kind: EvidenceKind, mode: MakeupMode): string {
  if (kind === 'chat') return 'ลิงก์ Meet ที่ส่งนักเรียน + เวลารวม'
  const what = mode === 'online' ? 'แคปหน้าจอ' : 'บรรยากาศในห้อง'
  return kind === 'start' ? `${what} หลังเริ่ม ${EVIDENCE_MINUTES} นาที` : `${what} ก่อนหมดคาบ ${EVIDENCE_MINUTES} นาที`
}
export type Evidence = Partial<Record<EvidenceKind, string>>
/** หลักฐานที่ยังขาด (ออนไลน์นับลิงก์ Meet · ออนไซต์นับลิงก์คลิป YouTube) */
export function missingEvidence(m: { mode: MakeupMode; meetUrl: string | null; videoUrl: string | null; evidence: Evidence }): string[] {
  const out = evidenceKinds(m.mode)
    .filter((k) => !m.evidence[k])
    .map((k) => evidenceLabel(k, m.mode))
  if (m.mode === 'online' && !m.meetUrl) out.push('ลิงก์ Google Meet')
  if (m.mode === 'onsite' && !m.videoUrl) out.push('ลิงก์คลิป YouTube')
  return out
}
export const evidenceTotal = (mode: MakeupMode) => (mode === 'online' ? 4 : 3)

export const evidenceInputSchema = z.object({ key: z.string().regex(/^evi\/[A-Za-z0-9]+\.(jpg|png|webp)$/) })
export const meetInputSchema = z.object({
  meetUrl: z
    .string()
    .trim()
    .max(500)
    .refine((u) => u === '' || /^https:\/\/[^\s]+$/.test(u), 'ลิงก์ต้องขึ้นต้นด้วย https://'),
})

/** ลิงก์ YouTube ทุกรูปแบบ → https://youtu.be/<รหัส> · ว่าง = เอาออก */
export const videoLinkSchema = z.object({
  videoUrl: z
    .string()
    .trim()
    .max(500)
    .refine((u) => u === '' || parseYouTubeId(u) !== null, 'ลิงก์ YouTube ไม่ถูกต้อง')
    .transform((u) => (u ? `https://youtu.be/${parseYouTubeId(u)}` : '')),
})

// ---------- สรุป ----------
export type AttendanceCount = Record<AttendanceStatus, number>
export type MakeupReportItem = MakeupItem & {
  /** ชดของวันไหน (null = ไม่ได้ผูกกับวันที่ขาด) */
  missed: { date: string; closed: number; madeUp: number; reason: ClosureReason; note: string } | null
  evidence: Evidence
  /** เช็กชื่อของห้องในวันที่สอนชด (null = ยังไม่เช็กชื่อ) */
  attendance: AttendanceCount | null
}
/** มา (รวมสาย) · ลา (รวมป่วย) · ขาด */
export const attendanceSummary = (a: AttendanceCount) => ({ came: a.present + a.late, leave: a.leave + a.sick, absent: a.absent, total: a.present + a.late + a.leave + a.sick + a.absent })
/** เลยเวลาเริ่มสอนแล้วหรือยัง (now = เวลาไทย) */
export const makeupStarted = (m: { date: string; start: string }, t = Date.now()) => t >= Date.parse(`${m.date}T${m.start}:00+07:00`)
export function durationText(start: string, end: string): string {
  const n = mins(end) - mins(start)
  const h = Math.floor(n / 60)
  return [h ? `${h} ชม.` : '', n % 60 ? `${n % 60} นาที` : ''].filter(Boolean).join(' ')
}
