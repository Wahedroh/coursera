import { describe, expect, it } from 'vitest'
import { analyzeItems, parseZipgradeItems, remedialInstructions, weakestItems } from '../src/shared/item-analysis'

// ข้อมูลสมมุติ 10 คน · 3 ข้อ (เฉลย A, B, C)
const head = 'QuizName,FirstName,LastName,ZipGrade ID,Earned Points,Possible Points,Stu1,PriKey1,Points1,Mark1,Stu2,PriKey2,Points2,Mark2,Stu3,PriKey3,Points3,Mark3'
const row = (id: number, a: string[]) => {
  const keys = ['A', 'B', 'C']
  const cells = a.flatMap((x, i) => [x, keys[i], '1', x === keys[i] ? 'C' : 'X'])
  return ['Q', 'n', 'l', String(id), String(a.filter((x, i) => x === keys[i]).length), '3', ...cells].join(',')
}
// ข้อ 1: เก่งตอบถูก อ่อนตอบผิด (จำแนกดี) · ข้อ 2: เก่งผิด อ่อนถูก (r ติดลบ) · ข้อ 3: ผิดเกือบหมด ส่วนใหญ่เลือก D
const csv = [
  head,
  row(1, ['A', 'C', 'C']),
  row(2, ['A', 'C', 'D']),
  row(3, ['A', 'C', 'D']),
  row(4, ['A', 'B', 'D']),
  row(5, ['A', 'B', 'D']),
  row(6, ['B', 'B', 'D']),
  row(7, ['B', 'B', 'D']),
  row(8, ['C', 'B', 'D']),
  row(9, ['B', 'B', 'A']),
  row(10, ['', 'B', 'D']),
].join('\n')

describe('วิเคราะห์ข้อสอบรายข้อ (ZipGrade)', () => {
  it('อ่านคำตอบรายข้อ · ไฟล์ที่มีแต่คะแนนรวม = null', () => {
    const s = parseZipgradeItems(csv)!
    expect(s.questions).toBe(3)
    expect(s.keys).toEqual(['A', 'B', 'C'])
    expect(s.rows).toHaveLength(10)
    expect(s.rows[0]).toEqual({ zipgradeId: '1', answers: ['A', 'C', 'C'], correct: [true, false, true] })
    expect(parseZipgradeItems('ZipGrade ID,Earned Points\n1,5')).toBeNull()
  })
  it('p, r (27%), ตัวเลือก และข้อที่ควรดู', () => {
    const a = analyzeItems(parseZipgradeItems(csv)!)
    expect(a.n).toBe(10)
    expect(a.groupSize).toBe(3)
    const [q1, q2, q3] = a.items
    expect(q1).toMatchObject({ q: 1, key: 'A', p: 0.5, r: 1 })
    expect(q1.choices).toMatchObject({ A: 5, B: 3, C: 1, '': 1 })
    expect(q1.unused).toEqual(['D'])
    expect(q1.flags).toContain('unused')
    expect(q2.r).toBeLessThan(0)
    expect(q2.flags).toContain('check-key')
    expect(q3).toMatchObject({ p: 0.1, topWrong: 'D' })
    expect(q3.flags).toContain('hard')
    const weak = weakestItems(a)
    expect(weak.map((x) => x.q)).toEqual([3])
    expect(remedialInstructions('สอบย่อย 1', weak)).toContain('ข้อ 3 (ตอบถูก 10% · ส่วนใหญ่เลือก D)')
  })
})
