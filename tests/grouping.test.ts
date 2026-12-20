import { describe, expect, it } from 'vitest'
import { groupsForSize, mixedGroups } from '../src/shared/grouping'

const people = (scores: (number | null)[]) => scores.map((score, i) => ({ id: `s${i}`, score }))
let seed = 1
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

describe('จัดกลุ่มคละความสามารถ', () => {
  it('แจกแบบงู: ผลรวมคะแนนแต่ละกลุ่มใกล้กัน · ขนาดต่างกันไม่เกิน 1 · ทุกคนอยู่ครบไม่ซ้ำ', () => {
    const ps = people([100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5])
    const g = mixedGroups(ps, 3, rand)
    expect(g).toHaveLength(3)
    const sizes = g.map((x) => x.length)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
    expect(new Set(g.flat().map((p) => p.id)).size).toBe(11)
    // คนเก่ง 3 อันดับแรกอยู่คนละกลุ่ม
    expect(new Set(['s0', 's1', 's2'].map((id) => g.findIndex((x) => x.some((p) => p.id === id)))).size).toBe(3)
    const sums = g.map((x) => x.reduce((n, p) => n + p.score!, 0))
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThanOrEqual(40)
  })
  it('ไม่มีคะแนนก็จัดได้ · จำนวนกลุ่มไม่เกินจำนวนคน · กลุ่มละ n คน', () => {
    expect(mixedGroups(people([null, null, 50]), 5, rand)).toHaveLength(3)
    expect(mixedGroups([], 3, rand)).toEqual([[]])
    expect(groupsForSize(31, 4)).toBe(8)
    expect(groupsForSize(3, 10)).toBe(1)
  })
})
