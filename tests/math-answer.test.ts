import { describe, expect, it } from 'vitest'
import { answerKeyOf, checkFill, parseAnswer, prettyAnswer, splitAnswerUnit, type FillKey } from '../src/shared/mathAnswer'
import { parseQuestions } from '../src/shared/pasteQuestions'

const val = (s: string) => parseAnswer(s)?.parts.map((p) => Number(p.value.toPrecision(10))) ?? null
const right = (key: FillKey | string, s: string) => {
  const r = checkFill(typeof key === 'string' ? { answer: key } : key, s)
  return r.ok ? r.correct : r.reason
}

describe('อ่านคำตอบแบบเติม', () => {
  it('ตัวเลข เศษส่วน ราก ยกกำลัง พาย ลำดับการคำนวณ', () => {
    for (const [s, v] of [
      ['9', 9], ['-3.5', -3.5], ['−2', -2], ['.5', 0.5], ['๑๒', 12], ['1,200', 1200], ['1/2', 0.5], ['2^5', 32], ['2^3^2', 512], ['-3^2', -9], ['(-3)^2', 9],
      ['2^-1', 0.5], ['√(16)', 4], ['2√9', 6], ['3×10^8', 3e8], ['1.6*10^-19', 1.6e-19], ['2+3*4', 14], ['10-2-3', 5], ['12/2/3', 2], ['3²', 9], ['10⁻²', 0.01],
      ['$\\frac{3}{4}$', 0.75], ['\\dfrac{\\sqrt{9}}{2}', 1.5], ['x = 5', 5], ['2(3)', 6],
    ] as [string, number][]) expect(val(s), s).toEqual([v])
    expect(val('2π')![0]).toBeCloseTo(6.28318, 4)
  })
  it('เวกเตอร์/คู่อันดับ', () => {
    expect(val('(3, 4)')).toEqual([3, 4])
    expect(val('3,4')).toEqual([3, 4])
    expect(val('(1/2, -√4, 0)')).toEqual([0.5, -2, 0])
    expect(val('\\begin{bmatrix} 3 \\\\ 4 \\end{bmatrix}')).toEqual([3, 4])
  })
  it('อ่านไม่ออก = null (ไม่เดา)', () => {
    for (const s of ['', '-', '3 1/2', '1 000', '(3', '3)', 'abc', '1/0', '√(-1)', '2^', '9^9^9^9', '(3,)', 'alert(1)', '1..2', '()']) expect(parseAnswer(s), s).toBeNull()
  })
})

describe('ตรวจคำตอบ', () => {
  it('เขียนต่างกันแต่ค่าเท่ากัน = ถูก', () => {
    for (const [k, s] of [['1/2', '0.5'], ['32', '2^5'], ['(3,4)', '(3.0, 4.0)'], ['$\\sqrt{2}$', '√2'], ['√2', '1.41'], ['1/3', '0.33'], ['1.6×10^-19', '1.6*10^-19'], ['0', '0.0'], ['5', 'x=5']]) expect(right(k, s), `${k} ~ ${s}`).toBe(true)
  })
  it('ค่าต่าง = ผิด · ปัดหยาบเกินไปไม่รับ · ค่าเล็กมากไม่เท่ากับ 0', () => {
    for (const [k, s] of [['9', '18'], ['√2', '1.4'], ['1/3', '0.3'], ['1.6×10^-19', '0'], ['1.6×10^-19', '0.00'], ['0', '0.001'], ['(3,4)', '(4,3)'], ['(3,4)', '5'], ['5', '-5'], ['9', '9.01']]) expect(right(k, s), `${k} ~ ${s}`).toBe(false)
  })
  it('คลาดเคลื่อนที่ครูตั้ง · หน่วย · ต้องคิดเป็นตัวเลข', () => {
    expect(right({ answer: '9.8', tol: 0.1 }, '9.9')).toBe(true)
    expect(right({ answer: '9.8', tol: 0.1 }, '9.95')).toBe(false)
    expect(right({ answer: '√2', tol: 0 }, '1.41')).toBe(false)
    expect(right({ answer: '9', unit: 'J' }, '9 J')).toBe(true)
    expect(right({ answer: '32', plain: true }, '2^5')).toBe('not_plain')
    expect(right({ answer: '32', plain: true }, '32')).toBe(true)
    expect(right({ answer: '1/2', plain: true }, '-1/2')).toBe(false)
    expect(right('9', '9 kg')).toBe('unreadable')
  })
  it('แสดงผลเป็นสูตร และรวมคำตอบผิดที่ค่าเท่ากัน', () => {
    expect(prettyAnswer('√(3)/2')).toBe('$\\frac{\\sqrt{3}}{2}$')
    expect(prettyAnswer('3×10^8')).toBe('$3\\times 10^{8}$')
    expect(prettyAnswer('(1/2,3)')).toBe('$\\left(\\frac{1}{2},\\,3\\right)$')
    expect(prettyAnswer('(1+2)*3')).toBe('$\\left(1+2\\right)\\times 3$')
    expect(prettyAnswer('-3.50')).toBe('−3.50')
    expect(prettyAnswer('อะไร')).toBe('อะไร')
    expect(answerKeyOf('36/2')).toBe(answerKeyOf('18.0 J', 'J'))
  })
})

describe('วางข้อสอบแบบเติมคำตอบ', () => {
  it('แยกคำตอบกับหน่วย', () => {
    expect(splitAnswerUnit('9 J')).toEqual({ answer: '9', unit: 'J' })
    expect(splitAnswerUnit('4.9 m/s^2')).toEqual({ answer: '4.9', unit: 'm/s^2' })
    expect(splitAnswerUnit('2π')).toEqual({ answer: '2π' })
    expect(splitAnswerUnit('5 เมตร')).toEqual({ answer: '5', unit: 'เมตร' })
    expect(splitAnswerUnit('$\\frac{1}{2}$')).toEqual({ answer: '$\\frac{1}{2}$' })
    expect(splitAnswerUnit('แรงโน้มถ่วง')).toBeNull()
  })
  it('ข้อไม่มีตัวเลือก + บรรทัดตอบ → ข้อเติมคำตอบ · ปนกับปรนัยได้', () => {
    const text = '1. พลังงานจลน์เท่าใด\nตอบ 9 J\n2. ข้อใดถูก\nก. หนึ่ง\nข. สอง\nเฉลย ข\n3. หา u+v\nเฉลย (3, 4)\n4. ประจุเท่าใด\nเฉลย: 5 C'
    const ps = parseQuestions(text, true)
    expect(ps.map((p) => p.fill)).toEqual([{ answer: '9', unit: 'J' }, undefined, { answer: '(3, 4)' }, { answer: '5', unit: 'C' }])
    expect(ps.map((p) => p.problems)).toEqual([[], [], [], []])
    expect(ps[1].answer).toBe(1)
    // ชุดที่ไม่รองรับเติมคำตอบ (คลิป/สอบย้อนหลัง) ทำงานเหมือนเดิม
    expect(parseQuestions(text)[0].problems).toContain('ตัวเลือกไม่ถึง 2 ข้อ')
    expect(parseQuestions('1. ก\nตอบ อธิบาย', true)[0].problems[0]).toContain('ข้อเติมคำตอบ')
    expect(parseQuestions('1. x\nก. a\nข. b\n2. y\nเฉลย 1 ข 2 ค', true).map((p) => [p.answer, p.fill])).toEqual([[1, undefined], [null, undefined]])
  })
})
