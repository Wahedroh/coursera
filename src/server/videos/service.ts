import { and, asc, desc, eq, inArray, like, ne, sql } from 'drizzle-orm'
import { EXP_RULES, VIDEO_WATCH_RATIO } from '../../shared/points'
import { mergeRanges, MISSED_STATUSES, parseYouTubeId, rangeSeconds, seenOf, type StudentVideo, type StudentVideoDetail, type TeacherVideo, type VideoInput, type VideoProgressInput, type VideoViewers, type VideoWatchResult } from '../../shared/videos'
import { topicName, type LessonClip } from '../../shared/lessons'
import { newId, type Db } from '../db/client'
import { attendanceDays, attendanceRecords, classes, pointEvents, studentAvatars, students, videoProgress, videos } from '../db/schema'
import { apiError } from '../http'
import { keepTopics, planTopics } from '../lessons/service'
import { DONE, missedOn } from './notify'

export const videoNotFound = () => apiError('video_not_found', 'ไม่พบคลิปนี้', 404)

const toRow = (input: VideoInput) => ({ title: input.title, description: input.description, youtubeId: parseYouTubeId(input.url)!, questions: input.questions ?? [] })
/** วันที่เรียน · ใครต้องดู · กำหนดดู (ไม่ส่งมา = คงเดิม) · "เฉพาะคนที่ขาด" ใช้ได้เมื่อระบุวันที่เรียน */
function plan(input: VideoInput, old: Pick<typeof videos.$inferSelect, 'taughtOn' | 'audience' | 'dueOn'> = { taughtOn: null, audience: 'all', dueOn: null }) {
  const taughtOn = input.taughtOn === undefined ? old.taughtOn : input.taughtOn
  return { taughtOn, audience: taughtOn ? (input.audience ?? old.audience) : ('all' as const), dueOn: input.dueOn === undefined ? old.dueOn : input.dueOn }
}

export async function createVideos(db: Db, classIds: string[], input: VideoInput, t: number, sched?: Map<string, { published: boolean; publishAt: number | null }>): Promise<string[]> {
  const unique = [...new Set(classIds)]
  for (const id of unique) {
    const [c] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, id))
    if (!c) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  }
  const topics = input.topicIds?.length ? await planTopics(db, unique) : null
  const inPlan = (classId: string) => (topics ? keepTopics(topics.get(classId), input.topicIds!).map((x) => x.id) : [])
  const rows = unique.map((classId) => ({ id: newId(), classId, ...toRow(input), ...plan(input), topicIds: inPlan(classId), ...(sched?.get(classId) ?? {}), createdAt: t }))
  for (const r of rows) await db.insert(videos).values(r)
  return rows.map((r) => r.id)
}

const cols = { id: videos.id, title: videos.title, description: videos.description, youtubeId: videos.youtubeId, published: videos.published, publishAt: videos.publishAt, createdAt: videos.createdAt, questions: videos.questions, taughtOn: videos.taughtOn, audience: videos.audience, dueOn: videos.dueOn, topicIds: videos.topicIds }

export async function listVideos(db: Db, classId: string): Promise<TeacherVideo[]> {
  const rows = await db.select(cols).from(videos).where(eq(videos.classId, classId)).orderBy(desc(videos.createdAt))
  if (!rows.length) return []
  // นับเฉพาะนักเรียนที่ยังอยู่ในห้อง: เริ่มดู (มีความคืบหน้า/ได้ EXP) · ดูครบเกณฑ์ (ได้ EXP หรือถึงเกณฑ์ VIDEO_WATCH_RATIO)
  const stats = await db.all<{ videoId: string; started: number; done: number }>(sql`
    SELECT v.id AS videoId,
      (SELECT count(*) FROM students s WHERE s.class_id = v.class_id AND s.active = 1 AND (
        EXISTS (SELECT 1 FROM video_progress p WHERE p.video_id = v.id AND p.student_id = s.id)
        OR EXISTS (SELECT 1 FROM point_events e WHERE e.source = 'video' AND e.ref_id = v.id || ':' || s.id))) AS started,
      (SELECT count(*) FROM students s WHERE s.class_id = v.class_id AND s.active = 1 AND (
        EXISTS (SELECT 1 FROM video_progress p WHERE p.video_id = v.id AND p.student_id = s.id AND p.percent >= ${Math.round(VIDEO_WATCH_RATIO * 100)})
        OR EXISTS (SELECT 1 FROM point_events e WHERE e.source = 'video' AND e.ref_id = v.id || ':' || s.id))) AS done
    FROM videos v WHERE v.class_id = ${classId}`)
  const [{ total }] = await db.all<{ total: number }>(sql`SELECT count(*) AS total FROM students WHERE class_id = ${classId} AND active = 1`)
  const by = new Map(stats.map((x) => [x.videoId, x]))
  // คนที่ไม่ได้มาเรียนในวันของคลิป ดูครบแล้วกี่คน
  const missedRows = rows.some((r) => r.taughtOn)
    ? await db.all<{ videoId: string; total: number; done: number }>(sql`
        SELECT v.id AS videoId, coalesce(sum(r.status IN (${sql.raw(MISSED_STATUSES.map((x) => `'${x}'`).join(', '))})), 0) AS total,
          coalesce(sum(r.status IN (${sql.raw(MISSED_STATUSES.map((x) => `'${x}'`).join(', '))}) AND ${DONE}), 0) AS done
        FROM videos v CROSS JOIN attendance_days d ON d.class_id = v.class_id AND d.date = v.taught_on
          CROSS JOIN attendance_records r ON r.day_id = d.id CROSS JOIN students s ON s.id = r.student_id AND s.active = 1 AND s.class_id = v.class_id
        WHERE v.class_id = ${classId} GROUP BY v.id`)
    : []
  const missed = new Map(missedRows.map(({ videoId, ...m }) => [videoId, m]))
  return rows.map((r) => ({ ...r, missed: missed.get(r.id) ?? null, views: { started: by.get(r.id)?.started ?? 0, done: by.get(r.id)?.done ?? 0, total } }))
}

/** รายชื่อนักเรียนในห้องกับเปอร์เซ็นต์ที่ดูคลิปนี้ (สูงสุดที่เคยดู) — เรียงคนที่ดูมากก่อน คนที่ยังไม่ดูอยู่ท้าย */
export async function videoViewers(db: Db, id: string): Promise<VideoViewers> {
  const v = await getVideo(db, id)
  const roster = await db
    .select({ id: students.id, zipgradeId: students.zipgradeId, firstName: students.firstName, lastName: students.lastName, nickname: studentAvatars.nickname })
    .from(students)
    .leftJoin(studentAvatars, eq(studentAvatars.studentId, students.id))
    .where(and(eq(students.classId, v.classId), eq(students.active, true)))
    .orderBy(students.sortOrder, students.zipgradeId)
  const prog = new Map((await db.select().from(videoProgress).where(eq(videoProgress.videoId, id))).map((p) => [p.studentId, p]))
  const rewarded = new Set(
    (await db.select({ ref: pointEvents.refId }).from(pointEvents).where(and(eq(pointEvents.source, 'video'), like(pointEvents.refId, `${id}:%`)))).map((r) => (r.ref ?? '').split(':')[1]),
  )
  const missed = v.taughtOn ? await missedOn(db, v.classId, v.taughtOn) : null
  const pass = Math.round(VIDEO_WATCH_RATIO * 100)
  const viewers = roster.map((s, i) => {
    const p = prog.get(s.id)
    const nq = v.questions.length
    // ได้ EXP จากคลิปที่มีคำถาม = เคยตอบถูกครบ (รวมคนที่ได้ก่อนเริ่มเก็บผลคำตอบ)
    const quiz = nq && p?.quizAttempts ? { attempts: p.quizAttempts, best: p.quizBest ?? 0, last: p.quizLast ?? 0 } : nq && rewarded.has(s.id) ? { attempts: 1, best: nq, last: nq } : null
    return { id: s.id, no: i + 1, zipgradeId: s.zipgradeId, name: `${s.firstName} ${s.lastName}`.trim(), nickname: s.nickname ?? '', percent: p?.percent ?? null, rewarded: rewarded.has(s.id), updatedAt: p?.updatedAt ?? null, missed: missed?.get(s.id) ?? null, waiting: !rewarded.has(s.id) && (p?.percent ?? 0) < pass && (v.audience === 'all' || !!missed?.has(s.id)), quiz }
  })
  const pct = (x: (typeof viewers)[number]) => x.percent ?? (x.rewarded ? Math.round(VIDEO_WATCH_RATIO * 100) : -1)
  // คนที่ไม่ได้มาเรียนวันนั้นอยู่บนสุด แล้วเรียงคนที่ดูมากก่อน
  viewers.sort((a, b) => Number(!!b.missed) - Number(!!a.missed) || pct(b) - pct(a) || a.no - b.no)
  const done = viewers.filter((x) => x.rewarded || (x.percent ?? 0) >= Math.round(VIDEO_WATCH_RATIO * 100)).length
  let quiz: VideoViewers['quiz'] = null
  if (v.questions.length) {
    const latest = viewers.map((x) => prog.get(x.id)?.quizAnswers).filter((a): a is number[] => Array.isArray(a) && a.length === v.questions.length)
    quiz = {
      total: v.questions.length,
      answered: viewers.filter((x) => x.quiz).length,
      passed: viewers.filter((x) => x.quiz && x.quiz.best === v.questions.length).length,
      questions: v.questions.map((q, i) => {
        const counts = q.choices.map((_, k) => latest.filter((a) => a[i] === k).length)
        return { q: q.q, hasImage: !!(q as { image?: string }).image, choices: q.choices, answer: q.answer, counts, correct: counts[q.answer] ?? 0, answered: latest.length }
      }),
    }
  }
  return { title: v.title, published: v.published, taughtOn: v.taughtOn, checked: !!missed, audience: v.audience, dueOn: v.dueOn, total: viewers.length, started: viewers.filter((x) => x.percent !== null || x.rewarded).length, done, viewers, quiz }
}

async function getVideo(db: Db, id: string) {
  const [v] = await db.select().from(videos).where(eq(videos.id, id))
  if (!v) throw videoNotFound()
  return v
}

export async function updateVideo(db: Db, id: string, input: VideoInput) {
  const before = await getVideo(db, id)
  const topicIds = input.topicIds ? keepTopics((await planTopics(db, [before.classId])).get(before.classId), input.topicIds).map((x) => x.id) : before.topicIds
  const set = { ...toRow(input), ...plan(input, before), topicIds }
  await db.update(videos).set(set).where(eq(videos.id, id))
  // เปลี่ยนเป็นอีกคลิป: ช่วงที่เคยดูใช้กับคลิปใหม่ไม่ได้ (เปอร์เซ็นต์เดิมยังเก็บไว้)
  if (set.youtubeId !== before.youtubeId) await db.update(videoProgress).set({ seen: [], position: 0 }).where(eq(videoProgress.videoId, id))
  return { before, after: { ...before, ...set } }
}

/** คืนสถานะก่อนแก้ (ไว้ตัดสินว่าต้องแจ้งนักเรียนไหม) */
export async function setVideoPublished(db: Db, id: string, published: boolean) {
  const v = await getVideo(db, id)
  await db.update(videos).set({ published, publishAt: null }).where(eq(videos.id, id))
  return v
}

export async function deleteVideo(db: Db, id: string): Promise<void> {
  await getVideo(db, id)
  await db.delete(videoProgress).where(eq(videoProgress.videoId, id))
  await db.delete(videos).where(eq(videos.id, id))
}

const visible = (classId: string) => and(eq(videos.classId, classId), eq(videos.published, true))
const studentCols = { id: videos.id, title: videos.title, description: videos.description, youtubeId: videos.youtubeId, createdAt: videos.createdAt, questions: videos.questions, taughtOn: videos.taughtOn, audience: videos.audience, dueOn: videos.dueOn, topicIds: videos.topicIds }
type Row = Pick<typeof videos.$inferSelect, keyof typeof studentCols>
/** ซ่อนเฉลย · กำหนดดูแสดงเฉพาะคนที่ต้องดู */
const forStudent = ({ questions, audience, dueOn, topicIds: _, ...v }: Row, x: { rewarded: boolean; percent: number; missed: boolean; topics: string[] }): StudentVideo => ({
  ...v,
  ...x,
  dueOn: audience === 'all' || x.missed ? dueOn : null,
  quiz: (questions as { q: string; image?: string; choices: string[] }[]).map(({ q, image, choices }) => ({ q, choices, ...(image ? { image } : {}) })),
})

/** ชื่อหัวข้อในแผนของคลิป (อ่านแผนเฉพาะเมื่อมีคลิปที่ผูกไว้) */
async function topicNames(db: Db, classId: string, rows: { topicIds: string[] }[]): Promise<(ids: string[]) => string[]> {
  const topics = rows.some((r) => r.topicIds.length) ? (await planTopics(db, [classId])).get(classId) : undefined
  return (ids) => keepTopics(topics, ids).map(topicName)
}

/** คลิปที่ผูกกับหัวข้อในแผน สำหรับหน้า "เนื้อหาที่เรียน" ของนักเรียน (เก่าก่อน = ตามลำดับที่สอน) */
export async function lessonClips(db: Db, classId: string, studentId: string): Promise<LessonClip[]> {
  const rows = await db
    .select({ id: videos.id, title: videos.title, topicIds: videos.topicIds })
    .from(videos)
    .where(and(visible(classId), ne(videos.topicIds, sql`'[]'`)))
    .orderBy(asc(videos.createdAt))
  if (!rows.length) return []
  const [got, prog] = await Promise.all([rewardedSet(db, studentId), percentOf(db, studentId)])
  return rows.map((v) => {
    const percent = prog.get(v.id) ?? 0
    return { ...v, percent, done: got.has(v.id) || percent >= Math.round(VIDEO_WATCH_RATIO * 100) }
  })
}
const percentOf = async (db: Db, studentId: string) =>
  new Map((await db.select({ id: videoProgress.videoId, percent: videoProgress.percent }).from(videoProgress).where(eq(videoProgress.studentId, studentId))).map((p) => [p.id, p.percent]))

/** วันที่นักเรียนคนนี้ไม่ได้มาเรียน (ในห้องนี้ เฉพาะวันที่ของคลิป) */
async function missedDates(db: Db, studentId: string, classId: string, dates: (string | null)[]): Promise<Set<string>> {
  const want = new Set(dates.filter((d): d is string => !!d))
  if (!want.size) return new Set()
  const rows = await db
    .select({ date: attendanceDays.date })
    .from(attendanceRecords)
    .innerJoin(attendanceDays, eq(attendanceDays.id, attendanceRecords.dayId))
    .where(and(eq(attendanceRecords.studentId, studentId), eq(attendanceDays.classId, classId), inArray(attendanceRecords.status, [...MISSED_STATUSES])))
  return new Set(rows.map((r) => r.date).filter((d) => want.has(d)))
}

const refOf = (videoId: string, studentId: string) => `${videoId}:${studentId}`

async function rewardedSet(db: Db, studentId: string): Promise<Set<string>> {
  const rows = await db
    .select({ ref: pointEvents.refId })
    .from(pointEvents)
    .where(and(eq(pointEvents.source, 'video'), eq(pointEvents.studentId, studentId), like(pointEvents.refId, `%:${studentId}`)))
  return new Set(rows.map((r) => (r.ref ?? '').split(':')[0]))
}

export async function videosForStudent(db: Db, classId: string, studentId: string): Promise<StudentVideo[]> {
  const rows = await db.select(studentCols).from(videos).where(visible(classId)).orderBy(desc(videos.createdAt))
  if (!rows.length) return []
  const got = await rewardedSet(db, studentId)
  const prog = await percentOf(db, studentId)
  const names = await topicNames(db, classId, rows)
  const missed = await missedDates(db, studentId, classId, rows.map((v) => v.taughtOn))
  return rows.map((v) => forStudent(v, { rewarded: got.has(v.id), percent: prog.get(v.id) ?? 0, missed: !!v.taughtOn && missed.has(v.taughtOn), topics: names(v.topicIds) }))
}

async function visibleVideo(db: Db, id: string, classId: string) {
  const [v] = await db.select(studentCols).from(videos).where(and(eq(videos.id, id), visible(classId)))
  if (!v) throw videoNotFound()
  return v
}

const progressOf = async (db: Db, id: string, studentId: string) =>
  (await db.select().from(videoProgress).where(and(eq(videoProgress.videoId, id), eq(videoProgress.studentId, studentId))))[0]

export async function videoForStudent(db: Db, id: string, classId: string, studentId: string): Promise<StudentVideoDetail> {
  const v = await visibleVideo(db, id, classId)
  const p = await progressOf(db, id, studentId)
  const missed = await missedDates(db, studentId, classId, [v.taughtOn])
  return {
    ...forStudent(v, { rewarded: (await rewardedSet(db, studentId)).has(v.id), percent: p?.percent ?? 0, missed: missed.size > 0, topics: (await topicNames(db, classId, [v]))(v.topicIds) }),
    seen: p ? seenOf(p) : [],
    // บันทึกแบบเก่าไม่มีตำแหน่ง → ต่อจากวินาทีที่เคยดูถึง
    position: p ? (p.seen ? p.position : p.watchedSeconds) : 0,
    durationSeconds: p?.durationSeconds ?? null,
  }
}

/** บันทึกความคืบหน้า: รวมช่วงที่ดูครั้งนี้กับครั้งก่อน ๆ (ดูหลายวัน/หลายเครื่องนับต่อกัน) · เปอร์เซ็นต์ไม่ลดลง
 *  แอปที่เปิดค้างจากรุ่นเก่าส่งมาแค่จำนวนวินาที → เก็บค่าสูงสุดแบบเดิม */
async function saveProgress(db: Db, id: string, studentId: string, w: VideoProgressInput, t: number): Promise<{ percent: number; watched: number }> {
  const old = await progressOf(db, id, studentId)
  const d = w.durationSeconds
  const seen = w.seen ? mergeRanges([...(old ? seenOf(old) : []), ...w.seen], d) : (old?.seen ?? null)
  const watched = Math.min(d, Math.max(w.seen ? 0 : w.watchedSeconds, seen ? rangeSeconds(seen) : (old?.watchedSeconds ?? 0)))
  // ปัดลง: ดู 89.8% ต้องไม่ขึ้นว่า 90% ทั้งที่ยังไม่ได้ EXP
  const percent = Math.max(0, Math.min(100, Math.floor((watched * 100) / d)))
  const row = { percent, watchedSeconds: Math.round(watched), durationSeconds: Math.round(d), seen, position: w.position ?? old?.position ?? 0, updatedAt: t }
  const [r] = await db
    .insert(videoProgress)
    .values({ videoId: id, studentId, ...row, firstAt: t })
    .onConflictDoUpdate({
      target: [videoProgress.videoId, videoProgress.studentId],
      set: { ...row, percent: sql`max(${videoProgress.percent}, excluded.percent)`, watchedSeconds: sql`max(${videoProgress.watchedSeconds}, excluded.watched_seconds)` },
    })
    .returning({ percent: videoProgress.percent })
  return { percent: r.percent, watched }
}

export async function recordProgress(db: Db, id: string, classId: string, studentId: string, w: VideoProgressInput, t: number): Promise<{ percent: number }> {
  await visibleVideo(db, id, classId)
  return { percent: (await saveProgress(db, id, studentId, w, t)).percent }
}

/** ทบทวนคลิปถึงเกณฑ์ VIDEO_WATCH_RATIO (90%) ของความยาว (และตอบคำถามท้ายคลิปถูกทุกข้อ ถ้ามี) → +EXP (คลิปละครั้งต่อคน) */
export async function recordWatch(
  db: Db,
  id: string,
  classId: string,
  studentId: string,
  w: VideoProgressInput & { answers?: number[] },
  t: number,
): Promise<VideoWatchResult> {
  const v = await visibleVideo(db, id, classId)
  const { watched } = await saveProgress(db, id, studentId, w, t)
  if (watched + 1 < w.durationSeconds * VIDEO_WATCH_RATIO) throw apiError('not_enough', `ต้องดูอย่างน้อย ${Math.round(VIDEO_WATCH_RATIO * 100)}% ของคลิป`, 400)
  if (v.questions.length) {
    const answers = w.answers ?? []
    const correct = v.questions.filter((q, i) => answers[i] === q.answer).length
    // เก็บผลการตอบให้ครูดู (จำนวนครั้ง · ถูกมากสุด · ครั้งล่าสุด · คำตอบล่าสุด)
    if (answers.length === v.questions.length)
      await db
        .update(videoProgress)
        .set({ quizAttempts: sql`${videoProgress.quizAttempts} + 1`, quizBest: sql`max(coalesce(${videoProgress.quizBest}, 0), ${correct})`, quizLast: correct, quizAnswers: answers })
        .where(and(eq(videoProgress.videoId, id), eq(videoProgress.studentId, studentId)))
    // ตอบไม่ครบ/ผิด: ไม่บอกว่าข้อไหนผิด ให้ลองใหม่
    if (correct < v.questions.length) return { awarded: false, exp: EXP_RULES.video, correct, total: v.questions.length }
  }
  const res = await db
    .insert(pointEvents)
    .values({ id: newId(), studentId, delta: EXP_RULES.video, reason: `ทบทวนคลิป: ${v.title}`, source: 'video', refId: refOf(id, studentId), createdAt: t })
    .onConflictDoNothing()
    .returning({ id: pointEvents.id })
  return { awarded: res.length > 0, exp: EXP_RULES.video, ...(v.questions.length ? { correct: v.questions.length, total: v.questions.length } : {}) }
}
