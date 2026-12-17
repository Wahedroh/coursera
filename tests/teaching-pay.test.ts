import { describe, expect, it } from 'vitest'
import { teachingPay } from '../src/shared/teachingPay'

describe('ค่าสอน 3 กลุ่ม', () => {
  it('ห้อง Change = ทุกโรงยกเว้นประทีป/คัมภีร์ · คาบละ 350 · เดินทาง 200 (ดารุลฟุรกอน 400) · รวมกลุ่ม · รวมทั้งหมด', () => {
    const p = teachingPay([
      { name: 'ดรุณศาสน์วิทยา', periods: 10, visits: 4 },
      { name: 'ดารุลฟุรกอน', periods: 4, visits: 2 },
      { name: 'ประทีปวิทยา', periods: 12, visits: 4 },
      { name: 'คัมภีร์วิทยา', periods: 3, visits: 3 },
      { name: 'ไม่ได้ไป', periods: 0, visits: 0 },
    ])
    const [change, prateep, khampee] = p.groups
    expect(change.label).toBe('ห้อง Change')
    expect(change.schools.map((s) => [s.name, s.teach, s.travel, s.total])).toEqual([
      ['ดรุณศาสน์วิทยา', 3500, 800, 4300],
      ['ดารุลฟุรกอน', 1400, 800, 2200],
    ])
    expect(change).toMatchObject({ periods: 14, trips: 6, teach: 4900, travel: 1600, total: 6500 })
    expect(prateep).toMatchObject({ label: 'ประทีปวิทยา', periods: 12, trips: 4, teach: 4200, travel: 800, total: 5000 })
    expect(khampee).toMatchObject({ label: 'คัมภีร์วิทยา', periods: 3, trips: 3, teach: 1050, travel: 600, total: 1650 })
    expect(p).toMatchObject({ periods: 29, trips: 13, teach: 10150, travel: 3000, total: 13150 })
  })
  it('สอน/ชดออนไลน์: คาบละ 75% ของ 350 = 262.5 · ไม่มีค่าเดินทาง', () => {
    const p = teachingPay([
      { name: 'ประสานวิทยามูลนิธิ', periods: 6, onlinePeriods: 2, visits: 2 }, // ที่โรงเรียน 4 + ออนไลน์ 2
      { name: 'คัมภีร์วิทยา', periods: 3, onlinePeriods: 3, visits: 0 }, // ออนไลน์ล้วน
    ])
    expect(p.groups[0].schools[0]).toMatchObject({ periods: 4, onlinePeriods: 2, onlineRate: 262.5, teach: 4 * 350 + 2 * 262.5, travel: 400, total: 2325 })
    expect(p.groups[2]).toMatchObject({ periods: 0, onlinePeriods: 3, trips: 0, teach: 787.5, travel: 0, total: 787.5 })
    expect(p).toMatchObject({ periods: 4, onlinePeriods: 5, total: 3112.5 })
  })
  it('ยังไม่มีคาบ: ทุกกลุ่มเป็น 0', () => {
    const p = teachingPay([])
    expect(p.groups.map((g) => g.total)).toEqual([0, 0, 0])
    expect(p.total).toBe(0)
  })
})
