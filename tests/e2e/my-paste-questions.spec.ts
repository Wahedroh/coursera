import { expect, test } from '@playwright/test'

const TEXT = `นี่คือข้อสอบใหม่ 3 ข้อครับ

\`\`\`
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

3. ค่า g ที่นิยมใช้ในการคำนวณมีค่าประมาณเท่าใด
A. 1 m/s^2
B. 5 m/s^2
C. 10 m/s^2
D. 100 m/s^2
\`\`\`

เฉลย 1.B 2.C`

test('ชุดข้อสอบ: วางข้อความทั้งชุด → ตัวอย่าง → แตะเฉลยข้อที่ขาด → เพิ่ม → บันทึก', async ({ page: t }) => {
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  await t.goto('/teacher/exam-sets')
  await t.getByRole('button', { name: '+ พิมพ์ข้อสอบในระบบ' }).click()
  await t.getByLabel('✅ ระบบตรวจให้ — ใส่เฉลยในระบบ').check()
  await t.getByLabel('ชื่อชุดข้อสอบ').fill('ชุดวางข้อความ')

  // ชุดใหม่: กล่องวางข้อความเปิดรอไว้เลย
  await t.getByLabel('ข้อความข้อสอบ').fill(TEXT)
  const box = t.getByTestId('paste-questions')
  await expect(box.getByRole('status')).toHaveText('พบ 3 ข้อ · ต้องแก้ 1 ข้อ')
  await expect(box.getByLabel('ตัวอย่างข้อ 1 เฉลย B')).toHaveAttribute('aria-pressed', 'true')
  await expect(box.getByText('ยังไม่มีเฉลย — แตะตัวเลือกที่ถูก')).toBeVisible()
  const add = box.getByRole('button', { name: 'เพิ่ม 3 ข้อ' })
  await expect(add).toBeDisabled()
  await box.getByLabel('ตัวอย่างข้อ 3 เฉลย C').click()
  await expect(box.getByRole('status')).toHaveText('พบ 3 ข้อ · พร้อมเพิ่ม')
  await add.click()

  // ข้อว่างเริ่มต้นถูกแทนที่ · แก้รายข้อในตัวแก้เดิมได้
  await expect(t.getByLabel('คำถามข้อ 1', { exact: true })).toHaveValue('ในสูตร Ek = 1/2mv^2 ตัว m หมายถึงข้อใด')
  await expect(t.getByLabel('ข้อ 3 ตัวเลือก D')).toHaveValue('100 m/s^2')
  await expect(t.getByLabel('คำถามข้อ 4', { exact: true })).toHaveCount(0)
  await expect(t.getByLabel('ข้อ 2 คำตอบที่ถูกคือ C')).toBeChecked()
  await t.getByRole('button', { name: 'บันทึกชุดข้อสอบ' }).click()
  await expect(t.getByText('ชุดวางข้อความ')).toBeVisible()

  const list = await (await t.request.get('/api/teacher/exam-sets')).json()
  const id = list.find((s: { title: string }) => s.title === 'ชุดวางข้อความ').id
  const set = await (await t.request.get(`/api/teacher/exam-sets/${id}`)).json()
  expect(set.questions.map((q: { answer: number }) => q.answer)).toEqual([1, 2, 2])
  expect(set.questions[1].choices).toEqual(['กรัม (g)', 'นิวตัน (N)', 'กิโลกรัม (kg)', 'จูล (J)'])
})

test('เกมการ์ด QR: สร้างชุดคำถาม → กล่องวางข้อความเปิดรอ → วางแล้วได้ทุกข้อ', async ({ page: t }) => {
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  await t.goto('/teacher/card-game')
  await t.getByRole('button', { name: '+ สร้างชุดคำถาม' }).click()
  await t.getByLabel('ข้อความข้อสอบ').fill('1. 2+2\nA. 3\nB. 4 *\n\n2. 3+3\nA. 6 *\nB. 7')
  await t.getByTestId('paste-questions').getByRole('button', { name: 'เพิ่ม 2 ข้อ' }).click()
  await expect(t.getByLabel('คำถามข้อ 2', { exact: true })).toHaveValue('3+3')
  await expect(t.getByLabel('ข้อ 1 คำตอบที่ถูกคือ B')).toBeChecked()
  // เพิ่มแล้วกล่องปิด เหลือปุ่มไว้วางเพิ่ม
  await expect(t.getByRole('button', { name: /วางข้อความ/ })).toBeVisible()
})

test('เกมการ์ด: สูตร LaTeX → ตัวอย่างตอนวาง · ตัวอย่างในตัวแก้ · จอหน้าห้องแสดงเป็นสูตร', async ({ page: t }) => {
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  await t.goto('/teacher/card-game')
  await t.getByRole('button', { name: '+ สร้างชุดคำถาม' }).click()
  await t.getByLabel('ชื่อชุด').fill('สูตรพลังงาน')
  await t.getByLabel('ข้อความข้อสอบ').fill('1. พลังงานจลน์ $E_k$ เท่ากับข้อใด\nA. $mv$\nB. $\\frac{1}{2}mv^2$ *\nC. $mgh$\nD. ราคา $5')
  const box = t.getByTestId('paste-questions')
  await expect(box.locator('.katex').first()).toBeVisible()
  // ราคาเงินไม่ถูกตีเป็นสูตร
  await expect(box.getByLabel('ตัวอย่างข้อ 1 เฉลย D')).toHaveText('D. ราคา $5')
  await box.getByRole('button', { name: 'เพิ่ม 1 ข้อ' }).click()

  await expect(t.getByLabel('ข้อ 1 ตัวเลือก B')).toHaveValue('$\\frac{1}{2}mv^2$')
  const preview = t.getByTestId('math-preview')
  await expect(preview.locator('.katex .mfrac')).toBeVisible()
  await t.getByLabel('ข้อ 1 ตัวเลือก C').fill('$mg h$')
  await expect(preview).toContainText('mgh')
  await t.getByRole('button', { name: 'บันทึกชุดคำถาม' }).click()

  await t.getByLabel('ชุดคำถาม').selectOption({ label: 'สูตรพลังงาน (1 ข้อ)' })
  await t.getByLabel('ห้องที่เล่น').selectOption({ label: 'โรงเรียนทดสอบ ชั้น 1' })
  await t.getByRole('button', { name: 'เริ่มเกม', exact: true }).click()
  await t.getByRole('button', { name: 'เริ่มเกม ▶' }).click()
  await t.getByRole('button', { name: 'เริ่มเลย ▶' }).click()
  await expect(t.getByTestId('game-question').locator('.katex')).toBeVisible()
  await expect(t.getByTestId('game-question')).not.toContainText('$')
  await expect(t.locator('.katex .mfrac')).toBeVisible()
  await t.getByRole('button', { name: 'จบเกม' }).click()
  await t.getByRole('dialog', { name: 'จบเกม' }).getByRole('button', { name: 'จบเกม' }).click()
})
