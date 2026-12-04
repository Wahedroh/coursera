import { describe, expect, it } from 'vitest'
import { parsePastedColumn, parseScore, scoreInputSchema, scoreItemInputSchema, scoreStats } from '../src/shared/scores'

describe('parseScore', () => {
  it('ว่าง = ยังไม่กรอก', () => {
    expect(parseScore('', 10)).toEqual({ ok: true, value: null })
    expect(parseScore('   ', 10)).toEqual({ ok: true, value: null })
  })
  it('รับทศนิยม 2 ตำแหน่งและคอมมา', () => {
    expect(parseScore(' 7.5 ', 10)).toEqual({ ok: true, value: 7.5 })
    expect(parseScore('7,25', 10)).toEqual({ ok: true, value: 7.25 })
    expect(parseScore('0', 10)).toEqual({ ok: true, value: 0 })
    expect(parseScore('10', 10)).toEqual({ ok: true, value: 10 })
  })
  it('ปฏิเสธค่าผิด', () => {
    for (const v of ['1,000', '10.001', '-1', '11', 'abc', '1e1', '5.', '.5.5', 'Infinity']) expect(parseScore(v, 10)).toEqual({ ok: false })
  })
})

describe('parsePastedColumn', () => {
  it('แยกบรรทัด เก็บบรรทัดว่าง ตัดบรรทัดท้าย', () => {
    expect(parsePastedColumn('8\r\n\r\n9.5\r\n')).toEqual(['8', '', '9.5'])
    expect(parsePastedColumn('8\n9')).toEqual(['8', '9'])
  })
  it('เอาคอลัมน์แรกเมื่อวางหลายคอลัมน์', () => {
    expect(parsePastedColumn('8\tก\n9\tข\n')).toEqual(['8', '9'])
  })
})

describe('scoreStats', () => {
  it('สรุปเฉพาะช่องที่กรอก', () => {
    expect(scoreStats([8, null, 6, 10])).toEqual({ filled: 3, avg: 8, max: 10, min: 6 })
    expect(scoreStats([null])).toEqual({ filled: 0, avg: null, max: null, min: null })
  })
})

describe('schemas', () => {
  it('รายการคะแนน', () => {
    const ok = { title: 'สอบย่อย 1', category: 'quiz', maxScore: 20, takenOn: '2026-10-20' }
    expect(scoreItemInputSchema.safeParse(ok).success).toBe(true)
    expect(scoreItemInputSchema.safeParse({ ...ok, maxScore: 0 }).success).toBe(false)
    expect(scoreItemInputSchema.safeParse({ ...ok, maxScore: 10.005 }).success).toBe(false)
    expect(scoreItemInputSchema.safeParse({ ...ok, takenOn: '2026-02-30' }).success).toBe(false)
    expect(scoreItemInputSchema.safeParse({ ...ok, category: 'x' }).success).toBe(false)
    expect(scoreItemInputSchema.safeParse({ ...ok, title: ' ' }).success).toBe(false)
  })
  it('คะแนนรายคน', () => {
    expect(scoreInputSchema.safeParse({ score: null, absent: true, note: '' }).success).toBe(true)
    expect(scoreInputSchema.safeParse({ score: 5, absent: false, note: 'x'.repeat(501) }).success).toBe(false)
  })
})

describe('topScorers / topScorersText (คัดลอก 3 อันดับแรก)', () => {
  const row = (firstName: string, score: number | null, absent = false, title: string | null = 'เด็กหญิง') =>
    ({ id: firstName, zipgradeId: firstName, title, firstName, lastName: 'ใจดี', score, absent, note: '' }) as never
  it('เรียงจากมากไปน้อย · คะแนนเท่ากันได้อันดับเดียวกัน · ไม่นับขาดสอบ/ยังไม่กรอก', async () => {
    const { topScorers } = await import('../src/shared/scores')
    const rows = [row('ก', 30), row('ข', 37), row('ค', 35), row('ง', 35), row('จ', 33), row('ฉ', 40, true), row('ช', null)]
    expect(topScorers(rows).map((x) => [x.rank, x.name, x.score])).toEqual([
      [1, 'เด็กหญิงข ใจดี', 37],
      [2, 'เด็กหญิงค ใจดี', 35],
      [2, 'เด็กหญิงง ใจดี', 35],
    ])
    // อันดับ 3 เสมอกันหลายคน → ได้ทุกคน
    expect(topScorers([row('ก', 10), row('ข', 9), row('ค', 8), row('ง', 8)]).map((x) => x.rank)).toEqual([1, 2, 3, 3])
    expect(topScorers([row('ก', null), row('ข', 5, true)])).toEqual([])
  })
  it('ข้อความพร้อมแชร์มีเหรียญ ชื่อรายการ ห้อง และคะแนนเต็ม', async () => {
    const { topScorers, topScorersText } = await import('../src/shared/scores')
    const text = topScorersText(topScorers([row('ก', 37), row('ข', 33), row('ค', 29), row('ง', 3, false, null)]), { title: 'สอบย่อย 1', className: 'ชั้น 1', maxScore: 40 })
    expect(text).toBe(['🏆 3 อันดับแรก · สอบย่อย 1', 'ชั้น 1 · คะแนนเต็ม 40', '🥇 เด็กหญิงก ใจดี — 37', '🥈 เด็กหญิงข ใจดี — 33', '🥉 เด็กหญิงค ใจดี — 29'].join('\n'))
  })
})
