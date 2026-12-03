import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { BOSSES, BOSS_HP_PER_STUDENT, bossOf } from '../src/shared/boss'
import { resetDb } from './helpers'

beforeEach(resetDb)
void env

describe('รายชื่อบอส', () => {
  it('6 ตัว ภาพสี่เหลี่ยมและมีสีครบทุกตัวอักษร', () => {
    expect(BOSSES.map((b) => b.id)).toEqual(['slime', 'forget', 'bat', 'robot', 'ghost', 'phone'])
    expect(BOSS_HP_PER_STUDENT).toBe(12)
    for (const b of BOSSES) {
      expect(new Set(b.rows.map((r) => r.length)).size).toBe(1)
      for (const ch of new Set(b.rows.join('').replaceAll('.', ''))) expect(b.palette[ch]).toBeTruthy()
    }
  })
  it('เลือกบอสคงที่ต่อห้อง+สัปดาห์ และหมุนเวียนหลายตัว', () => {
    const W = 7 * 86400_000
    expect(bossOf('c1', 1000).id).toBe(bossOf('c1', 1000).id)
    const seen = new Set(Array.from({ length: 20 }, (_, i) => bossOf('c1', 1000 + i * W).id))
    expect(seen.size).toBeGreaterThanOrEqual(4)
  })
})
