import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { todayBangkok } from '../../shared/attendance'
import type { Stop } from '../../shared/workload'
import { summaryWeek, weeklySummaryText } from '../../shared/workload'
import { listForClass } from '../assignments/service'
import type { Db } from '../db/client'
import { teacherToday } from '../today/service'
import { teacherItems } from '../teacherWeek/service'
import { dayPlan, workloadRange } from '../workload/service'

/**
 * เครื่องมือของ connector Claude — อ่านอย่างเดียว · ข้อมูลนักเรียนเป็นตัวเลขรวมเท่านั้น
 * ทุกผลลัพธ์สร้างทีละฟิลด์ (allowlist) ห้ามส่ง object จาก service ออกไปตรง ๆ
 * ข้อความที่ผ่านได้ = สิ่งที่ครูตั้งเอง: ชื่อโรงเรียน/ห้อง/งาน/รายการสอบ/สิ่งที่ต้องทำ/นัดหมาย
 */
export type McpTool = {
  name: string
  title: string
  description: string
  inputSchema: object
  run(db: Db, args: unknown, t: number): Promise<Record<string, unknown>>
}

export class ToolInputError extends Error {}

const DAY = 86400_000
const TZ = 7 * 3600_000
const bkk = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 16).replace('T', ' ')
const hhmm = (ms: number) => new Date(ms + TZ).toISOString().slice(11, 16)
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)

function tool<S extends z.ZodObject>(def: { name: string; title: string; description: string; input: S; run(db: Db, a: z.infer<S>, t: number): Promise<Record<string, unknown>> }): McpTool {
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    inputSchema: z.toJSONSchema(def.input, { io: 'input' }),
    async run(db, args, t) {
      const r = def.input.safeParse(args ?? {})
      if (!r.success) throw new ToolInputError(`ข้อมูลที่ส่งมาไม่ถูกต้อง: ${r.error.issues.map((i) => `${i.path.join('.') || 'input'} ${i.message}`).join('; ')}`)
      return def.run(db, r.data, t)
    },
  }
}

const stopOut = (s: Stop) => ({
  start: s.start,
  end: s.end,
  place: s.name,
  kind: s.kind,
  classes: s.classes.map((c) => c.name),
  periods: s.periods,
  closed: s.closed !== null,
})

async function liveClasses(db: Db): Promise<{ id: string; name: string; school: string; students: number }[]> {
  return db.all(sql`
    SELECT c.id, c.name, s.name AS school,
      (SELECT count(*) FROM students st WHERE st.class_id = c.id AND st.active = 1) AS students
    FROM classes c JOIN schools s ON s.id = c.school_id WHERE c.archived = 0 ORDER BY s.name, c.name`)
}

const NOTIFY_LABEL: Record<string, string> = {
  'to-grade': 'งานรอตรวจ',
  resubmitted: 'ส่งแก้แล้ว',
  overdue: 'งานเลยกำหนด',
  'missed-attendance': 'ยังไม่เช็กชื่อ',
  'before-class': 'ก่อนเข้าสอน',
  'school-end': 'จบวันที่โรงเรียน',
  navigate: 'ออกเดินทาง',
  evidence: 'หลักฐานสอนชดเชย',
  plan: 'แผนการสอน',
  released: 'เผยแพร่ตามเวลา',
  selfie: 'เซลฟี่หน้าห้อง',
  'weekly-summary': 'สรุปรายสัปดาห์',
  'chat-report': 'รายงานข้อความแชท',
  'chat-blocked': 'แชทถูกบล็อก',
  student: 'เรื่องของนักเรียน',
}

export const TOOLS: McpTool[] = [
  tool({
    name: 'list_classes',
    title: 'ห้องเรียนทั้งหมด',
    description: 'โรงเรียนและห้องเรียนที่สอนอยู่ (เทอมปัจจุบัน) พร้อมจำนวนนักเรียนต่อห้อง · List schools and active classes with student counts.',
    input: z.object({}),
    async run(db) {
      const rows = await liveClasses(db)
      const schools: { name: string; classes: { id: string; name: string; students: number }[] }[] = []
      for (const r of rows) {
        let s = schools.find((x) => x.name === r.school)
        if (!s) schools.push((s = { name: r.school, classes: [] }))
        s.classes.push({ id: r.id, name: r.name, students: r.students })
      }
      return { schools }
    },
  }),
  tool({
    name: 'today',
    title: 'วันนี้',
    description: 'สรุปวันนี้ (เวลาไทย): ตารางสอน งานรอตรวจ จำนวนคนขาดเรียนต่อห้อง งานที่ครบกำหนดใน 3 วันและจำนวนคนที่ยังไม่ส่ง · Today: schedule, grading queue, absence counts, assignments due soon.',
    input: z.object({}),
    async run(db, _a, t) {
      const d = await teacherToday(db, t)
      const plan = await dayPlan(db, d.date)
      return {
        date: d.date,
        schedule: plan.stops.map(stopOut),
        periods: plan.periods,
        toGrade: d.toGrade.map((x) => ({ title: x.title, className: x.className, waiting: x.waiting })),
        dueSoon: d.dueSoon.map((x) => ({ title: x.title, className: x.className, dueAt: bkk(x.dueAt), missing: x.missing })),
        absent: d.absent.map((x) => ({ className: x.className, count: x.names.length })),
      }
    },
  }),
  tool({
    name: 'week_schedule',
    title: 'ตารางช่วงวันข้างหน้า',
    description:
      'ตารางสอนและกิจกรรมตั้งแต่วันนี้ไป N วัน (ค่าเริ่มต้น 7, สูงสุด 14): คาบสอนแต่ละที่ วันสอบ กิจกรรม วันหยุด กำหนดส่งงาน สิ่งที่ต้องทำ และสอบย้อนหลัง (บอกเป็นจำนวนคน) · Upcoming schedule and events for the next N days.',
    input: z.object({ days: z.number().int().min(1).max(14).default(7) }),
    async run(db, a, t) {
      const from = todayBangkok(t)
      const to = addDay(from, a.days - 1)
      const range = await workloadRange(db, from, to, t)
      const items = (await teacherItems(db, from, to)).filter((x) => x.kind !== 'makeup')
      const makeups = await db.all<{ title: string; className: string; opensAt: number; n: number }>(sql`
        SELECT i.title, c.name AS className, m.opens_at AS opensAt, count(*) AS n
        FROM makeup_exams m JOIN score_items i ON i.id = m.score_item_id JOIN classes c ON c.id = i.class_id
        WHERE m.status = 'approved' AND m.opens_at >= ${Date.parse(`${from}T00:00:00Z`) - TZ} AND m.opens_at < ${Date.parse(`${to}T00:00:00Z`) - TZ + DAY}
        GROUP BY i.id, c.id, m.opens_at ORDER BY m.opens_at`)
      return {
        from,
        to,
        days: range.days.map((d) => ({
          date: d.date,
          periods: d.periods,
          schedule: d.stops.map(stopOut),
          events: [
            ...items
              .filter((x) => x.date === d.date)
              .map((x) => ({ kind: x.kind, title: x.title, time: x.time, className: x.className, ...(x.kind === 'todo' ? { done: x.done } : {}) })),
            ...makeups
              .filter((m) => todayBangkok(m.opensAt) === d.date)
              .map((m) => ({ kind: 'makeup', title: `สอบย้อนหลัง ${m.title}`, time: hhmm(m.opensAt), className: m.className, count: m.n })),
          ],
        })),
      }
    },
  }),
  tool({
    name: 'assignments_status',
    title: 'สถานะงานที่สั่ง',
    description:
      'งานที่สั่งในเทอมนี้ของทุกห้อง (หรือห้องเดียวด้วย classId จาก list_classes): กำหนดส่ง และจำนวนคน ส่งแล้ว/ส่งช้า/ตรวจแล้ว/ส่งกลับให้แก้/ยังไม่ส่ง · Assignment submission counts per class.',
    input: z.object({ classId: z.string().min(1).max(64).optional() }),
    async run(db, a) {
      const all = await liveClasses(db)
      const picked = a.classId ? all.filter((c) => c.id === a.classId) : all
      if (a.classId && picked.length === 0) throw new ToolInputError('ไม่พบห้องนี้ ดู classId จาก list_classes')
      const classes = []
      for (const c of picked) {
        const list = await listForClass(db, c.id)
        classes.push({
          className: c.name,
          assignments: list.map((x) => ({
            title: x.title,
            dueAt: x.dueAt === null ? null : bkk(x.dueAt),
            published: x.published !== false,
            submitted: x.counts.submitted,
            late: x.counts.late,
            graded: x.counts.graded,
            returned: x.counts.returned,
            missing: x.counts.missing,
          })),
        })
      }
      return { classes }
    },
  }),
  tool({
    name: 'pending_requests',
    title: 'คำขอที่รอครู',
    description: 'จำนวนคำขอสอบย้อนหลังที่รอ ใบลาที่รออนุมัติ และรายงานข้อความแชทใน 7 วัน แยกตามห้อง · Pending makeup-exam and leave requests, chat reports (counts).',
    input: z.object({}),
    async run(db, _a, t) {
      const mk = await db.all<{ className: string; n: number }>(sql`
        SELECT c.name AS className, count(*) AS n FROM makeup_exams m JOIN score_items i ON i.id = m.score_item_id JOIN classes c ON c.id = i.class_id
        WHERE m.status IN ('pending', 'submitted') GROUP BY c.id`)
      const lv = await db.all<{ className: string; n: number }>(sql`
        SELECT c.name AS className, count(*) AS n FROM leave_requests l JOIN classes c ON c.id = l.class_id WHERE l.status = 'pending' GROUP BY c.id`)
      const ch = await db.all<{ className: string; n: number }>(sql`
        SELECT c.name AS className, count(*) AS n FROM chat_reports r JOIN chat_messages m ON m.id = r.message_id JOIN classes c ON c.id = m.class_id
        WHERE m.deleted_at IS NULL AND r.created_at >= ${t - 7 * DAY} GROUP BY c.id`)
      const names = [...new Set([...mk, ...lv, ...ch].map((x) => x.className))].sort()
      const get = (xs: { className: string; n: number }[], name: string) => xs.find((x) => x.className === name)?.n ?? 0
      const sum = (xs: { n: number }[]) => xs.reduce((s, x) => s + x.n, 0)
      return {
        makeupRequests: sum(mk),
        leaveRequests: sum(lv),
        chatReports7d: sum(ch),
        byClass: names.map((n) => ({ className: n, makeupRequests: get(mk, n), leaveRequests: get(lv, n), chatReports7d: get(ch, n) })),
      }
    },
  }),
  tool({
    name: 'notifications_summary',
    title: 'สรุปการแจ้งเตือน',
    description: 'จำนวนการแจ้งเตือนของครูที่ยังไม่อ่าน และจำนวนแยกตามประเภทในช่วง N วัน (ค่าเริ่มต้น 1, สูงสุด 14) · Teacher notification counts by kind.',
    input: z.object({ days: z.number().int().min(1).max(14).default(1) }),
    async run(db, a, t) {
      const since = t - a.days * DAY
      const rows = await db.all<{ kind: string; n: number }>(sql`
        SELECT kind, sum(count) AS n FROM teacher_notifications WHERE created_at >= ${since} GROUP BY kind ORDER BY n DESC`)
      const [u] = await db.all<{ n: number }>(sql`SELECT count(*) AS n FROM teacher_notifications WHERE read_at IS NULL`)
      return { since: bkk(since), unread: u.n, byKind: rows.map((r) => ({ kind: r.kind, label: NOTIFY_LABEL[r.kind] ?? 'อื่น ๆ', count: r.n })) }
    },
  }),
  tool({
    name: 'weekly_summary',
    title: 'สรุปรายสัปดาห์',
    description:
      'ข้อความสรุปคาบสอนและการเดินทางรายสัปดาห์ (เสาร์–ศุกร์) แบบที่ครูส่งทุกสัปดาห์ · weekOffset 0 = สัปดาห์ล่าสุด, -1 = สัปดาห์ก่อน (ถึง -4) · Weekly teaching periods and trips summary.',
    input: z.object({ weekOffset: z.number().int().min(-4).max(0).default(0) }),
    async run(db, a, t) {
      const w = summaryWeek(todayBangkok(t))
      const from = addDay(w.from, a.weekOffset * 7)
      const to = addDay(w.to, a.weekOffset * 7)
      const r = await workloadRange(db, from, to, t)
      return { from, to, text: weeklySummaryText(r.days, '').trim() }
    },
  }),
]
