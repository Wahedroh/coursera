import { z } from 'zod'

export const pollInputSchema = z
  .object({
    question: z.string().trim().min(1).max(1000),
    choices: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
    correct: z.number().int().min(0).max(5).nullable(),
  })
  .refine((p) => p.correct === null || p.correct < p.choices.length, { message: 'ข้อที่ถูกต้องอยู่ในตัวเลือก', path: ['correct'] })
export type PollInput = z.infer<typeof pollInputSchema>
export const pollAnswerSchema = z.object({ choice: z.number().int().min(0).max(5) })

export const CHOICE_LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ']

/** มุมครู (ฉายขึ้นจอ): จำนวนคนตอบแต่ละตัวเลือก · ไม่มีรายชื่อว่าใครตอบอะไร */
export type TeacherPoll = {
  id: string
  question: string
  choices: string[]
  correct: number | null
  open: boolean
  counts: number[]
  answered: number
  students: number
  createdAt: number
} | null

/** มุมนักเรียน: เห็นคำถามและคำตอบของตัวเอง · ครูปิดโพลแล้วจึงเห็นเฉลยและกราฟ */
export type StudentPoll = {
  id: string
  question: string
  choices: string[]
  open: boolean
  mine: number | null
  correct: number | null
  counts: number[] | null
} | null
