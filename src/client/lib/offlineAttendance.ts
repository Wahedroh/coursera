import { api, ApiClientError } from '../api'
import type { AttendanceDay, AttendanceStatus } from '../../shared/attendance'

/**
 * เช็กชื่อออฟไลน์: จำรายชื่อ/ผลเช็กชื่อล่าสุดไว้ในเครื่อง และเก็บการแตะที่ส่งไม่ได้ไว้ในคิว
 * พอกลับมาออนไลน์ส่งตามลำดับ (เปิดวัน → ใส่สถานะรายคน) · เก็บเฉพาะในเครื่องครู
 */
export type QueuedMark = { classId: string; date: string; studentId: string | null; status: AttendanceStatus | null; at: number }

const QUEUE_KEY = 'attendance.offlineQueue'
const dayKey = (classId: string, date: string) => `attendance.day:${classId}:${date}`
const rosterKey = (classId: string) => `attendance.roster:${classId}`
export const OFFLINE_DAY_ID = 'offline'

const read = <T>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    // เครื่องเต็ม/ปิดที่เก็บข้อมูล — ใช้ต่อได้แต่จำไม่ได้
  }
}

export const isNetworkError = (e: unknown) => e instanceof ApiClientError && e.status === 0

export function rememberDay(classId: string, date: string, d: AttendanceDay) {
  write(dayKey(classId, date), d)
  if (d.records.length) write(rosterKey(classId), d.records.map((r) => ({ ...r, status: 'present', source: 'teacher' })))
}

export const cachedDay = (classId: string, date: string) => read<AttendanceDay | null>(dayKey(classId, date), null)

/** เริ่มวันแบบออฟไลน์จากรายชื่อที่จำไว้ (ทุกคน "มา") · null = ยังไม่เคยเปิดหน้าเช็กชื่อห้องนี้ตอนออนไลน์ */
export function offlineDay(classId: string, date: string): AttendanceDay | null {
  const roster = read<AttendanceDay['records']>(rosterKey(classId), [])
  if (!roster.length) return null
  return { day: { id: OFFLINE_DAY_ID, date, selfCheckinOpen: false }, records: roster }
}

export const queued = (classId?: string): QueuedMark[] => read<QueuedMark[]>(QUEUE_KEY, []).filter((q) => !classId || q.classId === classId)

/** studentId null = แค่เปิดวัน · คนเดิมวันเดิมแตะใหม่ ใช้ค่าล่าสุด */
export function enqueue(m: Omit<QueuedMark, 'at'>) {
  const q = queued().filter((x) => !(x.classId === m.classId && x.date === m.date && x.studentId === m.studentId && m.studentId !== null))
  q.push({ ...m, at: Date.now() })
  write(QUEUE_KEY, q)
}

let flushing: Promise<{ sent: number; dropped: number; offline: boolean }> | null = null

/** ส่งคิวทั้งหมด · หยุดเมื่อยังออฟไลน์ (เก็บที่เหลือไว้) · ข้อผิดพลาดอื่น (เช่น ห้องถูกลบ) ทิ้งรายการนั้น */
export function flushQueue() {
  flushing ??= (async () => {
    let sent = 0
    let dropped = 0
    const groups = new Map<string, QueuedMark[]>()
    for (const m of queued()) groups.set(`${m.classId}|${m.date}`, [...(groups.get(`${m.classId}|${m.date}`) ?? []), m])
    const done = new Set<QueuedMark>()
    try {
      for (const marks of groups.values()) {
        const { classId, date } = marks[0]
        let dayId: string
        try {
          const d = await api<AttendanceDay>(`/api/teacher/classes/${classId}/attendance`, { method: 'POST', body: { date } })
          dayId = d.day!.id
        } catch (e) {
          if (isNetworkError(e)) throw e
          for (const m of marks) done.add(m)
          dropped += marks.length
          continue
        }
        for (const m of marks) {
          if (m.studentId && m.status) {
            try {
              await api(`/api/teacher/attendance/${dayId}/records/${m.studentId}`, { method: 'PUT', body: { status: m.status } })
              sent++
            } catch (e) {
              if (isNetworkError(e)) throw e
              dropped++
            }
          }
          done.add(m)
        }
      }
      return { sent, dropped, offline: false }
    } catch {
      return { sent, dropped, offline: true }
    } finally {
      // เก็บรายการที่ยังไม่ได้ส่ง (รวมที่แตะเพิ่มระหว่างส่ง)
      write(
        QUEUE_KEY,
        queued().filter((x) => ![...done].some((d) => d.at === x.at && d.classId === x.classId && d.studentId === x.studentId && d.date === x.date)),
      )
      flushing = null
    }
  })()
  return flushing
}
