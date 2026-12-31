import type { Group } from '../../shared/omr/layout'
import { EMPTY, items, type GroupRead } from '../../shared/omr/read'
import type { Ask, SheetAnswers } from '../../shared/scanScore'

/** ผลอ่านวง → คำตอบรายข้อ · ข้อที่ไม่แน่ใจเว้นคำตอบไว้ให้ครูตัดสิน ไม่เดา */
export function toAnswers(read: GroupRead[], groups: Group[]): SheetAnswers {
  const answers: string[] = []
  const asks: Ask[] = []
  for (const it of items(read, groups)) {
    answers[it.q - 1] = it.status === 'ok' ? it.value : ''
    if (it.status !== 'review') continue
    const why = it.groups.map((g) => read[g].why).find(Boolean) ?? 'format'
    // วงที่มีรอยทั้งหมด เช่น ฝน A กับ C → AC
    const seen = it.kind === 'num' ? it.value : groups[it.groups[0]].labels.filter((_, k) => read[it.groups[0]].fill[k] >= EMPTY).join('')
    asks.push({ q: it.q, why, read: seen.slice(0, 10) })
  }
  if (!asks.length && answers.every((a) => a === '')) asks.push({ q: 0, why: 'empty', read: '' })
  return { answers, asks }
}
