import { z } from 'zod'

/** เช็กลิสต์ของที่ต้องเตรียมก่อนไปโรงเรียน: รายการที่ใช้ทุกโรงเรียน + รายการเฉพาะโรงเรียน */
const items = z.array(z.string().trim().min(1).max(80)).max(30)
export const prepChecklistSchema = z.object({ common: items, bySchool: z.record(z.string().min(1).max(64), items) })
export type PrepChecklist = z.infer<typeof prepChecklistSchema>
export const EMPTY_PREP: PrepChecklist = { common: [], bySchool: {} }

/** บรรทัดละ 1 รายการ · ตัดบรรทัดว่างและซ้ำ */
export const parsePrepLines = (text: string) => [...new Set(text.split('\n').map((l) => l.trim().slice(0, 80)).filter(Boolean))].slice(0, 30)

export const prepItemsFor = (c: PrepChecklist, schoolId: string) => [...new Set([...c.common, ...(c.bySchool[schoolId] ?? [])])]
