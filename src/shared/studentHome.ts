import type { LessonSummary } from './lessons'

/** การ์ดหน้าแรกนักเรียน: คาบถัดไป · เวลาเรียน · เป้าหมายเกรด · ครูตอบงาน · งานซ่อม */
export type StudentHomeCards = {
  next: {
    start: number
    end: number
    /** กำลังเรียนอยู่ตอนนี้ */
    now: boolean
    online: boolean
    meetUrls: string[]
    note: string
    /** งานที่ยังไม่ส่งและครบกำหนดก่อนคาบนี้จบ */
    due: { id: string; title: string; dueAt: number }[]
  } | null
  attendance: { days: number; present: number; late: number; sick: number; leave: number; absent: number; pct: number | null; left: number; min: number }
  feedback: { assignmentId: string; title: string; status: 'graded' | 'returned'; score: number | null; maxScore: number; comment: string; at: number }[]
  remedials: { id: string; title: string; status: 'assigned' | 'submitted' | 'returned' | 'passed'; dueAt: number | null }[]
  /** ห้องของเราเรียนถึงไหนแล้ว (null = ครูยังไม่ได้ผูกแผนการสอน) */
  lessons: LessonSummary | null
  /** คลิปที่ต้องดูแต่ยังไม่ดูครบ (วันที่ไม่ได้มาเรียน หรือครูกำหนดวันไว้) */
  clips: { id: string; title: string; missed: boolean; taughtOn: string | null; dueOn: string | null }[]
  /** ภายใน 30 วันข้างหน้า: งานที่ยังไม่ส่ง + วันสำคัญในปฏิทิน (เรียงตามวัน) */
  upcoming: UpcomingItem[]
}
export type UpcomingItem = {
  kind: 'assignment' | 'exam' | 'activity' | 'holiday'
  id: string
  title: string
  /** YYYY-MM-DD (เวลาไทย) */
  date: string
  /** กำหนดส่งของงาน (null = วันสำคัญทั้งวัน) */
  at: number | null
  maxScore: number | null
  /** คาบ/รายละเอียดของวันสำคัญ */
  detail: string
}
export const UPCOMING_DAYS = 30
