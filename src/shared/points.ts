/** กฎ EXP — ครบ 16 ตัว (LV 16 = 640 EXP) ≈ ต้องทำได้ราว 85% ของทั้งเทอม (กติกาครู: ครบชุด = เกรด 4)
 *  EXP ขึ้นกับความตั้งใจ: คลิปต้องดูถึง 90% · งานได้ตามสัดส่วนคะแนน (ส่งแล้วได้อย่างน้อย 20%) · สอบได้ตามคะแนน
 *  ประมาณการเทอมละ 16 สัปดาห์ สัปดาห์ละ 1 คาบ ทำเต็มทุกอย่าง: มาเรียน 80 + สตรีค 13 + งาน 16 × 25 = 400
 *  + คลิป 80 + ภารกิจ 16 × 9 = 144 + วงล้อ ~70 + สอบ (ย่อย 3 × 10 + กลาง/ปลายภาค 2 × 20 = 70) ≈ 860
 *  ทำได้ราว 85% (งาน/สอบได้คะแนนราว 80–85%) ≈ 640–700 → ยังครบชุดได้ · ทำขอไปที (คะแนนครึ่งเดียว ดูคลิปไม่จบ) ≈ 450 */
export const EXP_RULES = { attendance: 5, video: 5 } as const
export const EXP_PER_LEVEL = 40
/** EXP ของงานที่ตั้งให้อัตโนมัติตอนสร้างงาน (ครูแก้ได้) · ส่งสายได้ครึ่งหนึ่ง */
export const DEFAULT_ASSIGNMENT_EXP = 25
export const lateExp = (onTime: number) => Math.round(onTime / 2)
/** ส่งงานแล้วได้ EXP อย่างน้อยสัดส่วนนี้ของรางวัล แม้คะแนนน้อย */
export const ASSIGNMENT_MIN_RATIO = 0.2
/** EXP ของงานที่ตรวจแล้ว = รางวัล × สัดส่วนคะแนน (อย่างน้อย 20%) · ส่งสายได้ครึ่ง */
export function assignmentExp(reward: number, score: number, max: number, late: boolean): number {
  const ratio = max > 0 ? Math.min(1, Math.max(ASSIGNMENT_MIN_RATIO, score / max)) : 1
  return Math.round(reward * ratio * (late ? 0.5 : 1))
}
/** EXP จากคะแนนสอบ: [≥80%, ≥50%] ตามหมวด · หมวดอื่น (คะแนนพิเศษ/เกมการ์ด) ไม่ได้ */
export const EXAM_EXP: Record<'quiz' | 'midterm' | 'final' | 'other', [number, number]> = { quiz: [10, 5], midterm: [20, 10], final: [20, 10], other: [0, 0] }
export function examExp(category: keyof typeof EXAM_EXP, score: number | null, max: number): number {
  if (score === null || !(max > 0)) return 0
  const [hi, mid] = EXAM_EXP[category]
  return score * 5 >= max * 4 ? hi : score * 2 >= max ? mid : 0
}
/** ดูคลิปย้อนหลังถึงสัดส่วนนี้ของความยาวคลิป จึงได้ EXP (คลิปละครั้ง) */
export const VIDEO_WATCH_RATIO = 0.9
export const levelOf = (exp: number) => Math.max(0, Math.floor(exp / EXP_PER_LEVEL))

/** ที่มาของ EXP (ใช้แสดงให้ครูดูว่าได้จากอะไร) */
export const EXP_SOURCES = ['assignment', 'attendance', 'video', 'live', 'manual', 'quest', 'streak', 'wheel', 'exam', 'practice'] as const
export type ExpSource = (typeof EXP_SOURCES)[number]
export const EXP_SOURCE_LABEL: Record<ExpSource, string> = {
  assignment: 'ส่งงาน',
  attendance: 'มาเรียน',
  video: 'ทบทวนคลิป',
  live: 'เกมการ์ด',
  manual: 'ครูให้แต้ม',
  quest: 'ภารกิจสัปดาห์',
  streak: 'สตรีคมาเรียน',
  wheel: 'วงล้อนำโชค',
  exam: 'สอบ',
  practice: 'สนามลองทำ',
}
/** ไอคอนของที่มา EXP: ชื่อไอคอน IconSaga หรืออีโมจิ (ของสนุกยังใช้อีโมจิ) */
export const EXP_SOURCE_ICON: Record<ExpSource, string> = {
  assignment: 'task',
  attendance: 'check',
  video: 'clip',
  live: 'cards',
  manual: 'target',
  quest: '🏆',
  streak: '🔥',
  wheel: '🎡',
  exam: '📝',
  practice: 'edit',
}
export type ExpBreakdown = {
  exp: number
  level: number
  term: string
  bySource: { source: ExpSource; exp: number; count: number }[]
  events: { delta: number; reason: string; source: ExpSource; createdAt: number }[]
}
