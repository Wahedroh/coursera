import { z } from 'zod'
import { dateSchema } from './attendance'

/** แผนการสอน: เนื้อหาตามลำดับ (ไม่ต้องกำหนดคาบ) · ผูกได้หลายห้อง · แต่ละห้องติ๊กเองว่าสอนอะไรไปแล้ว */
export const MAX_TOPICS = 200
export const topicInputSchema = z.object({
  /** หัวข้อเดิม (แก้ชื่อ/ลำดับ) · ไม่มี = หัวข้อใหม่ */
  id: z.string().min(1).max(40).optional(),
  title: z.string().trim().min(1, 'ใส่ชื่อหัวข้อ').max(120),
  /** เรื่องใหญ่ที่หัวข้อย่อยนี้อยู่ข้างใต้ · ไม่มี = ติ๊กที่ชื่อเรื่องได้เลย */
  chapter: z.string().trim().min(1).max(120).nullable().default(null),
})
export const lessonPlanInputSchema = z.object({
  name: z.string().trim().min(1, 'ใส่ชื่อแผน').max(80),
  topics: z.array(topicInputSchema).max(MAX_TOPICS).default([]),
})
export type LessonPlanInput = z.infer<typeof lessonPlanInputSchema>

export type TopicLine = { title: string; chapter: string | null }

/** หัวข้อย่อย = ขึ้นต้นด้วยขีด/จุด หรือเลขแบบ 1.1 · บรรทัดอื่น = ชื่อเรื่อง (ตัดเลขข้อ "1." ออก) */
const SUB = /^\s*(?:[-–—•*]\s*|\d+\.\d+[.)]?\s+)/
/**
 * วางเนื้อหาทีละบรรทัด: ชื่อเรื่อง แล้วตามด้วยหัวข้อย่อยที่ขึ้นต้นด้วย "-"
 * เรื่องที่มีหัวข้อย่อยติ๊กที่หัวข้อย่อย · เรื่องที่ไม่มีหัวข้อย่อยติ๊กที่ชื่อเรื่อง · ตัด "| 6 คาบ" แบบเก่าออก
 */
export function parseTopicLines(text: string): TopicLine[] {
  const lines = text
    .split('\n')
    .map((l) => ({
      sub: SUB.test(l),
      title: l
        .replace(SUB, '')
        .replace(/^\s*\d+[.)]\s*/, '')
        .replace(/\s*[|｜\t]\s*\d{1,2}\s*(?:คาบ)?\s*$/, '')
        .trim()
        .slice(0, 120),
    }))
    .filter((l) => l.title)
  const out: TopicLine[] = []
  let chapter: string | null = null
  for (const [i, l] of lines.entries()) {
    if (l.sub) out.push({ title: l.title, chapter })
    else if (lines[i + 1]?.sub) chapter = l.title
    else {
      chapter = null
      out.push({ title: l.title, chapter: null })
    }
  }
  return out.slice(0, MAX_TOPICS)
}

export type TopicGroup<T> = { chapter: string | null; topics: T[] }
/** จัดกลุ่มตามเรื่องใหญ่ (ติดกัน) · หัวข้อที่ไม่มีเรื่องใหญ่อยู่กลุ่มของตัวเอง */
export function groupTopics<T extends { chapter: string | null }>(topics: T[]): TopicGroup<T>[] {
  const out: TopicGroup<T>[] = []
  for (const t of topics) {
    const last = out.at(-1)
    if (t.chapter !== null && last?.chapter === t.chapter) last.topics.push(t)
    else out.push({ chapter: t.chapter, topics: [t] })
  }
  return out
}

/** กลับเป็นข้อความสำหรับช่องแก้ไข */
export const topicsToText = (topics: TopicLine[]) =>
  groupTopics(topics)
    .map((g) => (g.chapter === null ? g.topics[0].title : [g.chapter, ...g.topics.map((t) => `- ${t.title}`)].join('\n')))
    .join('\n')

/** จับคู่หัวข้อที่แก้กับหัวข้อเดิม เพื่อให้ติ๊กที่มีอยู่ไม่หาย: ชื่อ+เรื่องเดียวกัน → ชื่อเดียวกัน → แก้ชื่อในตำแหน่งเดิม */
export function matchTopicIds(old: LessonTopic[], next: TopicLine[]): (TopicLine & { id?: string })[] {
  const used = new Set<string>()
  const ids: (string | undefined)[] = next.map(() => undefined)
  const pass = (find: (t: TopicLine, i: number) => LessonTopic | undefined) =>
    next.forEach((t, i) => {
      if (ids[i]) return
      const o = find(t, i)
      if (o) used.add((ids[i] = o.id))
    })
  pass((t) => old.find((o) => !used.has(o.id) && o.title === t.title && o.chapter === t.chapter))
  pass((t) => old.find((o) => !used.has(o.id) && o.title === t.title))
  // จำนวนหัวข้อเท่าเดิม = แก้ชื่อ · จำนวนไม่เท่าเดิมเดาไม่ได้ว่าหัวข้อไหนเปลี่ยนชื่อ
  if (old.length === next.length) pass((_, i) => (used.has(old[i].id) ? undefined : old[i]))
  return next.map((t, i) => (ids[i] ? { id: ids[i], ...t } : t))
}

/** ชื่อเต็มของหัวข้อ เช่น "โมเมนตัม › การชน" */
export const topicName = (t: TopicLine) => (t.chapter ? `${t.chapter} › ${t.title}` : t.title)

/** ติ๊กว่าสอนหัวข้อนี้แล้ว / เอาติ๊กออก */
export const topicTickSchema = z.object({ done: z.boolean(), date: dateSchema })

/** โน้ตหลังคาบ (ไม่บังคับ) เช่น สอนค้างถึงหน้าไหน */
export const lessonLogInputSchema = z.object({
  date: dateSchema,
  /** หัวข้อที่สอนวันนี้ (null = สอนอย่างอื่น เช่น ทบทวน/สอบ) */
  topicId: z.string().min(1).max(40).nullable(),
  note: z.string().trim().min(1, 'พิมพ์โน้ตก่อน').max(200),
})
export type LessonLogInput = z.infer<typeof lessonLogInputSchema>

export type LessonTopic = { id: string; title: string; chapter: string | null }
export type LessonPlan = { id: string; name: string; topics: LessonTopic[]; classIds: string[] }
export type LessonLog = { id: string; date: string; topicId: string | null; topicTitle: string | null; finished: boolean; note: string }

/** สอนถึงไหนแล้วของห้องหนึ่ง */
export type ClassProgress = {
  classId: string
  planId: string
  planName: string
  total: number
  /** หัวข้อที่ติ๊กว่าสอนแล้ว */
  done: number
  /** หัวข้อต่อไป = หัวข้อแรกที่ยังไม่ติ๊ก (null = สอนครบแล้ว) */
  current: LessonTopic | null
  /** ช้ากว่าห้องที่ไปไกลสุดในแผนเดียวกันกี่หัวข้อ */
  behindPeers: number
  last: LessonLog | null
  /** ทุกหัวข้อ · doneOn = วันที่สอน (null = ยังไม่ติ๊ก) */
  topics: (LessonTopic & { doneOn: string | null })[]
}

/** ที่นักเรียนเห็น: ห้องของเราเรียนถึงไหนแล้ว (ไม่มีโน้ตหลังคาบของครู และไม่เทียบกับห้องอื่น) */
export type StudentLessons = {
  total: number
  done: number
  /** หัวข้อต่อไป (null = เรียนครบแล้ว) */
  nextId: string | null
  topics: (LessonTopic & { doneOn: string | null })[]
}
/** คลิปย้อนหลังที่ครูผูกกับหัวข้อในแผน */
export type LessonClip = { id: string; title: string; topicIds: string[]; percent: number; done: boolean }
export type StudentLessonPage = StudentLessons & { clips: LessonClip[] }
export type LessonSummary = { total: number; done: number; next: TopicLine | null }
export const summarizeLessons = (l: StudentLessons): LessonSummary | null => {
  if (!l.total) return null
  const n = l.topics.find((t) => t.id === l.nextId)
  return { total: l.total, done: l.done, next: n ? { title: n.title, chapter: n.chapter } : null }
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

/** ข้อความสั้นสำหรับแจ้งเตือน/ภาพรวม เช่น "ต่อไป: งานและพลังงาน (สอนแล้ว 3/12)" */
export function progressText(p: Pick<ClassProgress, 'current' | 'done' | 'total'>): string {
  if (!p.total) return 'แผนยังไม่มีหัวข้อ'
  if (!p.current) return `สอนครบแล้ว (${p.done}/${p.total})`
  return `ต่อไป: ${topicName(p.current)} (สอนแล้ว ${p.done}/${p.total})`
}
