import { z } from 'zod'

/** แชทห้อง: 1 ห้องเรียน = 1 ห้องแชท (นักเรียนในห้อง + ครู) · ตัวอักษรอย่างเดียว */
export const CHAT_MAX_LEN = 500
export const CHAT_RETENTION_DAYS = 30
/** ส่งรัวไม่ได้: เว้นอย่างน้อยเท่านี้ต่อข้อความ (นักเรียน) */
export const CHAT_GAP_MS = 3000
/** โหลดข้อความล่าสุดเท่านี้ */
export const CHAT_PAGE = 100
export const CHAT_POLL_MS = 4000

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const chatSendSchema = z.object({ body: z.string().trim().min(1, 'พิมพ์ข้อความก่อน').max(CHAT_MAX_LEN, `ยาวได้ไม่เกิน ${CHAT_MAX_LEN} ตัวอักษร`) })
export const chatSettingsSchema = z.object({
  enabled: z.boolean(),
  from: HHMM,
  to: HHMM,
  /** คำต้องห้ามที่ครูเพิ่มเอง (นอกจากรายการพื้นฐาน) */
  words: z.array(z.string().trim().min(1).max(40)).max(200),
})
export type ChatSettings = z.infer<typeof chatSettingsSchema>
export const DEFAULT_CHAT_SETTINGS: ChatSettings = { enabled: false, from: '06:00', to: '21:00', words: [] }

/** ห้ามส่งชั่วคราว: ชั่วโมง (null = จนกว่าครูจะปลด) */
export const chatMuteSchema = z.object({ hours: z.union([z.literal(1), z.literal(24), z.literal(168), z.null()]) })
export const CHAT_MUTE_OPTIONS: { hours: 1 | 24 | 168 | null; label: string }[] = [
  { hours: 1, label: '1 ชั่วโมง' },
  { hours: 24, label: '1 วัน' },
  { hours: 168, label: '7 วัน' },
  { hours: null, label: 'จนกว่าครูจะปลด' },
]

export type ChatMessage = {
  id: string
  author: { kind: 'student' | 'teacher'; id: string | null; name: string }
  /** null = ถูกลบ */
  body: string | null
  deleted: 'self' | 'teacher' | null
  createdAt: number
  mine: boolean
  /** ฝั่งครู: จำนวนคนที่รายงาน · ฝั่งนักเรียน: ฉันรายงานแล้วไหม */
  reports?: number
  reportedByMe?: boolean
}
export type ChatRoom = {
  className: string
  enabled: boolean
  /** ตอนนี้อยู่ในช่วงเวลาที่คุยได้ไหม */
  open: boolean
  from: string
  to: string
  /** ฝั่งนักเรียน: ถูกห้ามส่งถึงเมื่อไร (Infinity ส่งเป็น -1 = จนกว่าครูปลด) */
  mutedUntil: number | null
  /** เปลี่ยนเมื่อมีข้อความใหม่/ลบ/รายงาน — ไม่เปลี่ยน = ไม่ต้องส่งข้อความซ้ำ */
  version: string
  messages: ChatMessage[] | null
}
export type TeacherChatRoom = ChatRoom & {
  settings: ChatSettings
  mutes: { studentId: string; name: string; until: number | null }[]
  students: { id: string; name: string }[]
}

/** คำหยาบพื้นฐาน (ระวังคำที่เป็นส่วนของคำปกติ เช่น "หีบ") — ครูเพิ่มเองได้ */
export const BUILTIN_BAD_WORDS = ['ควย', 'เย็ด', 'เหี้ย', 'เหี้ยะ', 'สัส', 'ไอ้สัตว์', 'อีสัตว์', 'ระยำ', 'ส้นตีน', 'ชิบหาย', 'แม่ง', 'จัญไร', 'อีดอก', 'fuck', 'shit', 'bitch']

/** ตัดช่องว่าง/เครื่องหมายที่ใช้หลบตัวกรอง (เช่น "ค.ว.ย", "f u c k") */
const squash = (s: string) => s.toLowerCase().replace(/[\s​-‍﻿.,\-_*+~^'"`|/\\!?()[\]{}<>@#$%&=:;0-9]/g, '')

/** คืนคำต้องห้ามคำแรกที่เจอ หรือ null */
export function findBadWord(text: string, extra: string[] = []): string | null {
  const t = squash(text)
  for (const w of [...BUILTIN_BAD_WORDS, ...extra]) {
    const k = squash(w)
    if (k && t.includes(k)) return w
  }
  return null
}

/** อยู่ในช่วงเวลาที่คุยได้ไหม (นาทีของวันตามเวลาไทย · ข้ามเที่ยงคืนได้ · from = to = ทั้งวัน) */
export function chatOpenAt(from: string, to: string, minuteOfDay: number): boolean {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  const a = m(from)
  const b = m(to)
  if (a === b) return true
  return a < b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b
}

/** ชื่อที่ถูกพูดถึงด้วย @ (ไม่สนตัวพิมพ์) */
export function mentionsIn(text: string): string[] {
  return [...text.matchAll(/@([^\s@]+)/g)].map((m) => m[1].toLowerCase()).slice(0, 10)
}
