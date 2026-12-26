import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { shownPet } from '../../shared/avatar'
import { EGG_ITEMS, secretPets, TEST_ZIPGRADE_IDS } from '../../shared/eggItems'
import { BOND_STAGES, DUPLICATE_BOND, stageOf, type Stage } from '../../shared/evolution'
import type { PetState } from '../../shared/pets'
import { newId, type Db } from '../db/client'
import { bossClaims, eggs, petSpans, petStages, studentAvatars, students } from '../db/schema'
import { termWindow } from '../terms/service'
import { apiError } from '../http'

/** สัตว์ทุกตัวที่มี + จำนวนใบต่อตัว: สัตว์ในชุดซีซัน (ฟักใหม่สุดก่อน) แล้วต่อด้วยตัวละครลึกลับ (ได้เป็นของแถม)
 *  ตัวลึกลับอยู่ท้ายเสมอ — คนที่ไม่ได้เลือกคู่หูใช้ตัวแรก คู่หูจึงไม่เปลี่ยนเองเพราะของแถม */
export async function petsOf(db: Db, studentId: string): Promise<{ order: string[]; count: Map<string, number> }> {
  const rows = await db
    .select({ zipgradeId: students.zipgradeId, c: eggs.characterId, bonus: eggs.bonusItem })
    .from(students)
    .leftJoin(eggs, eq(eggs.studentId, students.id))
    .where(eq(students.id, studentId))
    .orderBy(desc(eggs.openedAt))
  const count = new Map<string, number>()
  for (const { c } of rows) if (c) count.set(c, (count.get(c) ?? 0) + 1)
  const items = TEST_ZIPGRADE_IDS.includes(rows[0]?.zipgradeId ?? '') ? EGG_ITEMS.map((x) => x.id) : rows.flatMap((r) => (r.bonus ? [r.bonus] : []))
  for (const id of secretPets(items)) count.set(id, 1)
  return { order: [...count.keys()], count }
}

/** คู่หูตอนนี้ (ตามที่ตัวละครแสดง) · null = ไม่มี/ปิดไว้ */
async function companionOf(db: Db, studentId: string, pets: string[]): Promise<string | null> {
  const [av] = await db.select({ config: studentAvatars.config }).from(studentAvatars).where(eq(studentAvatars.studentId, studentId))
  const pet = (av?.config as { pet?: unknown } | undefined)?.pet
  return shownPet({ pet: typeof pet === 'string' ? pet : null }, pets)
}

/** ให้ช่วงคู่หูที่เปิดอยู่ตรงกับคู่หูปัจจุบัน — เรียกหลังบันทึกตัวละคร/เปิดไข่ และก่อนอ่านความผูกพัน
 *  ครั้งแรก: เปิดช่วงย้อนไปตั้งแต่ต้นเทอมปัจจุบัน (EXP เทอมนี้นับให้คู่หูทันที) */
export async function syncCompanion(db: Db, studentId: string, t: number, pets?: string[]): Promise<void> {
  const current = await companionOf(db, studentId, pets ?? (await petsOf(db, studentId)).order)
  const [open] = await db.select().from(petSpans).where(and(eq(petSpans.studentId, studentId), isNull(petSpans.toAt))).orderBy(desc(petSpans.fromAt)).limit(1)
  if (open && open.characterId === current) return
  // คำขอพร้อมกันหลายอัน: unique index (ช่วงเปิดได้คนละ 1) + ปิดเฉพาะช่วงที่ยังเปิด → ไม่มีทางมีช่วงเปิดซ้อน (ซึ่งจะนับ EXP ซ้ำ)
  if (open) {
    const at = Math.max(t, open.fromAt)
    await db.batch([
      db.update(petSpans).set({ toAt: at }).where(and(eq(petSpans.id, open.id), isNull(petSpans.toAt))),
      db.insert(petSpans).values({ id: newId(), studentId, characterId: current, fromAt: at, toAt: null }).onConflictDoNothing(),
    ])
    return
  }
  const [any] = await db.select({ id: petSpans.id }).from(petSpans).where(eq(petSpans.studentId, studentId)).limit(1)
  const start = any ? t : Math.min((await termWindow(db)).start, t)
  await db.insert(petSpans).values({ id: newId(), studentId, characterId: current, fromAt: start, toAt: null }).onConflictDoNothing()
}

/** บอสประจำสัปดาห์เลิกใช้แล้ว — ความผูกพันที่เคยได้ (ครั้งละ 20) ยังนับอยู่ ร่างของสัตว์จะได้ไม่ถอย */
const BOSS_BOND_REWARD = 20

/** ความผูกพันของสัตว์แต่ละตัว = EXP บวกในช่วงที่เป็นคู่หู + รางวัลล้มบอสตอนเป็นคู่หู + ตัวซ้ำ */
async function bonds(db: Db, studentId: string, count: Map<string, number>): Promise<Map<string, number>> {
  const rows = await db.all<{ c: string; bond: number }>(sql`
    SELECT s.character_id AS c, coalesce(sum(CASE WHEN e.delta > 0 THEN e.delta ELSE 0 END), 0) AS bond
    FROM pet_spans s JOIN point_events e
      ON e.student_id = s.student_id AND e.created_at >= s.from_at AND (s.to_at IS NULL OR e.created_at < s.to_at)
    WHERE s.student_id = ${studentId} AND s.character_id IS NOT NULL
    GROUP BY s.character_id`)
  const claims = await db
    .select({ c: bossClaims.characterId, n: sql<number>`count(*)` })
    .from(bossClaims)
    .where(and(eq(bossClaims.studentId, studentId), isNotNull(bossClaims.characterId)))
    .groupBy(bossClaims.characterId)
  const out = new Map<string, number>()
  for (const [c, n] of count) out.set(c, (n - 1) * DUPLICATE_BOND)
  for (const r of rows) if (out.has(r.c)) out.set(r.c, out.get(r.c)! + r.bond)
  for (const r of claims) if (out.has(r.c!)) out.set(r.c!, out.get(r.c!)! + r.n * BOSS_BOND_REWARD)
  return out
}

export async function petState(db: Db, studentId: string, t: number): Promise<PetState> {
  const [st] = await db.select({ zipgradeId: students.zipgradeId }).from(students).where(eq(students.id, studentId))
  if (!st) throw apiError('student_not_found', 'ไม่พบนักเรียน', 404)
  const { order, count } = await petsOf(db, studentId)
  await syncCompanion(db, studentId, t, order)
  const bond = await bonds(db, studentId, count)
  const saved = new Map(
    (await db.select().from(petStages).where(eq(petStages.studentId, studentId))).map((r) => [r.characterId, r]),
  )
  const stages: Record<string, Stage> = {}
  const raise: { characterId: string; maxStage: Stage }[] = []
  for (const c of order) {
    const now = stageOf(bond.get(c) ?? 0)
    const max = Math.max(now, saved.get(c)?.maxStage ?? 1) as Stage
    stages[c] = max
    if (max > (saved.get(c)?.maxStage ?? 1)) raise.push({ characterId: c, maxStage: max })
  }
  for (const r of raise) {
    await db
      .insert(petStages)
      .values({ studentId, characterId: r.characterId, maxStage: r.maxStage, seenStage: saved.get(r.characterId)?.seenStage ?? 1, updatedAt: t })
      .onConflictDoUpdate({ target: [petStages.studentId, petStages.characterId], set: { maxStage: r.maxStage, updatedAt: t } })
  }
  const current = await companionOf(db, studentId, order)
  const b = current ? (bond.get(current) ?? 0) : 0
  return {
    companion: current
      ? { characterId: current, bond: b, stage: stages[current], nextAt: stages[current] === 3 ? null : BOND_STAGES[stages[current]], seenStage: (saved.get(current)?.seenStage ?? 1) as Stage }
      : null,
    stages,
    isTest: TEST_ZIPGRADE_IDS.includes(st.zipgradeId),
  }
}

/** นักเรียนเห็นหน้าต่างฉลองร่างใหม่แล้ว */
export async function markStageSeen(db: Db, studentId: string, characterId: string, t: number): Promise<void> {
  const { count } = await petsOf(db, studentId)
  if (!count.has(characterId)) throw apiError('pet_not_found', 'ไม่พบสัตว์วิเศษตัวนี้', 404)
  await db
    .update(petStages)
    .set({ seenStage: sql`${petStages.maxStage}`, updatedAt: t })
    .where(and(eq(petStages.studentId, studentId), eq(petStages.characterId, characterId)))
}
