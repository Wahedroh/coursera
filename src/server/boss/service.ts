import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { BOSS_HP_PER_STUDENT, bossOf, type ClassBoss } from '../../shared/boss'
import { NO_NICKNAME } from '../../shared/battle'
import { TEST_ZIPGRADE_IDS } from '../../shared/eggItems'
import { weekStartBangkok } from '../../shared/quests'
import { newId, type Db } from '../db/client'
import { bossClaims, petSpans, studentAvatars, students } from '../db/schema'
import { apiError } from '../http'
import { syncCompanion } from '../pets/service'

const WEEK = 7 * 86400_000
const TOP = 5

/** บอสของห้องในสัปดาห์ที่เริ่ม weekStart · ไม่มีนักเรียนจริงในห้อง = null
 *  ดาเมจ = EXP บวกของสัปดาห์ (ไม่นับวงล้อ) · นักเรียนทดสอบไม่นับใน HP/ดาเมจ/อันดับ */
export async function classBoss(db: Db, classId: string, weekStart: number, viewerId: string | null): Promise<ClassBoss | null> {
  const roster = await db
    .select({ id: students.id, zipgradeId: students.zipgradeId, nickname: studentAvatars.nickname })
    .from(students)
    .leftJoin(studentAvatars, eq(studentAvatars.studentId, students.id))
    .where(and(eq(students.classId, classId), eq(students.active, true)))
  const real = roster.filter((s) => !TEST_ZIPGRADE_IDS.includes(s.zipgradeId))
  if (!real.length) return null
  const rows = await db.all<{ id: string; dmg: number }>(sql`
    SELECT e.student_id AS id, sum(CASE WHEN e.delta > 0 THEN e.delta ELSE 0 END) AS dmg
    FROM point_events e JOIN students s ON s.id = e.student_id
    WHERE s.class_id = ${classId} AND s.active = 1 AND e.source <> 'wheel'
      AND e.created_at >= ${weekStart} AND e.created_at < ${weekStart + WEEK}
    GROUP BY e.student_id`)
  const realIds = new Set(real.map((s) => s.id))
  const dmg = new Map(rows.filter((r) => realIds.has(r.id) && r.dmg > 0).map((r) => [r.id, r.dmg]))
  const hp = real.length * BOSS_HP_PER_STUDENT
  const damage = [...dmg.values()].reduce((a, b) => a + b, 0)
  const defeated = damage >= hp
  const top = real
    .filter((s) => dmg.has(s.id))
    .sort((a, b) => dmg.get(b.id)! - dmg.get(a.id)!)
    .slice(0, TOP)
    .map((s) => ({ nickname: (s.nickname ?? '').trim() || NO_NICKNAME, damage: dmg.get(s.id)!, mine: s.id === viewerId }))
  let mine: ClassBoss['mine'] = null
  if (viewerId && roster.some((s) => s.id === viewerId)) {
    const [c] = await db.select({ id: bossClaims.id }).from(bossClaims).where(and(eq(bossClaims.studentId, viewerId), eq(bossClaims.weekStart, weekStart)))
    const d = dmg.get(viewerId) ?? 0
    mine = { damage: d, claimed: !!c, canClaim: defeated && d > 0 && !c }
  }
  const b = bossOf(classId, weekStart)
  return { week: weekStart, endsAt: weekStart + WEEK, boss: { id: b.id, name: b.name }, hp, damage, defeated, helpers: dmg.size, notHelped: real.length - dmg.size, top, mine }
}

/** บอสสัปดาห์นี้ + บอสสัปดาห์ก่อน (เฉพาะที่ล้มแล้วและยังรับรางวัลได้) */
export async function studentBosses(db: Db, studentId: string, classId: string, t: number): Promise<{ current: ClassBoss | null; previous: ClassBoss | null }> {
  const w = weekStartBangkok(t)
  const current = await classBoss(db, classId, w, studentId)
  const prev = await classBoss(db, classId, w - WEEK, studentId)
  return { current, previous: prev?.mine?.canClaim ? prev : null }
}

/** รับรางวัลล้มบอส (สัปดาห์นี้หรือสัปดาห์ก่อน): ความผูกพัน +20 ให้คู่หูตอนนี้ · ไม่มี EXP */
export async function claimBoss(db: Db, studentId: string, classId: string, week: number, t: number): Promise<void> {
  const w = weekStartBangkok(t)
  if (week !== w && week !== w - WEEK) throw apiError('boss_week_closed', 'หมดเวลารับรางวัลบอสสัปดาห์นี้แล้ว', 400)
  const b = await classBoss(db, classId, week, studentId)
  if (!b?.defeated || !b.mine) throw apiError('boss_alive', 'บอสยังไม่ล้ม — ช่วยกันอีกนิด!', 409)
  if (b.mine.claimed) throw apiError('boss_claimed', 'รับรางวัลไปแล้ว', 409)
  if (b.mine.damage <= 0) throw apiError('boss_no_help', 'ต้องช่วยตีบอสก่อนจึงรับรางวัลได้', 403)
  await syncCompanion(db, studentId, t)
  const [span] = await db.select({ c: petSpans.characterId }).from(petSpans).where(and(eq(petSpans.studentId, studentId), isNull(petSpans.toAt))).orderBy(desc(petSpans.fromAt)).limit(1)
  const res = await db
    .insert(bossClaims)
    .values({ id: newId(), studentId, classId, weekStart: week, characterId: span?.c ?? null, claimedAt: t })
    .onConflictDoNothing()
    .returning({ id: bossClaims.id })
  if (!res.length) throw apiError('boss_claimed', 'รับรางวัลไปแล้ว', 409)
}
