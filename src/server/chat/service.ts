import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm'
import { CHAT_GAP_MS, CHAT_PAGE, CHAT_RETENTION_DAYS, DEFAULT_CHAT_SETTINGS, chatOpenAt, findBadWord, mentionsIn, type ChatMessage, type ChatRoom, type ChatSettings, type TeacherChatRoom } from '../../shared/chat'
import { bangkokClock } from '../../shared/timetable'
import { newId, type Db } from '../db/client'
import { chatMessages, chatMutes, chatReads, chatReports, chatSettings, classes, studentAvatars, students } from '../db/schema'
import { apiError } from '../http'
import { enqueue } from '../push/service'
import { notifyTeacher } from '../teacherNotify/service'

const DAY = 86400_000
type Roster = Map<string, { name: string; first: string; nick: string }>

async function className(db: Db, classId: string): Promise<string> {
  const [c] = await db.select({ name: classes.name }).from(classes).where(eq(classes.id, classId))
  if (!c) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  return c.name
}

export async function getChatSettings(db: Db, classId: string): Promise<ChatSettings & { updatedAt: number }> {
  const [r] = await db.select().from(chatSettings).where(eq(chatSettings.classId, classId))
  return r ? { enabled: r.enabled, from: r.openFrom, to: r.openTo, words: r.words, updatedAt: r.updatedAt } : { ...DEFAULT_CHAT_SETTINGS, updatedAt: 0 }
}

export async function saveChatSettings(db: Db, classId: string, s: ChatSettings, t: number): Promise<void> {
  await className(db, classId)
  const words = [...new Set(s.words.map((w) => w.trim()).filter(Boolean))]
  const v = { enabled: s.enabled, openFrom: s.from, openTo: s.to, words, updatedAt: t }
  await db.insert(chatSettings).values({ classId, ...v }).onConflictDoUpdate({ target: chatSettings.classId, set: v })
}

/** ชื่อที่แสดงในแชท: ชื่อจริง (ชื่อเล่นถ้ามี) — ไม่มีนามสกุล */
async function roster(db: Db, classId: string): Promise<Roster> {
  const rows = await db
    .select({ id: students.id, first: students.firstName, nick: studentAvatars.nickname })
    .from(students)
    .leftJoin(studentAvatars, eq(studentAvatars.studentId, students.id))
    .where(eq(students.classId, classId))
  return new Map(rows.map((r) => [r.id, { first: r.first, nick: r.nick ?? '', name: r.nick ? `${r.first} (${r.nick})` : r.first }]))
}

async function mutedUntil(db: Db, studentId: string, t: number): Promise<number | null> {
  const [m] = await db.select().from(chatMutes).where(eq(chatMutes.studentId, studentId))
  if (!m) return null
  if (m.until === null) return -1
  return m.until > t ? m.until : null
}

/** เวอร์ชันของห้อง: ข้อความล่าสุดที่เปลี่ยน + จำนวน (ไม่เปลี่ยน = ไม่ต้องส่งข้อความซ้ำ) */
async function version(db: Db, classId: string): Promise<string> {
  const [r] = await db.all<{ v: number | null; n: number }>(sql`SELECT max(updated_at) AS v, count(*) AS n FROM chat_messages WHERE class_id = ${classId}`)
  return `${r?.v ?? 0}:${r?.n ?? 0}`
}

async function messages(db: Db, classId: string, ros: Roster, viewer: { kind: 'teacher' } | { kind: 'student'; studentId: string }): Promise<ChatMessage[]> {
  const rows = (await db.select().from(chatMessages).where(eq(chatMessages.classId, classId)).orderBy(desc(chatMessages.createdAt), desc(chatMessages.id)).limit(CHAT_PAGE)).reverse()
  const ids = rows.map((r) => r.id)
  const reps = ids.length ? await db.select({ m: chatReports.messageId, s: chatReports.studentId }).from(chatReports).where(inArray(chatReports.messageId, ids)) : []
  return rows.map((r) => {
    const deleted = r.deletedAt ? (r.deletedBy ?? 'teacher') : null
    const mine = viewer.kind === 'teacher' ? r.studentId === null : r.studentId === viewer.studentId
    const mrep = reps.filter((x) => x.m === r.id)
    return {
      id: r.id,
      author: r.studentId ? { kind: 'student', id: r.studentId, name: ros.get(r.studentId)?.name ?? 'นักเรียน' } : { kind: 'teacher', id: null, name: 'ครู' },
      body: deleted ? null : r.body,
      deleted,
      createdAt: r.createdAt,
      mine,
      ...(viewer.kind === 'teacher' ? { reports: mrep.length } : { reportedByMe: mrep.some((x) => x.s === viewer.studentId) }),
    }
  })
}

async function room(db: Db, classId: string, t: number, viewer: { kind: 'teacher' } | { kind: 'student'; studentId: string }, since?: string): Promise<ChatRoom & { ros: Roster; settings: ChatSettings }> {
  const name = await className(db, classId)
  const s = await getChatSettings(db, classId)
  const v = `${await version(db, classId)}:${s.updatedAt}`
  const ros = await roster(db, classId)
  const open = chatOpenAt(s.from, s.to, bangkokClock(t).minute)
  const same = since === v
  return {
    className: name,
    enabled: s.enabled,
    open,
    from: s.from,
    to: s.to,
    mutedUntil: viewer.kind === 'student' ? await mutedUntil(db, viewer.studentId, t) : null,
    version: v,
    messages: same ? null : await messages(db, classId, ros, viewer),
    ros,
    settings: { enabled: s.enabled, from: s.from, to: s.to, words: s.words },
  }
}

export async function studentRoom(db: Db, studentId: string, classId: string, t: number, since?: string): Promise<ChatRoom> {
  const { ros: _r, settings: _s, ...r } = await room(db, classId, t, { kind: 'student', studentId }, since)
  if (!r.enabled) return { ...r, messages: [] }
  // เปิดดูแล้ว = อ่านแล้ว (บันทึกเฉพาะตอนมีข้อความเปลี่ยน — ไม่เขียนทุกครั้งที่ถามซ้ำ)
  if (r.messages) await db.insert(chatReads).values({ studentId, readAt: t }).onConflictDoUpdate({ target: chatReads.studentId, set: { readAt: t } })
  return r
}

export async function teacherRoom(db: Db, classId: string, t: number, since?: string): Promise<TeacherChatRoom> {
  const { ros, ...r } = await room(db, classId, t, { kind: 'teacher' }, since)
  const mutes = await db
    .select({ studentId: chatMutes.studentId, until: chatMutes.until })
    .from(chatMutes)
    .innerJoin(students, eq(students.id, chatMutes.studentId))
    .where(eq(students.classId, classId))
  const act = await db.select({ id: students.id }).from(students).where(and(eq(students.classId, classId), eq(students.active, true))).orderBy(students.sortOrder, students.zipgradeId)
  return {
    ...r,
    mutes: mutes.filter((m) => m.until === null || m.until > t).map((m) => ({ ...m, name: ros.get(m.studentId)?.name ?? '' })),
    students: act.map((x) => ({ id: x.id, name: ros.get(x.id)?.name ?? '' })),
  }
}

/** ข้อความใหม่ที่ยังไม่อ่าน (ของคนอื่น) — 0 ถ้าห้องนี้ปิดแชท */
export async function unreadCount(db: Db, studentId: string, classId: string): Promise<{ enabled: boolean; unread: number }> {
  const s = await getChatSettings(db, classId)
  if (!s.enabled) return { enabled: false, unread: 0 }
  const [r] = await db.all<{ n: number }>(sql`
    SELECT count(*) AS n FROM chat_messages m
    WHERE m.class_id = ${classId} AND m.deleted_at IS NULL AND (m.student_id IS NULL OR m.student_id != ${studentId})
      AND m.created_at > coalesce((SELECT read_at FROM chat_reads WHERE student_id = ${studentId}), 0)`)
  return { enabled: true, unread: r?.n ?? 0 }
}

/** แจ้งคนที่ถูก @ ชื่อจริง/ชื่อเล่น (ไม่แจ้งตัวเอง) */
async function notifyMentions(db: Db, ros: Roster, body: string, from: { id: string | null; name: string }, t: number, messageId: string) {
  const names = mentionsIn(body)
  if (!names.length) return
  const hit = [...ros.entries()].filter(([id, r]) => id !== from.id && names.some((n) => n === r.first.toLowerCase() || (r.nick && n === r.nick.toLowerCase())))
  if (hit.length)
    await enqueue(
      db,
      hit.map(([id]) => ({ studentId: id, title: `💬 ${from.name} พูดถึงคุณในแชทห้อง`, body: body.slice(0, 120), url: '/me/chat', dedupeKey: `chatm:${messageId}:${id}` })),
      t,
    )
}

export async function studentSend(db: Db, studentId: string, classId: string, body: string, t: number): Promise<{ id: string }> {
  const s = await getChatSettings(db, classId)
  if (!s.enabled) throw apiError('chat_closed', 'ครูยังไม่เปิดแชทห้องนี้', 403)
  if (!chatOpenAt(s.from, s.to, bangkokClock(t).minute)) throw apiError('chat_hours', `แชทเปิดให้คุยเวลา ${s.from}–${s.to} น.`, 403)
  const m = await mutedUntil(db, studentId, t)
  if (m !== null) throw apiError('chat_muted', m === -1 ? 'ครูปิดการส่งข้อความของคุณไว้' : 'ครูปิดการส่งข้อความของคุณชั่วคราว', 403)
  const [last] = await db.select({ t: chatMessages.createdAt }).from(chatMessages).where(eq(chatMessages.studentId, studentId)).orderBy(desc(chatMessages.createdAt)).limit(1)
  if (last && t - last.t < CHAT_GAP_MS) throw apiError('chat_too_fast', 'ส่งเร็วไป รอสักครู่แล้วส่งใหม่', 429)
  const ros = await roster(db, classId)
  const me = ros.get(studentId)
  const bad = findBadWord(body, s.words)
  if (bad) {
    // ไม่บันทึกข้อความ · แจ้งครู (รวมเป็นรายการเดียวต่อคนต่อชั่วโมง)
    await notifyTeacher(
      db,
      { kind: 'chat-blocked', title: `🚫 แชทถูกบล็อก (คำไม่สุภาพ) · ${await className(db, classId)}`, body: `${me?.name ?? ''}: ${body}`, url: `/teacher/classes/${classId}/chat`, dedupeKey: `chatblk:${studentId}:${Math.floor(t / 3600_000)}` },
      t,
    )
    throw apiError('chat_blocked', 'ข้อความมีคำไม่สุภาพ ส่งไม่ได้ (ครูได้รับแจ้งแล้ว)', 400)
  }
  const id = newId()
  await db.insert(chatMessages).values({ id, classId, studentId, body, createdAt: t, updatedAt: t })
  await notifyMentions(db, ros, body, { id: studentId, name: me?.first ?? 'เพื่อน' }, t, id)
  return { id }
}

/** ครูโพสต์: ส่งได้ทุกเวลา · แจ้งนักเรียนทั้งห้อง */
export async function teacherSend(db: Db, classId: string, body: string, t: number): Promise<{ id: string }> {
  await className(db, classId)
  const id = newId()
  await db.insert(chatMessages).values({ id, classId, studentId: null, body, createdAt: t, updatedAt: t })
  const act = await db.select({ id: students.id }).from(students).where(and(eq(students.classId, classId), eq(students.active, true)))
  if ((await getChatSettings(db, classId)).enabled)
    await enqueue(db, act.map((s) => ({ studentId: s.id, title: '💬 ครูโพสต์ในแชทห้อง', body: body.slice(0, 120), url: '/me/chat', dedupeKey: `chatt:${id}:${s.id}` })), t)
  return { id }
}

async function getMessage(db: Db, id: string) {
  const [m] = await db.select().from(chatMessages).where(eq(chatMessages.id, id))
  if (!m) throw apiError('message_not_found', 'ไม่พบข้อความนี้', 404)
  return m
}

/** นักเรียนลบได้เฉพาะของตัวเอง · ครูลบได้ทุกข้อความในห้อง */
export async function deleteMessage(db: Db, id: string, by: { kind: 'teacher' } | { kind: 'student'; studentId: string }, t: number): Promise<void> {
  const m = await getMessage(db, id)
  if (by.kind === 'student' && m.studentId !== by.studentId) throw apiError('forbidden', 'ลบได้เฉพาะข้อความของตัวเอง', 403)
  if (m.deletedAt) return
  await db
    .update(chatMessages)
    .set({ deletedAt: t, deletedBy: by.kind === 'teacher' ? 'teacher' : 'self', updatedAt: t })
    .where(and(eq(chatMessages.id, id), isNull(chatMessages.deletedAt)))
}

/** นักเรียนรายงานข้อความของคนอื่นในห้องตัวเอง → ครูได้แจ้งเตือน */
export async function reportMessage(db: Db, id: string, studentId: string, classId: string, t: number): Promise<void> {
  const m = await getMessage(db, id)
  if (m.classId !== classId) throw apiError('message_not_found', 'ไม่พบข้อความนี้', 404)
  if (m.studentId === studentId) throw apiError('own_message', 'รายงานข้อความของตัวเองไม่ได้', 400)
  if (m.deletedAt) return
  const done = await db.insert(chatReports).values({ id: newId(), messageId: id, studentId, createdAt: t }).onConflictDoNothing().returning({ id: chatReports.id })
  if (!done.length) return
  await db.update(chatMessages).set({ updatedAt: t }).where(eq(chatMessages.id, id))
  const ros = await roster(db, classId)
  const who = m.studentId ? (ros.get(m.studentId)?.name ?? '') : 'ครู'
  await notifyTeacher(
    db,
    { kind: 'chat-report', title: `🚩 มีคนรายงานข้อความแชท · ${await className(db, classId)}`, body: `${who}: ${m.body}`, url: `/teacher/classes/${classId}/chat`, dedupeKey: `chatrep:${id}` },
    t,
  )
}

/** ห้ามส่งชั่วคราว (นักเรียนยังอ่านได้) · hours null = จนกว่าครูปลด */
export async function muteStudent(db: Db, studentId: string, hours: number | null, t: number): Promise<void> {
  const [st] = await db.select({ id: students.id }).from(students).where(eq(students.id, studentId))
  if (!st) throw apiError('student_not_found', 'ไม่พบนักเรียน', 404)
  const until = hours === null ? null : t + hours * 3600_000
  await db.insert(chatMutes).values({ studentId, until, createdAt: t }).onConflictDoUpdate({ target: chatMutes.studentId, set: { until, createdAt: t } })
}
export async function unmuteStudent(db: Db, studentId: string): Promise<void> {
  await db.delete(chatMutes).where(eq(chatMutes.studentId, studentId))
}

/** ลบข้อความที่เก่ากว่า 30 วัน (พร้อมรายงานของข้อความนั้น) · ปลดห้ามส่งที่หมดเวลาแล้ว */
export async function purgeChat(db: Db, t: number): Promise<number> {
  const cut = t - CHAT_RETENTION_DAYS * DAY
  await db.run(sql`DELETE FROM chat_reports WHERE message_id IN (SELECT id FROM chat_messages WHERE created_at < ${cut})`)
  const res = await db.delete(chatMessages).where(lt(chatMessages.createdAt, cut)).returning({ id: chatMessages.id })
  await db.delete(chatMutes).where(lt(chatMutes.until, t))
  return res.length
}
