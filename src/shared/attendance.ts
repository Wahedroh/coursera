import { z } from 'zod'

export const ATTENDANCE_STATUSES = ['present', 'late', 'sick', 'leave', 'absent'] as const
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]
export const STATUS_LABEL: Record<AttendanceStatus, string> = { present: 'มา', late: 'สาย', sick: 'ป่วย', leave: 'ลา', absent: 'ขาด' }
export const EARNS_EXP: AttendanceStatus[] = ['present', 'late']

/** YYYY-MM-DD ที่เป็นวันจริง ปี 2000 ขึ้นไป */
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => v >= '2000-01-01' && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v)
const thDay = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
/** YYYY-MM-DD → "พฤ. 7 ม.ค." */
export const thaiDay = (d: string) => thDay.format(Date.parse(`${d}T00:00:00Z`))
export const statusInputSchema = z.object({ status: z.enum(ATTENDANCE_STATUSES) })

export type AttendanceRecordRow = {
  studentId: string
  zipgradeId: string
  title: string | null
  firstName: string
  lastName: string
  status: AttendanceStatus
  source: 'teacher' | 'self'
}
export type AttendanceDay = { day: { id: string; date: string; selfCheckinOpen: boolean } | null; records: AttendanceRecordRow[] }

export type AttendanceRange = {
  days: string[]
  students: { id: string; zipgradeId: string; title: string | null; firstName: string; lastName: string }[]
  cells: Record<string, Record<string, AttendanceStatus>>
  totals: Record<string, Record<AttendanceStatus, number>>
}

/** วันนี้ตามเวลาไทย YYYY-MM-DD */
export const todayBangkok = (t = Date.now()) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10)
