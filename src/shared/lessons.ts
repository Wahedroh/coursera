import { z } from 'zod'
import { dateSchema } from './attendance'

/** แผนการสอน: หัวข้อตามลำดับ + จำนวนคาบที่ตั้งใจใช้ · ผูกได้หลายห้อง (เช่น ฟิสิกส์ ม.5 ทุกโรงเรียน) */
export const MAX_TOPICS = 80
export const topicInputSchema = z.object({
  /** หัวข้อเดิม (แก้ชื่อ/คาบ/ลำดับ) · ไม่มี = หัวข้อใหม่ */
  id: z.string().min(1).max(40).optional(),
  title: z.string().trim().min(1, 'ใส่ชื่อหัวข้อ').max(120),
  periods: z.number().int().min(1).max(40).default(1),
})
export const lessonPlanInputSchema = z.object({
  name: z.string().trim().min(1, 'ใส่ชื่อแผน').max(80),
  topics: z.array(topicInputSchema).max(MAX_TOPICS).default([]),
})
export type LessonPlanInput = z.infer<typeof lessonPlanInputSchema>

/** วางรายการหัวข้อทีละบรรทัด: "ชื่อหัวข้อ | คาบ" (ไม่ใส่คาบ = 1) */
export function parseTopicLines(text: string): { title: string; periods: number }[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, MAX_TOPICS)
    .map((l) => {
      const m = l.match(/^(.*?)\s*[|｜\t]\s*(\d{1,2})\s*(?:คาบ)?\s*$/)
      return m ? { title: m[1].trim().slice(0, 120), periods: Math.max(1, Math.min(40, Number(m[2]))) } : { title: l.slice(0, 120), periods: 1 }
    })
    .filter((x) => x.title)
}

export const lessonLogInputSchema = z.object({
  date: dateSchema,
  /** หัวข้อที่สอนวันนี้ (null = สอนอย่างอื่น เช่น ทบทวน/สอบ) */
  topicId: z.string().min(1).max(40).nullable(),
  periods: z.number().int().min(1).max(12).default(1),
  /** จบหัวข้อนี้แล้ว (คาบหน้าเริ่มหัวข้อถัดไป) */
  finished: z.boolean().default(false),
  note: z.string().trim().max(200).default(''),
})
export type LessonLogInput = z.infer<typeof lessonLogInputSchema>

export type LessonTopic = { id: string; title: string; periods: number }
export type LessonPlan = { id: string; name: string; topics: LessonTopic[]; classIds: string[] }
export type LessonLog = { id: string; date: string; topicId: string | null; topicTitle: string | null; periods: number; finished: boolean; note: string }

/** สอนถึงไหนแล้วของห้องหนึ่ง */
export type ClassProgress = {
  classId: string
  planId: string
  planName: string
  total: number
  /** หัวข้อที่จบแล้ว */
  done: number
  /** หัวข้อที่กำลังสอน / ถัดไป (null = จบแผนแล้ว) */
  current: LessonTopic | null
  next: LessonTopic | null
  /** คาบที่ใช้ไปกับหัวข้อปัจจุบัน */
  currentUsed: number
  /** หัวข้อที่จบแล้ว: ใช้คาบจริงเทียบแผน (+ = เกินแผน) */
  overPlan: number
  /** ช้ากว่าห้องที่ไปไกลสุดในแผนเดียวกันกี่หัวข้อ */
  behindPeers: number
  last: LessonLog | null
  /** ทุกหัวข้อพร้อมคาบที่ใช้จริง (สำหรับแถบความคืบหน้า) */
  topics: (LessonTopic & { used: number; finished: boolean })[]
}

/** การ์ด "ก่อนเข้าห้อง": อ่าน 1 นาทีก่อนลงจากรถ */
export type ClassBrief = {
  classId: string
  className: string
  schoolName: string
  studentCount: number
  progress: ClassProgress | null
  logs: LessonLog[]
  overdue: { assignmentId: string; title: string; dueAt: number; missing: number; names: string[] }[]
  /** ขาดเรียน 2 ครั้งล่าสุดติดกัน */
  absentStreak: { id: string; name: string }[]
  makeupExams: { id: string; name: string; title: string; status: 'pending' | 'approved' | 'in_progress' | 'submitted' }[]
  /** คาบที่ยังต้องสอนชดเชยห้องนี้ */
  owedPeriods: number
  dueSoon: { id: string; title: string; dueAt: number }[]
}

/** ข้อความสั้นสำหรับแจ้งเตือน/ภาพรวม เช่น "สอนถึง: งานและพลังงาน (3/12)" */
export function progressText(p: Pick<ClassProgress, 'current' | 'done' | 'total'>): string {
  if (!p.total) return 'แผนยังไม่มีหัวข้อ'
  if (!p.current) return `จบแผนแล้ว (${p.done}/${p.total})`
  return `สอนถึง: ${p.current.title} (${p.done}/${p.total})`
}
