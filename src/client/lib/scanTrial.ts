import { judge, trialParts, type Judged } from '../../shared/omr/trial'
import { items, type GroupRead } from '../../shared/omr/read'
import { layoutOf } from '../../shared/omr/layout'

/** ผลทดลองเก็บในเครื่องนี้เท่านั้น (ไม่ส่งขึ้นระบบ ไม่ยุ่งกับสมุดคะแนน) */
const KEY = 'omrTrial.v2'
export type Row = Judged & { /** ครูบอกว่าฝนไม่ตรงใบโจทย์เอง → ไม่นับ */ skip?: boolean }
export type TrialResult = { sheet: number; at: number; rows: Row[]; image?: string }

export function loadTrial(): TrialResult[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** คืน false ถ้าเครื่องไม่ให้บันทึก */
export function saveTrial(list: TrialResult[]): boolean {
  for (const l of [list, list.map((r) => ({ ...r, image: undefined }))]) {
    try {
      localStorage.setItem(KEY, JSON.stringify(l))
      return true
    } catch {
      // ที่เก็บเต็ม → ลองใหม่แบบไม่เก็บภาพ
    }
  }
  return false
}

export function record(sheet: number, read: GroupRead[], image?: string): TrialResult {
  const result: TrialResult = { sheet, at: Date.now(), rows: judge(sheet, items(read, layoutOf(trialParts(sheet))!.groups)), image }
  saveTrial([...loadTrial().filter((r) => r.sheet !== sheet), result].sort((a, b) => a.sheet - b.sheet))
  return result
}

export function tally(list: TrialResult[]) {
  const rows = list.flatMap((r) => r.rows).filter((r) => !r.skip)
  const n = (v: Judged['verdict']) => rows.filter((r) => r.verdict === v).length
  return { total: rows.length, right: n('right'), ask: n('ask'), wrong: n('wrong') }
}
