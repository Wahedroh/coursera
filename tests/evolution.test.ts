import { describe, expect, it } from 'vitest'
import { CHARACTERS, SECRET_CHARACTERS, shapeRows } from '../src/shared/characters'
import { BOND_STAGES, characterRows, nextStageAt, STAGE_LABEL, stageOf } from '../src/shared/evolution'

describe('วิวัฒนาการ', () => {
  it('เกณฑ์ร่าง 120 / 360', () => {
    expect(BOND_STAGES).toEqual([0, 120, 360])
    expect([0, 119, 120, 359, 360, 9999].map(stageOf)).toEqual([1, 1, 2, 2, 3, 3])
    expect(nextStageAt(50)).toBe(120)
    expect(nextStageAt(200)).toBe(360)
    expect(nextStageAt(400)).toBeNull()
    expect(STAGE_LABEL[3]).toBe('ร่างสมบูรณ์')
  })

  it('ทุกตัว (รวมตัวลับ) มีภาพทั้ง 3 ร่าง และร่างโตขึ้นเรื่อย ๆ', () => {
    for (const c of [...CHARACTERS, ...SECRET_CHARACTERS]) {
      expect(characterRows(c, 1)).toBe(shapeRows(c))
      const hs = ([1, 2, 3] as const).map((s) => {
        const rows = characterRows(c, s)
        expect(new Set(rows.map((r) => r.length)).size).toBe(1)
        expect(rows.join('')).toMatch(/^[.kbwycp]+$/)
        return rows.length
      })
      expect(hs[1]).toBeGreaterThan(hs[0])
      expect(hs[2]).toBeGreaterThan(hs[1])
    }
  })
})
