import type { AvatarConfig } from './avatar'
import type { Stage } from './evolution'

/** ภาพรวมนักเรียนรายคนสำหรับครู: ตัวละคร · ไข่/สัตว์วิเศษ/ของแถม · EXP · เกรด · มาเรียน · งาน · สอบ */
export type StudentProfile = {
  student: { id: string; zipgradeId: string; name: string; classId: string; className: string; active: boolean; nickname: string; lastSeenAt: number | null }
  term: { id: string; name: string; season: number }
  avatar: AvatarConfig
  /** สัตว์คู่ใจที่แสดงอยู่ตอนนี้ · สัตว์ทั้งหมดที่ฟักได้ (ไม่ซ้ำ) */
  pet: string | null
  pets: string[]
  /** ร่างและความผูกพันของคู่หู · จำนวนครั้งที่ล้มบอสแล้วรับรางวัล */
  petStage: Stage
  petBond: number
  bossWins: number
  items: string[]
  exp: number
  level: number
  nextLevelAt: number
  eggs: { level: number; termName: string; characterId: string | null; openedAt: number | null; bonusItem: string | null }[]
  /** ไข่เทอมนี้ที่ยังไม่ได้รับ (ได้เมื่อนักเรียนเปิดแอปครั้งถัดไป) */
  eggsOwed: number
  /** กล่องของขวัญรอเปิด */
  gifts: number
  expBySource: { source: string; n: number; exp: number }[]
  grade: { total: number; maxTotal: number; grade: string | null; rank: number | null } | null
  attendance: { present: number; late: number; sick: number; leave: number; absent: number; records: number; pct: number | null; absentDates: string[] }
  assignments: { due: number; done: number; late: number; avgPct: number | null; missing: { id: string; title: string; dueAt: number | null }[] }
  exams: { avgPct: number | null; absent: number; list: { id: string; title: string; takenOn: string; maxScore: number; score: number | null; absent: boolean; pct: number | null; classAvg: number | null }[] }
  videos: { watched: number; total: number }
  quests: number
  cards: { answered: number; correct: number; pct: number | null }
  note: string
}
