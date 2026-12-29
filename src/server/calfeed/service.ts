import { eq, sql } from 'drizzle-orm'
import { todayBangkok } from '../../shared/attendance'
import { CLOSURE_LABEL, PERIOD_MINUTES, closureText, type Stop } from '../../shared/workload'
import { randomToken } from '../auth/crypto'
import type { Db } from '../db/client'
import { settings } from '../db/schema'
import { teacherItems } from '../teacherWeek/service'
import { isPaused } from '../timetable/service'
import { workloadRange } from '../workload/service'

/** ลิงก์ปฏิทินของครู (Apple Calendar / Google Calendar ติดตามได้) · เก็บแค่ hash ของ token */
const KEY = 'calendar_feed'
const TZ = 7 * 3600_000
const DAY = 86400_000
export const FEED_PAST_DAYS = 14
export const FEED_FUTURE_DAYS = 60

export type FeedStatus = { active: boolean; createdAt: number | null }

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function stored(db: Db): Promise<{ hash: string; createdAt: number } | null> {
  const [r] = await db.select().from(settings).where(eq(settings.key, KEY))
  if (!r) return null
  try {
    const v = JSON.parse(r.value) as { hash?: unknown; createdAt?: unknown }
    return typeof v.hash === 'string' && typeof v.createdAt === 'number' ? { hash: v.hash, createdAt: v.createdAt } : null
  } catch {
    return null
  }
}

export async function feedStatus(db: Db): Promise<FeedStatus> {
  const s = await stored(db)
  return { active: s !== null, createdAt: s?.createdAt ?? null }
}

/** สร้างลิงก์ใหม่ (ลิงก์เดิมใช้ไม่ได้ทันที) · คืน token ครั้งเดียว */
export async function createFeed(db: Db, t: number): Promise<string> {
  const token = randomToken()
  const value = JSON.stringify({ hash: await sha256Hex(token), createdAt: t })
  await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
  return token
}

export async function revokeFeed(db: Db): Promise<void> {
  await db.delete(settings).where(eq(settings.key, KEY))
}

export async function feedTokenOk(db: Db, token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return false
  const s = await stored(db)
  if (!s) return false
  const h = await sha256Hex(token)
  let diff = h.length ^ s.hash.length
  for (let i = 0; i < Math.min(h.length, s.hash.length); i++) diff |= h.charCodeAt(i) ^ s.hash.charCodeAt(i)
  return diff === 0
}

// ---------- iCalendar ----------

export const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** พับบรรทัดที่ยาวเกิน 75 ไบต์ (UTF-8) โดยไม่ตัดกลางตัวอักษร */
export function icsFold(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = ''
  let bytes = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    const limit = out.length === 0 ? 75 : 74
    if (bytes + n > limit) {
      out.push(cur)
      cur = ''
      bytes = 0
    }
    cur += ch
    bytes += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

const ymd = (d: string) => d.replace(/-/g, '')
const utc = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00Z`) - TZ
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const hhmm = (t: number) => new Date(t + TZ).toISOString().slice(11, 16)

type Ev = { uid: string; summary: string; date: string; start?: number; end?: number; description?: string; location?: string; url?: string; free?: boolean }

function vevent(e: Ev, stamp: string): string[] {
  const l = ['BEGIN:VEVENT', `UID:${e.uid}@classroom`, `DTSTAMP:${stamp}`]
  if (e.start !== undefined) l.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end ?? e.start + 30 * 60_000)}`)
  else l.push(`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(addDay(e.date, 1))}`)
  l.push(`SUMMARY:${icsEscape(e.summary)}`)
  if (e.description) l.push(`DESCRIPTION:${icsEscape(e.description)}`)
  if (e.location) l.push(`LOCATION:${icsEscape(e.location)}`)
  if (e.url) l.push(`URL:${e.url}`)
  l.push(`TRANSP:${e.free || e.start === undefined ? 'TRANSPARENT' : 'OPAQUE'}`, 'END:VEVENT')
  return l
}

function stopEvent(date: string, s: Stop, origin: string): Ev {
  const start = at(date, s.start)
  const end = s.end ? at(date, s.end) : start + PERIOD_MINUTES * 60_000 * Math.max(1, s.periods)
  const classes = s.classes.map((c) => c.name).join(', ')
  const periods = s.periods > 0 ? ` · ${s.periods} คาบ` : ''
  const base = { uid: `stop-${date}-${s.kind}-${s.key}-${s.start.replace(':', '')}`, date, start, end, location: s.name, url: `${origin}/teacher/route` }
  if (s.kind === 'appointment') return { ...base, summary: s.name }
  if (s.closed) return { ...base, summary: `งดสอน ${s.name} (${CLOSURE_LABEL[s.closed.reason]})`, description: [closureText(s.closed), classes].filter(Boolean).join('\n'), free: true }
  if (s.kind === 'makeup') {
    const online = s.makeup?.mode === 'online'
    const meets = s.makeup?.meetUrls ?? []
    return {
      ...base,
      summary: `สอนชดเชย${online ? 'ออนไลน์' : ''} ${s.name}${periods}`,
      description: [classes, ...(meets.length > 1 ? meets : [])].join('\n'),
      ...(online ? { location: 'ออนไลน์', url: meets[0] ?? base.url } : {}),
    }
  }
  return { ...base, summary: `สอน ${s.name}${periods}`, description: classes }
}

const ITEM_LABEL = { exam: 'สอบ', activity: 'กิจกรรม', holiday: 'วันหยุด' } as const

/** ไฟล์ปฏิทินของครู: ย้อนหลัง 14 วัน ถึงอีก 60 วัน · ไม่มีชื่อนักเรียน (สอบย้อนหลังบอกเป็นจำนวนคน) */
export async function buildTeacherIcs(db: Db, t: number, origin: string): Promise<string> {
  const today = todayBangkok(t)
  const from = addDay(today, -FEED_PAST_DAYS)
  const to = addDay(today, FEED_FUTURE_DAYS)
  const paused = await isPaused(db)
  const range = await workloadRange(db, from, to, t)
  const evs: Ev[] = []
  for (const d of range.days)
    for (const s of d.stops) {
      // ครูพักตารางสอนไว้: ไม่ใส่คาบประจำตั้งแต่วันนี้ไป (คาบชดเชย/นัดยังอยู่)
      if (paused && s.kind === 'school' && d.date >= today) continue
      evs.push(stopEvent(d.date, s, origin))
    }
  for (const x of await teacherItems(db, from, to)) {
    if (x.kind === 'makeup') continue
    const url = `${origin}${x.url ?? '/teacher'}`
    const where = x.className ? ` · ${x.className}` : ''
    if (x.kind === 'due') {
      const end = at(x.date, x.time)
      evs.push({ uid: `due-${x.id}`, date: x.date, start: end - 30 * 60_000, end, summary: `ครบกำหนดส่ง: ${x.title}${where}`, url, free: true })
    } else if (x.kind === 'todo') evs.push({ uid: `todo-${x.id}`, date: x.date, summary: `${x.done ? '✓' : '☐'} ${x.title}${where}`, url: `${origin}/teacher` })
    else evs.push({ uid: `${x.kind}-${x.id}`, date: x.date, summary: `${ITEM_LABEL[x.kind]}: ${x.title}${where}`, description: x.time, url })
  }
  const start = Date.parse(`${from}T00:00:00Z`) - TZ
  const end = Date.parse(`${to}T00:00:00Z`) - TZ + DAY
  const makeups = await db.all<{ itemId: string; title: string; className: string; opensAt: number; closesAt: number | null; n: number }>(sql`
    SELECT i.id AS itemId, i.title, c.name AS className, m.opens_at AS opensAt, max(m.closes_at) AS closesAt, count(*) AS n
    FROM makeup_exams m JOIN score_items i ON i.id = m.score_item_id JOIN classes c ON c.id = i.class_id
    WHERE m.status = 'approved' AND m.opens_at >= ${start} AND m.opens_at < ${end}
    GROUP BY i.id, m.opens_at ORDER BY m.opens_at`)
  for (const m of makeups)
    evs.push({
      uid: `makeup-${m.itemId}-${m.opensAt}`,
      date: todayBangkok(m.opensAt),
      start: m.opensAt,
      end: m.closesAt && m.closesAt > m.opensAt && m.closesAt - m.opensAt <= DAY ? m.closesAt : m.opensAt + 3600_000,
      summary: `สอบย้อนหลัง ${m.title} (${m.n} คน) · ${m.className}`,
      description: `เปิด ${hhmm(m.opensAt)}`,
      url: `${origin}/teacher/makeup-exams`,
    })
  const stamp = utc(t)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Change Classroom//Teacher//TH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:ผู้ช่วยครู',
    'X-WR-TIMEZONE:Asia/Bangkok',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...evs.flatMap((e) => vevent(e, stamp)),
    'END:VCALENDAR',
  ]
  return lines.map(icsFold).join('\r\n') + '\r\n'
}
