import { z } from 'zod'
import { dateSchema, type AttendanceStatus } from './attendance'

const ID_RE = /^[A-Za-z0-9_-]{11}$/
const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be']

/** ลิงก์ YouTube ทุกรูปแบบที่พบบ่อย (หรือรหัส 11 ตัว) → รหัสคลิป; ไม่ใช่ YouTube = null */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim()
  if (ID_RE.test(s)) return s
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return null
  }
  if (!HOSTS.includes(url.hostname.toLowerCase())) return null
  const parts = url.pathname.split('/').filter(Boolean)
  let id: string | null | undefined
  if (url.hostname.toLowerCase() === 'youtu.be') id = parts[0]
  else if (parts[0] === 'watch') id = url.searchParams.get('v')
  else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1]
  return id && ID_RE.test(id) ? id : null
}

/** ความยาวโจทย์/ตัวเลือก (เผื่อสูตร LaTeX) — ใช้ร่วมกับการ์ดเกมและชุดข้อสอบ */
export const Q_TEXT_MAX = 1000
export const CHOICE_TEXT_MAX = 300

/** คำถามท้ายคลิป: ตัวเลือก 2–4 ข้อ · answer = ลำดับตัวเลือกที่ถูก (เริ่ม 0)
 *  โจทย์เป็นข้อความ รูป หรือทั้งสองอย่าง · มีรูปแล้วเว้นตัวเลือกว่างได้ (นักเรียนเห็นเป็น ก ข ค ง) */
export const videoQuestionSchema = z
  .object({
    q: z.string().trim().max(Q_TEXT_MAX),
    image: z.string().regex(/^quiz\/[A-Za-z0-9]+\.(jpg|png|webp)$/).optional(),
    choices: z.array(z.string().trim().max(CHOICE_TEXT_MAX)).min(2).max(4),
    answer: z.number().int().min(0).max(3),
  })
  .refine((x) => x.answer < x.choices.length)
  .refine((x) => x.q.length > 0 || !!x.image, { message: 'ต้องมีคำถามเป็นข้อความหรือรูป' })
  .refine((x) => !!x.image || x.choices.every((c) => c.length > 0), { message: 'กรอกตัวเลือกให้ครบ (หรือใส่รูปโจทย์ที่มีตัวเลือกในรูป)' })
export type VideoQuestion = z.infer<typeof videoQuestionSchema>
export const MAX_VIDEO_QUESTIONS = 3

/** ใครต้องดู: ทั้งห้อง · เฉพาะคนที่ขาด/ลา/ป่วยในวันที่เรียน (แจ้งเตือนเฉพาะคนที่ต้องดู · คนอื่นยังเปิดดูได้) */
export const VIDEO_AUDIENCES = ['all', 'absent'] as const
export type VideoAudience = (typeof VIDEO_AUDIENCES)[number]
/** สถานะเช็กชื่อที่ถือว่า "ไม่ได้มาเรียน" */
export const MISSED_STATUSES = ['absent', 'leave', 'sick'] as const satisfies readonly AttendanceStatus[]
export type MissedStatus = (typeof MISSED_STATUSES)[number]
/** เช็กชื่อช้ากว่าวันที่ลงคลิปได้กี่วัน แล้วระบบยังแจ้งคนที่ขาดให้เอง */
export const MISSED_DAYS = 14

/** คลิปหนึ่งสอนได้หลายหัวข้อ */
export const MAX_VIDEO_TOPICS = 20

export const videoInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  url: z.string().max(500).refine((u) => parseYouTubeId(u) !== null),
  questions: z.array(videoQuestionSchema).max(MAX_VIDEO_QUESTIONS).default([]),
  /** วันที่เรียนเรื่องนี้ในห้อง (null = ไม่ระบุ · ไม่ส่งมา = ไม่แก้) */
  taughtOn: dateSchema.nullable().optional(),
  audience: z.enum(VIDEO_AUDIENCES).optional(),
  /** ควรดูภายในวันนี้ (เตือนเฉพาะคนที่ยังไม่ดู · เลยแล้วยังดูได้) */
  dueOn: dateSchema.nullable().optional(),
  /** หัวข้อในแผนการสอน (ไม่ส่งมา = ไม่แก้ · ห้องที่ใช้คนละแผนไม่ผูก) */
  topicIds: z.array(z.string().min(1).max(40)).max(MAX_VIDEO_TOPICS).optional(),
})
export type VideoInput = z.infer<typeof videoInputSchema>
export const createVideosSchema = videoInputSchema.extend({ classIds: z.array(z.string()).min(1).max(50) })
export const videoPublishSchema = z.object({ published: z.boolean() })

export type TeacherVideo = {
  id: string
  title: string
  description: string
  youtubeId: string
  published: boolean
  publishAt: number | null
  createdAt: number
  questions: VideoQuestion[]
  taughtOn: string | null
  audience: VideoAudience
  dueOn: string | null
  topicIds: string[]
  /** คนที่ขาด/ลาในวันที่เรียน: ทั้งหมด · ดูครบแล้ว (null = ไม่ได้ระบุวัน หรือยังไม่ได้เช็กชื่อวันนั้น) */
  missed: { total: number; done: number } | null
  /** จำนวนนักเรียนที่เริ่มดู / ดูครบเกณฑ์ (ได้ EXP หรือดูถึงเกณฑ์ 90%) / ทั้งห้อง */
  views: { started: number; done: number; total: number }
}
/** ช่วงของคลิปที่ดูแล้ว [เริ่ม, จบ) เป็นวินาที */
export type SeenRange = [number, number]
export const MAX_SEEN_RANGES = 200
const sec = z.number().int().min(0).max(86400)
export const videoProgressSchema = z.object({
  watchedSeconds: z.number().min(0).max(86400),
  durationSeconds: z.number().positive().max(86400),
  /** ช่วงที่ดูแล้วทั้งหมด (รวมครั้งก่อน ๆ) และวินาทีที่ดูค้างไว้ */
  seen: z.array(z.tuple([sec, sec])).max(MAX_SEEN_RANGES).optional(),
  position: sec.optional(),
})
export type VideoProgressInput = z.infer<typeof videoProgressSchema>

/** รวมช่วงที่ทับหรือติดกัน · ตัดส่วนที่เกินความยาวคลิป · เก็บช่วงยาวที่สุดไม่เกิน MAX_SEEN_RANGES */
export function mergeRanges(ranges: SeenRange[], duration = Infinity): SeenRange[] {
  const out: SeenRange[] = []
  for (const [a, b] of ranges.map(([a, b]): SeenRange => [Math.max(0, a), Math.min(b, Math.ceil(duration))]).sort((x, y) => x[0] - y[0])) {
    if (b <= a) continue
    const last = out[out.length - 1]
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  if (out.length <= MAX_SEEN_RANGES) return out
  return out.sort((x, y) => y[1] - y[0] - (x[1] - x[0])).slice(0, MAX_SEEN_RANGES).sort((x, y) => x[0] - y[0])
}
export const rangeSeconds = (ranges: SeenRange[]) => ranges.reduce((n, [a, b]) => n + b - a, 0)
/** ช่วงที่เคยดู · บันทึกแบบเก่ามีแค่จำนวนวินาที → ถือว่าดูตั้งแต่ต้นคลิป */
export const seenOf = (p: { seen: SeenRange[] | null; watchedSeconds: number }): SeenRange[] => p.seen ?? (p.watchedSeconds > 0 ? [[0, Math.floor(p.watchedSeconds)]] : [])
/** เปิดคลิปแล้วเริ่มที่วินาทีไหน: ต่อจากที่ค้าง · เพิ่งเริ่มหรือดูถึงท้ายแล้ว = เริ่มใหม่ */
export const resumeAt = (position: number, duration: number) => (position >= 10 && position < duration - 15 ? position : 0)
export type VideoViewer = {
  id: string
  no: number
  zipgradeId: string
  name: string
  nickname: string
  percent: number | null
  rewarded: boolean
  updatedAt: number | null
  /** ไม่ได้มาเรียนในวันของคลิป */
  missed: MissedStatus | null
  /** ต้องดูแต่ยังไม่ดูครบ (คนที่จะได้รับการเตือน) */
  waiting: boolean
  /** คำถามท้ายคลิป: ส่งกี่ครั้ง · ถูกมากสุด · ครั้งล่าสุด (null = ยังไม่ตอบ) */
  quiz: { attempts: number; best: number; last: number } | null
}
export type VideoViewers = {
  title: string
  published: boolean
  taughtOn: string | null
  /** เช็กชื่อวันที่เรียนแล้วหรือยัง */
  checked: boolean
  audience: VideoAudience
  dueOn: string | null
  total: number
  started: number
  done: number
  viewers: VideoViewer[]
  /** สรุปคำถามท้ายคลิป (จากคำตอบล่าสุดของแต่ละคน) */
  quiz: {
    total: number
    answered: number
    passed: number
    questions: { q: string; hasImage: boolean; choices: string[]; answer: number; counts: number[]; correct: number; answered: number }[]
  } | null
}
/** นักเรียนเห็นคำถามแต่ไม่เห็นเฉลย */
export type StudentVideo = {
  id: string
  title: string
  description: string
  youtubeId: string
  createdAt: number
  rewarded: boolean
  quiz: { q: string; image?: string; choices: string[] }[]
  /** ดูไปแล้วกี่ % (สะสมทุกครั้งที่เปิด) */
  percent: number
  /** วันที่เรียนเรื่องนี้ · missed = วันนั้นนักเรียนคนนี้ไม่ได้มาเรียน */
  taughtOn: string | null
  missed: boolean
  /** ควรดูภายในวันนี้ (null = ไม่มีกำหนดสำหรับนักเรียนคนนี้) */
  dueOn: string | null
  /** ชื่อหัวข้อในแผนการสอน */
  topics: string[]
}
export type StudentVideoDetail = StudentVideo & { seen: SeenRange[]; position: number; durationSeconds: number | null }
/** รายชื่อคนที่ไม่ได้มาเรียนในวันหนึ่ง (ตอนครูลงคลิป) */
export type MissedRoster = { checked: boolean; students: { id: string; no: number; name: string; nickname: string; status: MissedStatus }[] }
/** ดูคลิปแล้ว: วินาทีที่ดูจริง (ไม่นับซ้ำ) และความยาวคลิป · answers = คำตอบคำถามท้ายคลิป (ถ้ามี) */
export const videoWatchSchema = videoProgressSchema.extend({
  answers: z.array(z.number().int().min(0).max(3)).max(MAX_VIDEO_QUESTIONS).default([]),
})
export type VideoWatchResult = { awarded: boolean; exp: number; correct?: number; total?: number }
