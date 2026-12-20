import { eq } from 'drizzle-orm'
import { EMPTY_PREP, prepChecklistSchema, type PrepChecklist } from '../../shared/prep'
import type { Db } from '../db/client'
import { settings } from '../db/schema'

const KEY = 'prep_checklists'

export async function getPrep(db: Db): Promise<PrepChecklist> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY))
  if (!row) return EMPTY_PREP
  try {
    const r = prepChecklistSchema.safeParse(JSON.parse(row.value))
    return r.success ? r.data : EMPTY_PREP
  } catch {
    return EMPTY_PREP
  }
}

export async function savePrep(db: Db, p: PrepChecklist): Promise<PrepChecklist> {
  // ไม่เก็บโรงเรียนที่ไม่มีรายการ
  const clean: PrepChecklist = { common: p.common, bySchool: Object.fromEntries(Object.entries(p.bySchool).filter(([, v]) => v.length)) }
  const value = JSON.stringify(clean)
  await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
  return clean
}
