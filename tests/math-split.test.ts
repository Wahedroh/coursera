import { describe, expect, it } from 'vitest'
import { hasMath, splitMath } from '../src/shared/math'
import { cardQuestionSchema } from '../src/shared/cardgame'
import { CHOICE_TEXT_MAX, Q_TEXT_MAX, videoQuestionSchema } from '../src/shared/videos'

describe('splitMath: แยกสูตร LaTeX ออกจากข้อความ', () => {
  it('ข้อความธรรมดา → ชิ้นเดียว ไม่มีสูตร', () => {
    expect(splitMath('ข้อใดถูกต้อง')).toEqual([{ type: 'text', value: 'ข้อใดถูกต้อง' }])
    expect(hasMath('ข้อใดถูกต้อง')).toBe(false)
  })

  it('$...$ กลางประโยค = สูตรในบรรทัด', () => {
    expect(splitMath('พลังงานจลน์ $\\frac{1}{2}mv^2$ มีหน่วยเป็น')).toEqual([
      { type: 'text', value: 'พลังงานจลน์ ' },
      { type: 'math', value: '\\frac{1}{2}mv^2', display: false },
      { type: 'text', value: ' มีหน่วยเป็น' },
    ])
    expect(hasMath('$x$')).toBe(true)
  })

  it('$$...$$ และ \\[...\\] = สูตรแยกบรรทัด · \\(...\\) = ในบรรทัด', () => {
    expect(splitMath('$$E=mc^2$$')).toEqual([{ type: 'math', value: 'E=mc^2', display: true }])
    expect(splitMath('\\[a+b\\]')).toEqual([{ type: 'math', value: 'a+b', display: true }])
    expect(splitMath('ก \\(x_1\\) ข')).toEqual([
      { type: 'text', value: 'ก ' },
      { type: 'math', value: 'x_1', display: false },
      { type: 'text', value: ' ข' },
    ])
  })

  it('ราคาเงินดอลลาร์ไม่ถูกตีเป็นสูตร', () => {
    expect(hasMath('ราคา $5 และ $10')).toBe(false)
    expect(hasMath('มี $ 3 ตัว $ ')).toBe(false)
    expect(splitMath('ราคา $5 และ $10')).toEqual([{ type: 'text', value: 'ราคา $5 และ $10' }])
  })

  it('\\$ = เครื่องหมาย $ ธรรมดา · $ ไม่มีคู่ = ข้อความ', () => {
    expect(splitMath('จ่าย \\$3')).toEqual([{ type: 'text', value: 'จ่าย $3' }])
    expect(splitMath('เปิด $x ไม่ปิด')).toEqual([{ type: 'text', value: 'เปิด $x ไม่ปิด' }])
  })

  it('หลายสูตรในข้อเดียว', () => {
    const parts = splitMath('$a$ กับ $b^2$')
    expect(parts.filter((p) => p.type === 'math').map((p) => p.value)).toEqual(['a', 'b^2'])
  })
})

describe('ความยาวโจทย์/ตัวเลือก เผื่อสูตร LaTeX', () => {
  const long = (n: number) => `$${'x'.repeat(n - 2)}$`
  for (const [name, schema] of [['การ์ดเกม', cardQuestionSchema], ['คำถามท้ายคลิป', videoQuestionSchema]] as const) {
    it(`${name}: โจทย์ ${Q_TEXT_MAX} / ตัวเลือก ${CHOICE_TEXT_MAX} ตัวอักษรได้ · เกินไม่ได้`, () => {
      const ok = { q: long(Q_TEXT_MAX), choices: [long(CHOICE_TEXT_MAX), '$b$'], answer: 0 }
      expect(schema.safeParse(ok).success).toBe(true)
      expect(schema.safeParse({ ...ok, q: long(Q_TEXT_MAX + 1) }).success).toBe(false)
      expect(schema.safeParse({ ...ok, choices: [long(CHOICE_TEXT_MAX + 1), 'b'] }).success).toBe(false)
    })
  }
})
