import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import worker from '../src/server/index'

/** ข้อมูลจำลองขนาดเท่าระบบจริง (ธ.ค. 2026) — ใช้วัดว่าแต่ละส่วนอ่านฐานข้อมูลกี่แถว (โควตาฟรีของ D1 = 5 ล้านแถว/วัน) */
export async function seedRealistic(t: number) {
  const day = 86400_000
  const seq = (n: number) => `WITH RECURSIVE q(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM q WHERE i < ${n - 1})`
  const start = t - 60 * day
  const run = (s: string) => env.DB.prepare(s).run()
  await run(`UPDATE terms SET started_at = ${start - day}`)
  await run(`${seq(5)} INSERT INTO schools (id, name, created_at) SELECT 's' || i, 'รร' || i, ${start} FROM q`)
  await run(`${seq(13)} INSERT INTO classes (id, school_id, grade, name, join_code, created_at) SELECT 'c' || i, 's' || (i % 5), 1 + i % 6, 'ห้อง ' || i, 'JOIN' || i, ${start} FROM q`)
  await run(`${seq(291)} INSERT INTO students (id, zipgrade_id, class_id, first_name, last_name, sort_order, created_at, updated_at) SELECT 'st' || i, 10000 + i, 'c' || (i % 13), 'ก', 'ข', i, ${start}, ${start} FROM q`)
  await run(`${seq(1236)} INSERT INTO sessions (id, kind, student_id, token_hash, created_at, last_seen_at, expires_at) SELECT 'se' || i, 'student', 'st' || (i % 291), 'h' || i, ${start}, ${start}, ${t + day} FROM q`)
  await run(`${seq(69)} INSERT INTO assignments (id, class_id, title, due_at, max_score, submit_mode, created_at, updated_at) SELECT 'a' || i, 'c' || (i % 13), 'งาน ' || i, ${start} + i * ${day}, 10, 'both', ${start} + i * 1000, ${start} FROM q`)
  await run(`INSERT INTO submissions (id, assignment_id, student_id, status, submitted_at, updated_at) SELECT 'su' || a.id || st.id, a.id, st.id, 'graded', ${start}, ${start} FROM assignments a JOIN students st ON st.class_id = a.class_id ORDER BY a.id LIMIT 951`)
  await run(`UPDATE submissions SET status = 'submitted' WHERE id IN (SELECT id FROM submissions LIMIT 3)`)
  await run(`${seq(42)} INSERT INTO score_items (id, class_id, title, category, max_score, taken_on, published, created_at, updated_at) SELECT 'i' || i, 'c' || (i % 13), 'สอบ ' || i, 'quiz', 10, date(${t} / 1000 - 86400 * i, 'unixepoch'), 1, ${start}, ${start} FROM q`)
  await run(`INSERT INTO scores (id, item_id, student_id, score, updated_at) SELECT 'sc' || i.id || st.id, i.id, st.id, 5, ${start} FROM score_items i JOIN students st ON st.class_id = i.class_id ORDER BY i.id LIMIT 771`)
  await run(`UPDATE scores SET absent = 1, score = 0 WHERE id IN (SELECT s.id FROM scores s JOIN score_items i ON i.id = s.item_id WHERE i.taken_on > date(${t} / 1000 - 86400 * 7, 'unixepoch') LIMIT 9)`)
  await run(`${seq(5252)} INSERT INTO notifications (id, student_id, title, dedupe_key, created_at, pushed_at, shown_at) SELECT 'n' || i, 'st' || (i % 291), 'แจ้ง', 'k' || i, ${start} + i * 900000, ${t}, ${t} FROM q`)
  await run(`${seq(4750)} INSERT INTO point_events (id, student_id, delta, reason, source, ref_id, created_at) SELECT 'p' || i, 'st' || (i % 291), 5, 'x', 'manual', 'r' || i, ${start} + i * 1000000 FROM q`)
  await run(`${seq(130)} INSERT INTO attendance_days (id, class_id, date, created_at) SELECT 'd' || i, 'c' || (i % 13), date(${t} / 1000 - 86400 * (1 + (i / 13) * 5), 'unixepoch'), ${start} FROM q`)
  await run(`INSERT INTO attendance_records (id, day_id, student_id, status, source, updated_at) SELECT 'r' || d.id || st.id, d.id, st.id, 'present', 'teacher', ${start} FROM attendance_days d JOIN students st ON st.class_id = d.class_id LIMIT 2233`)
  await run(`${seq(421)} INSERT INTO teacher_notifications (id, kind, title, dedupe_key, created_at, pushed_at) SELECT 'tn' || i, 'x', 'x', 'tk' || i, ${start} + i * 12000000, ${t} FROM q`)
  await run(`${seq(20)} INSERT INTO makeup_exams (id, score_item_id, student_id, status, submitted_at, created_at, updated_at) SELECT 'm' || i, 'i' || i, 'st' || i, 'graded', ${t - day}, ${start}, ${start} FROM q`)
  await run(`${seq(347)} INSERT INTO makeup_photos (id, exam_id, at, kind, key) SELECT 'ph' || i, 'm' || (i % 20), ${t - day}, 'face', 'k' || i FROM q`)
  // สอนทุกวัน วันละ 3 ช่วง
  await run(`${seq(21)} INSERT INTO timetable_slots (id, class_id, weekday, start, "end", created_at) SELECT 'ts' || i, 'c' || (i % 13), 1 + i % 7, CASE i / 7 WHEN 0 THEN '08:30' WHEN 1 THEN '10:30' ELSE '13:30' END, CASE i / 7 WHEN 0 THEN '10:10' WHEN 1 THEN '12:10' ELSE '15:10' END, ${start} FROM q`)
}

export type Reads = { total: number; by: Map<string, number> }
/** หุ้ม D1 แล้วนับ rows_read ของทุกคำสั่ง */
export function countingEnv(): { env: typeof env; reads: Reads } {
  const reads: Reads = { total: 0, by: new Map() }
  const add = (sql: string, n: number) => {
    reads.total += n
    const k = sql.replace(/\s+/g, ' ').trim().slice(0, 150)
    reads.by.set(k, (reads.by.get(k) ?? 0) + n)
  }
  const wrap = (sql: string, s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(o, p) {
        if (p === 'bind') return (...v: unknown[]) => wrap(sql, o.bind(...v))
        if (p === 'all' || p === 'run')
          return async () => {
            const r = await o[p as 'all']()
            add(sql, r.meta.rows_read)
            return r
          }
        // raw() ไม่บอกจำนวนแถวที่อ่าน — SELECT รันซ้ำด้วย all() เพื่อนับ
        if (p === 'raw')
          return async (...a: []) => {
            if (/^\s*(select|with)/i.test(sql)) add(sql, (await o.all()).meta.rows_read)
            return o.raw(...a)
          }
        const f = Reflect.get(o, p)
        return typeof f === 'function' ? f.bind(o) : f
      },
    })
  const DB = new Proxy(env.DB, {
    get(o, p) {
      if (p === 'prepare') return (sql: string) => wrap(sql, o.prepare(sql))
      const f = Reflect.get(o, p)
      return typeof f === 'function' ? f.bind(o) : f
    },
  })
  return { env: { ...env, DB }, reads }
}

export async function readsOfGet(path: string, cookie: string): Promise<Reads & { status: number }> {
  const c = countingEnv()
  const ctx = createExecutionContext()
  const res = await worker.fetch(new Request(`http://x${path}`, { headers: { cookie } }), c.env, ctx)
  await res.text()
  await waitOnExecutionContext(ctx)
  return { ...c.reads, status: res.status }
}
