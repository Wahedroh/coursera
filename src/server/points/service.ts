import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import { avatarConfigSchema, DEFAULT_AVATAR, type AvatarConfig } from '../../shared/avatar'
import { NO_NICKNAME } from '../../shared/battle'
import { charactersOfSeason, RARITY_WEIGHTS, type Character, type Rarity } from '../../shared/characters'
import { BONUS_CHANCE, EGG_ITEMS, missingItems, TEST_ZIPGRADE_IDS } from '../../shared/eggItems'
import { EXP_PER_LEVEL, EXP_SOURCES, levelOf, type ExpBreakdown, type ExpSource } from '../../shared/points'
import { newId, now, type Db } from '../db/client'
import { classes, eggs, pointEvents, seating, settings, studentAvatars, students, terms } from '../db/schema'
import { termWindow } from '../terms/service'
import type { TermWindow } from '../../shared/terms'
import { apiError } from '../http'
import { syncCompanion } from '../pets/service'

export type Layout = { cols: number; seats: (string | null)[] }

export async function givePoints(db: Db, studentIds: string[], delta: number, reason: string): Promise<void> {
  const unique = [...new Set(studentIds)]
  // ≤ 60 คน (จำกัดที่ route) — ไม่เกินข้อจำกัด 100 ตัวแปรของ D1; ให้แต้มเฉพาะคนที่ยังอยู่ในห้อง
  const found = await db.select({ id: students.id }).from(students).where(and(inArray(students.id, unique), eq(students.active, true)))
  if (found.length !== unique.length) throw apiError('student_not_found', 'ไม่พบนักเรียน', 404)
  const t = now()
  const rows = unique.map((studentId) => ({ id: newId(), studentId, delta, reason, source: 'manual' as const, refId: null, createdAt: t }))
  for (let i = 0; i < rows.length; i += 10) await db.insert(pointEvents).values(rows.slice(i, i + 10))
}

/** แต้มของนักเรียนที่อยู่ในช่วงเทอม (EXP เริ่มนับใหม่ทุกเทอม) */
const inTerm = (w: TermWindow) => and(gte(pointEvents.createdAt, w.start), lt(pointEvents.createdAt, w.end))

export async function classPoints(db: Db, classId: string): Promise<{ studentId: string; exp: number; level: number; avatar: AvatarConfig; nickname: string }[]> {
  const w = await termWindow(db)
  const rows = await db
    .select({ studentId: students.id, exp: sql<number>`coalesce(sum(${pointEvents.delta}), 0)`, avatar: studentAvatars.config, nickname: studentAvatars.nickname })
    .from(students)
    .leftJoin(pointEvents, and(eq(pointEvents.studentId, students.id), inTerm(w)))
    .leftJoin(studentAvatars, eq(studentAvatars.studentId, students.id))
    .where(and(eq(students.classId, classId), eq(students.active, true)))
    .groupBy(students.id)
  return rows.map((r) => ({ ...r, level: levelOf(r.exp), avatar: parseAvatar(r.avatar), nickname: (r.nickname ?? '').trim() }))
}

export async function getSeating(db: Db, classId: string): Promise<Layout> {
  const roster = (
    await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.classId, classId), eq(students.active, true)))
      .orderBy(students.sortOrder, students.zipgradeId)
  ).map((s) => s.id)
  const [row] = await db.select().from(seating).where(eq(seating.classId, classId))
  if (!row) return { cols: 6, seats: roster }
  // ผังที่บันทึกไว้: ซ่อนคนที่ไม่อยู่ห้อง/ปิดใช้งาน และต่อท้ายนักเรียนที่ยังไม่มีที่นั่ง
  const active = new Set(roster)
  const seats = row.layout.seats.map((s) => (s && active.has(s) ? s : null))
  const placed = new Set(seats)
  return { cols: row.layout.cols, seats: [...seats, ...roster.filter((s) => !placed.has(s))] }
}

export async function saveSeating(db: Db, classId: string, layout: Layout): Promise<void> {
  const ids = layout.seats.filter((x): x is string => x !== null)
  const bad = () => apiError('invalid_layout', 'ผังที่นั่งไม่ถูกต้อง', 400)
  if (new Set(ids).size !== ids.length) throw bad()
  const roster = new Set(
    (await db.select({ id: students.id }).from(students).where(eq(students.classId, classId))).map((s) => s.id),
  )
  if (ids.some((id) => !roster.has(id))) throw bad()
  const [cls] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, classId))
  if (!cls) throw apiError('class_not_found', 'ไม่พบห้องเรียนนี้', 404)
  await db
    .insert(seating)
    .values({ classId, layout, updatedAt: now() })
    .onConflictDoUpdate({ target: seating.classId, set: { layout, updatedAt: now() } })
}

/** สุ่มตัวละครตามน้ำหนักความหายาก จากชุดของซีซัน; rand ∈ [0,1)
 *  ไม่ซ้ำกับตัวที่มีแล้ว จนกว่าจะครบทั้งชุด (ระดับที่ครบแล้วถูกตัดออก แล้วเฉลี่ยน้ำหนักระดับที่เหลือ) · ครบแล้วสุ่มได้ทุกตัวในชุด */
export function rollCharacter(rand: () => number, owned: ReadonlySet<string> = new Set(), set: Character[] = charactersOfSeason(1)): string {
  const left = set.filter((c) => !owned.has(c.id))
  return rollByRarity(rand, left.length ? left : set).id
}

/** สุ่ม 1 อย่างตามน้ำหนักความหายาก (ระดับที่ไม่มีในกองถูกตัดออก แล้วเฉลี่ยน้ำหนักระดับที่เหลือ) */
function rollByRarity<T extends { rarity: Rarity }>(rand: () => number, pool0: T[]): T {
  const tiers = RARITY_WEIGHTS.filter(([k]) => pool0.some((c) => c.rarity === k))
  const total = tiers.reduce((n, [, w]) => n + w, 0)
  let r = rand() * total
  let rarity = tiers[0][0]
  for (const [k, w] of tiers) {
    if (r < w) {
      rarity = k
      break
    }
    r -= w
  }
  const pool = pool0.filter((c) => c.rarity === rarity)
  return pool[Math.floor(rand() * pool.length) % pool.length]
}

/** ของแถมจากไข่: โอกาส BONUS_CHANCE · ไม่ซ้ำของที่มีแล้ว (มีครบทุกอย่างแล้ว = ไม่ได้) */
export function rollBonus(rand: () => number, owned: ReadonlySet<string>): string | null {
  if (rand() >= BONUS_CHANCE) return null
  const left = EGG_ITEMS.filter((x) => !owned.has(x.id))
  return left.length ? rollByRarity(rand, left).id : null
}

export async function ownedItems(db: Db, studentId: string): Promise<string[]> {
  const [st] = await db.select({ zipgradeId: students.zipgradeId }).from(students).where(eq(students.id, studentId))
  if (st && TEST_ZIPGRADE_IDS.includes(st.zipgradeId)) return EGG_ITEMS.map((x) => x.id)
  const rows = await db
    .select({ item: eggs.bonusItem })
    .from(eggs)
    .where(and(eq(eggs.studentId, studentId), isNotNull(eggs.bonusItem)))
    .orderBy(eggs.bonusAt)
  return rows.map((r) => r.item!)
}

/** ที่มาของ EXP เทอมนี้ของนักเรียน 1 คน: รวมตามประเภท + รายการทั้งหมด (ใหม่ก่อน) */
export async function expBreakdown(db: Db, studentId: string): Promise<ExpBreakdown> {
  const [st] = await db.select({ id: students.id }).from(students).where(eq(students.id, studentId))
  if (!st) throw apiError('student_not_found', 'ไม่พบนักเรียน', 404)
  const w = await termWindow(db)
  const events = await db
    .select({ delta: pointEvents.delta, reason: pointEvents.reason, source: pointEvents.source, createdAt: pointEvents.createdAt })
    .from(pointEvents)
    .where(and(eq(pointEvents.studentId, studentId), inTerm(w)))
    .orderBy(desc(pointEvents.createdAt))
  const exp = events.reduce((n, e) => n + e.delta, 0)
  const bySource = EXP_SOURCES.map((source) => {
    const xs = events.filter((e) => e.source === source)
    return { source, exp: xs.reduce((n, e) => n + e.delta, 0), count: xs.length }
  })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.exp - a.exp)
  return { exp, level: levelOf(exp), term: w.term.name, bySource, events: events.map((e) => ({ ...e, source: e.source as ExpSource })) }
}

export const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

/** EXP ของเทอม (ไม่ระบุ = เทอมปัจจุบัน) */
export async function studentExp(db: Db, studentId: string, w?: TermWindow): Promise<number> {
  const win = w ?? (await termWindow(db))
  const [{ exp }] = await db
    .select({ exp: sql<number>`coalesce(sum(${pointEvents.delta}), 0)` })
    .from(pointEvents)
    .where(and(eq(pointEvents.studentId, studentId), inTerm(win)))
  return exp
}

export async function progress(db: Db, studentId: string) {
  const w = await termWindow(db)
  const exp = await studentExp(db, studentId, w)
  const level = levelOf(exp)
  const t = now()
  // ไข่ของเทอมนี้ = 1 ใบต่อเลเวล (เลเวลนับใหม่ทุกเทอม)
  const have = new Set(
    (await db.select({ level: eggs.level }).from(eggs).where(and(eq(eggs.studentId, studentId), eq(eggs.termId, w.term.id)))).map((e) => e.level),
  )
  const missing = Array.from({ length: level }, (_, i) => i + 1).filter((l) => !have.has(l))
  for (let i = 0; i < missing.length; i += 10) {
    await db
      .insert(eggs)
      .values(missing.slice(i, i + 10).map((l) => ({ id: newId(), studentId, termId: w.term.id, level: l, createdAt: t })))
      .onConflictDoNothing()
  }
  // ไข่ทุกเทอม (ไข่เทอมก่อนที่ยังไม่เปิดยังเปิดได้ และได้ตัวละครของซีซันเทอมนั้น)
  const myEggs = await db
    .select({ id: eggs.id, level: eggs.level, characterId: eggs.characterId, openedAt: eggs.openedAt, season: sql<number>`coalesce(${terms.season}, 1)`, termName: terms.name })
    .from(eggs)
    .leftJoin(terms, eq(terms.id, eggs.termId))
    .where(eq(eggs.studentId, studentId))
    .orderBy(eggs.createdAt, eggs.level)
  const history = await db
    .select({ delta: pointEvents.delta, reason: pointEvents.reason, createdAt: pointEvents.createdAt })
    .from(pointEvents)
    .where(and(eq(pointEvents.studentId, studentId), inTerm(w)))
    .orderBy(desc(pointEvents.createdAt))
    .limit(30)
  return { exp, level, nextLevelAt: (level + 1) * EXP_PER_LEVEL, term: { name: w.term.name, season: w.term.season }, eggs: myEggs, history, items: await ownedItems(db, studentId), gifts: await giftCount(db, studentId) }
}

export async function openEgg(db: Db, studentId: string, eggId: string, rand = secureRandom): Promise<{ characterId: string; bonus: string | null }> {
  const [egg] = await db
    .select({ id: eggs.id, season: sql<number>`coalesce(${terms.season}, 1)` })
    .from(eggs)
    .leftJoin(terms, eq(terms.id, eggs.termId))
    .where(and(eq(eggs.id, eggId), eq(eggs.studentId, studentId)))
  if (!egg) throw apiError('egg_not_found', 'ไม่พบไข่ใบนี้', 404)
  const owned = new Set(
    (await db.select({ c: eggs.characterId }).from(eggs).where(and(eq(eggs.studentId, studentId), isNotNull(eggs.characterId)))).map((e) => e.c!),
  )
  // สัตว์วิเศษสุ่มเหมือนเดิม (ไม่กระทบโอกาสครบชุด) แล้วค่อยสุ่มของแถม
  const characterId = rollCharacter(rand, owned, charactersOfSeason(egg.season))
  const bonus = rollBonus(rand, new Set(await ownedItems(db, studentId)))
  const t = now()
  const res = await db
    .update(eggs)
    .set({ characterId, openedAt: t, bonusItem: bonus, bonusAt: t })
    .where(and(eq(eggs.id, eggId), eq(eggs.studentId, studentId), isNull(eggs.openedAt)))
    .returning({ id: eggs.id })
  if (!res.length) throw apiError('egg_already_opened', 'ไข่ใบนี้เปิดไปแล้ว', 409)
  // ยังไม่ได้เลือกคู่หู = ตัวใหม่สุดเป็นคู่หู → เปลี่ยนช่วงความผูกพันตอนนี้
  await syncCompanion(db, studentId, t)
  return { characterId, bonus }
}

/** กล่องของขวัญ: ไข่ที่เปิดก่อนมีระบบของแถม ได้สุ่มของแถมย้อนหลังใบละครั้ง */
export async function giftCount(db: Db, studentId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(eggs).where(and(eq(eggs.studentId, studentId), isNotNull(eggs.openedAt), isNull(eggs.bonusAt)))
  return r.n
}

export async function openGift(db: Db, studentId: string, rand = secureRandom): Promise<{ bonus: string | null; left: number }> {
  const [egg] = await db
    .select({ id: eggs.id })
    .from(eggs)
    .where(and(eq(eggs.studentId, studentId), isNotNull(eggs.openedAt), isNull(eggs.bonusAt)))
    .orderBy(eggs.openedAt)
    .limit(1)
  if (!egg) throw apiError('no_gift', 'ไม่มีกล่องของขวัญแล้ว', 404)
  const bonus = rollBonus(rand, new Set(await ownedItems(db, studentId)))
  const res = await db
    .update(eggs)
    .set({ bonusItem: bonus, bonusAt: now() })
    .where(and(eq(eggs.id, egg.id), isNull(eggs.bonusAt)))
    .returning({ id: eggs.id })
  if (!res.length) throw apiError('gift_already_opened', 'กล่องนี้เปิดไปแล้ว', 409)
  return { bonus, left: await giftCount(db, studentId) }
}

const leaderboardKey = (classId: string) => `leaderboard_enabled:${classId}`

export async function leaderboardEnabled(db: Db, classId: string): Promise<boolean> {
  const [row] = await db.select().from(settings).where(eq(settings.key, leaderboardKey(classId)))
  return row ? JSON.parse(row.value) === true : false
}

export async function setLeaderboard(db: Db, classId: string, enabled: boolean): Promise<void> {
  const value = JSON.stringify(enabled)
  await db.insert(settings).values({ key: leaderboardKey(classId), value }).onConflictDoUpdate({ target: settings.key, set: { value } })
}

export async function leaderboard(db: Db, classId: string, studentId: string) {
  if (!(await leaderboardEnabled(db, classId))) throw apiError('leaderboard_disabled', 'ครูยังไม่เปิดกระดานจัดอันดับ', 403)
  const w = await termWindow(db)
  const rows = await db
    .select({ id: students.id, firstName: students.firstName, exp: sql<number>`coalesce(sum(${pointEvents.delta}), 0)`, avatar: studentAvatars.config, nickname: studentAvatars.nickname })
    .from(students)
    .leftJoin(pointEvents, and(eq(pointEvents.studentId, students.id), inTerm(w)))
    .leftJoin(studentAvatars, eq(studentAvatars.studentId, students.id))
    .where(and(eq(students.classId, classId), eq(students.active, true)))
    .groupBy(students.id)
  // แต้มเท่ากันได้อันดับเท่ากัน (1, 2, 2, 4) และเรียงชื่อเพื่อให้ลำดับคงที่
  const sorted = rows.sort((a, b) => b.exp - a.exp || a.firstName.localeCompare(b.firstName, 'th'))
  return sorted
    .map((r, i) => ({ r, rank: sorted.findIndex((x) => x.exp === r.exp) + 1, i }))
    .filter(({ rank }) => rank <= 10)
    // แสดงชื่อเล่นในเกมแทนชื่อจริง (ยังไม่ตั้ง → NO_NICKNAME)
    .map(({ r, rank }) => ({ rank, nickname: r.nickname?.trim() || NO_NICKNAME, exp: r.exp, level: levelOf(r.exp), isMe: r.id === studentId, avatar: parseAvatar(r.avatar) }))
}

/** ค่าที่เก็บไว้ผิดรูปแบบ (เช่น ตัวเลือกที่ถูกเอาออกในเวอร์ชันหลัง) → ใช้ค่าเริ่มต้น */
const parseAvatar = (v: unknown): AvatarConfig => {
  const r = avatarConfigSchema.safeParse(v)
  return r.success ? r.data : DEFAULT_AVATAR
}

/** สัตว์วิเศษที่ฟักได้แล้ว (ทุกเทอม · ใหม่สุดก่อน · ไม่ซ้ำ) */
async function ownedPets(db: Db, studentId: string): Promise<string[]> {
  const rows = await db
    .select({ c: eggs.characterId })
    .from(eggs)
    .where(and(eq(eggs.studentId, studentId), isNotNull(eggs.characterId)))
    .orderBy(desc(eggs.openedAt))
  return [...new Set(rows.map((r) => r.c!))]
}

export async function getAvatar(db: Db, studentId: string): Promise<{ nickname: string; config: AvatarConfig; isDefault: boolean; items: string[]; pets: string[] }> {
  const [row] = await db.select().from(studentAvatars).where(eq(studentAvatars.studentId, studentId))
  const items = await ownedItems(db, studentId)
  const pets = await ownedPets(db, studentId)
  return row ? { nickname: row.nickname, config: parseAvatar(row.config), isDefault: false, items, pets } : { nickname: '', config: DEFAULT_AVATAR, isDefault: true, items, pets }
}

export async function saveAvatar(db: Db, studentId: string, nickname: string, config: AvatarConfig, t: number): Promise<void> {
  const missing = missingItems(config, new Set(await ownedItems(db, studentId)))
  if (missing.length) throw apiError('item_locked', `ยังไม่มี ${missing.join(', ')} — เปิดไข่เพื่อปลดล็อก`, 400)
  if (config.pet && config.pet !== 'none' && !(await ownedPets(db, studentId)).includes(config.pet)) throw apiError('pet_locked', 'ยังไม่มีสัตว์วิเศษตัวนี้ — เปิดไข่เพื่อสะสม', 400)
  const values = { nickname, config, updatedAt: t }
  await db.insert(studentAvatars).values({ studentId, ...values }).onConflictDoUpdate({ target: studentAvatars.studentId, set: values })
  await syncCompanion(db, studentId, t)
}
