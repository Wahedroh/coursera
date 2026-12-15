import { describe, expect, it } from 'vitest'
import { parseQuestions } from '../src/shared/pasteQuestions'

const strip = (r: ReturnType<typeof parseQuestions>) => r.map(({ q, choices, answer }) => ({ q, choices, answer }))

describe('parseQuestions', () => {
  it('แบบที่ Claude ให้มา: เลขข้อ + A–D ทีละบรรทัด ในกล่องโค้ด · ไม่มีเฉลย', () => {
    const text = `\`\`\`
1. ในสูตร Ek = 1/2mv^2 ตัว m หมายถึงข้อใด
A. ความสูงของวัตถุ
B. มวลของวัตถุ
C. ค่าคงตัวสปริง
D. ความเร่งของวัตถุ

2. มวล m ในสูตรพลังงานต้องใช้หน่วยใด
A. กรัม (g)
B. นิวตัน (N)
C. กิโลกรัม (kg)
D. จูล (J)

5. ค่า g ที่นิยมใช้ในการคำนวณมีค่าประมาณเท่าใด
A. 1 m/s^2
B. 5 m/s^2
C. 10 m/s^2
D. 100 m/s^2
\`\`\``
    const r = parseQuestions(text)
    expect(strip(r)).toEqual([
      { q: 'ในสูตร Ek = 1/2mv^2 ตัว m หมายถึงข้อใด', choices: ['ความสูงของวัตถุ', 'มวลของวัตถุ', 'ค่าคงตัวสปริง', 'ความเร่งของวัตถุ'], answer: null },
      { q: 'มวล m ในสูตรพลังงานต้องใช้หน่วยใด', choices: ['กรัม (g)', 'นิวตัน (N)', 'กิโลกรัม (kg)', 'จูล (J)'], answer: null },
      { q: 'ค่า g ที่นิยมใช้ในการคำนวณมีค่าประมาณเท่าใด', choices: ['1 m/s^2', '5 m/s^2', '10 m/s^2', '100 m/s^2'], answer: null },
    ])
    expect(r[2].no).toBe(5)
    expect(r.every((x) => x.problems.length === 0)).toBe(true)
  })

  it('ข้อความนำหน้า/ท้ายจาก Claude ไม่กลายเป็นข้อ · ตัวหนา ** หายไป', () => {
    const r = parseQuestions('นี่คือข้อสอบ 2 ข้อครับ\n\n**1. ข้อแรก**\nA. หนึ่ง\nB. สอง\n\n2) ข้อสอง\na) x\nb) y\n')
    expect(strip(r)).toEqual([
      { q: 'ข้อแรก', choices: ['หนึ่ง', 'สอง'], answer: null },
      { q: 'ข้อสอง', choices: ['x', 'y'], answer: null },
    ])
  })

  it('ตัวเลือกไทย ก. ข) (ค) · หลายตัวเลือกในบรรทัดเดียว · โจทย์หลายบรรทัด', () => {
    const r = parseQuestions('ข้อ 1 รถวิ่งด้วยความเร็ว 20 m/s\nเป็นเวลา 5 s ได้ระยะทางเท่าใด\nก. 4 m    ข. 25 m   (ค) 100 m   ง) 15 m')
    expect(strip(r)).toEqual([{ q: 'รถวิ่งด้วยความเร็ว 20 m/s เป็นเวลา 5 s ได้ระยะทางเท่าใด', choices: ['4 m', '25 m', '100 m', '15 m'], answer: null }])
  })

  it('เฉลย: * ท้ายตัวเลือก · บรรทัด "เฉลย ข" / "Answer: C" ใต้ข้อ', () => {
    const r = parseQuestions('1. a\nA. x\nB. y *\n\n2. b\nก. x\nข. y\nค. z\nเฉลย ข\n\n3. c\nA. p\nB. q\nC. r\nAnswer: C')
    expect(r.map((x) => x.answer)).toEqual([1, 1, 2])
    expect(r[0].choices[1]).toBe('y')
  })

  it('ตารางเฉลยท้ายชุด: "เฉลย 1.ข 2.ค" และแบบหัวข้อ "เฉลย" ตามด้วยบรรทัดละข้อ', () => {
    const inline = parseQuestions('1. a\nก. x\nข. y\nค. z\n2. b\nก. x\nข. y\nค. z\n\nเฉลย 1.ข 2.ค')
    expect(inline.map((x) => x.answer)).toEqual([1, 2])
    const table = parseQuestions('1. a\nA. x\nB. y\n2. b\nA. x\nB. y\n\nเฉลย\n1. B\n2. A')
    expect(table).toHaveLength(2)
    expect(table.map((x) => x.answer)).toEqual([1, 0])
  })

  it('ไม่มีเลขข้อ (เลขอัตโนมัติของ Word หายตอนคัดลอก) → ใช้บรรทัดว่างคั่นข้อ', () => {
    const r = parseQuestions('ข้อแรกคืออะไร\nA. x\nB. y\n\nข้อสองคืออะไร\nA. p\nB. q')
    expect(r.map((x) => x.q)).toEqual(['ข้อแรกคืออะไร', 'ข้อสองคืออะไร'])
  })

  it('เลขทศนิยมในโจทย์ไม่ถูกมองเป็นข้อใหม่ · วงเล็บในตัวเลือกไม่ถูกแยก', () => {
    const r = parseQuestions('1. วัตถุมวล\n2.5 kg ตกจากที่สูง\nA. มวล (m) B. ความสูง (h)')
    expect(strip(r)).toEqual([{ q: 'วัตถุมวล 2.5 kg ตกจากที่สูง', choices: ['มวล (m)', 'ความสูง (h)'], answer: null }])
  })

  it('ปัญหาถูกบอกรายข้อ: ตัวเลือกไม่ครบ / เกิน 4 / ไม่มีโจทย์', () => {
    const r = parseQuestions('1. ไม่มีตัวเลือก\n\n2. ห้าตัว\nA. 1\nB. 2\nC. 3\nD. 4\nE. 5\n\n3.\nA. x\nB. y')
    expect(r.map((x) => x.problems.length > 0)).toEqual([true, true, true])
    expect(r[1].problems.join()).toMatch(/เกิน 4/)
  })

  it('ข้อความว่าง → ไม่มีข้อ', () => {
    expect(parseQuestions('   \n\n')).toEqual([])
  })

  it('โจทย์/ตัวเลือกที่มีสูตร LaTeX: เก็บสูตรไว้ครบ ไม่ตัดเป็นตัวเลือก', () => {
    const text = `1. วัตถุมวล $m$ เคลื่อนที่ด้วยความเร็ว $v$ พลังงานจลน์เท่ากับข้อใด
A. $mv$
B. $\\frac{1}{2}mv^2$ *
C. $mv^2$
D. $2mv$

2. ถ้า $f(x)=x^2+2x$ แล้ว $f(a)-f(b)$ เท่ากับข้อใด
A) $(a-b)(a+b+2)$  B) $a^2-b^2$  C) $(a)(b)$  D) $2(a-b)$
เฉลย A`
    expect(strip(parseQuestions(text))).toEqual([
      { q: 'วัตถุมวล $m$ เคลื่อนที่ด้วยความเร็ว $v$ พลังงานจลน์เท่ากับข้อใด', choices: ['$mv$', '$\\frac{1}{2}mv^2$', '$mv^2$', '$2mv$'], answer: 1 },
      { q: 'ถ้า $f(x)=x^2+2x$ แล้ว $f(a)-f(b)$ เท่ากับข้อใด', choices: ['$(a-b)(a+b+2)$', '$a^2-b^2$', '$(a)(b)$', '$2(a-b)$'], answer: 0 },
    ])
  })
})
