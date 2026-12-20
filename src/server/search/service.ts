import { and, desc, eq, like, or } from 'drizzle-orm'
import type { SearchResult } from '../../shared/search'
import type { Db } from '../db/client'
import { assignments, classes, students } from '../db/schema'

const LIMIT = 8


/** ค้นหาด่วน (⌘K): นักเรียน · ห้อง · งาน ที่ยังใช้งาน */
export async function quickSearch(db: Db, raw: string): Promise<SearchResult> {
  // ตัด % และ _ (ตัวพิเศษของ LIKE) ออกจากคำค้น
  const q = raw.replace(/[%_]/g, '').trim().slice(0, 60)
  if (!q) return { students: [], classes: [], assignments: [] }
  const p = `%${q}%`
  const esc = (col: Parameters<typeof like>[0]) => like(col, p)
  const [st, cl, as] = await Promise.all([
    db
      .select({ id: students.id, zipgradeId: students.zipgradeId, title: students.title, firstName: students.firstName, lastName: students.lastName, className: classes.name })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(students.active, true), eq(classes.archived, false), or(esc(students.firstName), esc(students.lastName), esc(students.zipgradeId))))
      .orderBy(classes.name, students.sortOrder)
      .limit(LIMIT),
    db.select({ id: classes.id, name: classes.name }).from(classes).where(and(eq(classes.archived, false), esc(classes.name))).orderBy(classes.name).limit(LIMIT),
    db
      .select({ id: assignments.id, classId: assignments.classId, title: assignments.title, className: classes.name })
      .from(assignments)
      .innerJoin(classes, eq(classes.id, assignments.classId))
      .where(and(eq(classes.archived, false), esc(assignments.title)))
      .orderBy(desc(assignments.createdAt))
      .limit(LIMIT),
  ])
  return {
    students: st.map((s) => ({ id: s.id, zipgradeId: s.zipgradeId, name: `${s.title ?? ''}${s.firstName} ${s.lastName}`.trim(), className: s.className })),
    classes: cl,
    assignments: as,
  }
}
