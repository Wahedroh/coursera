import { expect, test } from '@playwright/test'

const SHOT = process.env.FILL_SHOT

test('ข้อเติมคำตอบ: ครูวาง/แก้ข้ออัตนัย → นักเรียนตอบด้วยแป้นคณิต → สอบจริงบันทึกเอง → ครูเห็นคำตอบผิดที่พบบ่อย', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  t.on('dialog', (d) => void d.accept())
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()

  // วางข้อสอบปนกัน 2 แบบ
  await t.goto('/teacher/card-game')
  await t.getByRole('button', { name: '+ สร้างชุดคำถาม' }).click()
  await t.getByLabel('ชื่อชุด').fill('อัตนัย: งานและพลังงาน')
  await t.getByLabel('ข้อความข้อสอบ').fill('1. วัตถุมวล 2 kg เคลื่อนที่ด้วยอัตราเร็ว 3 m/s มีพลังงานจลน์เท่าใด\nตอบ 9 J\n2. ข้อใดเป็นหน่วยของงาน\nก. จูล\nข. วัตต์\nเฉลย ก')
  await expect(t.getByTestId('paste-questions')).toContainText('พบ 2 ข้อ · พร้อมเพิ่ม')
  await expect(t.getByTestId('paste-questions')).toContainText('เติมคำตอบ: 9 J')
  await t.getByRole('button', { name: 'เพิ่ม 2 ข้อ' }).click()
  await expect(t.getByLabel('คำตอบข้อ 1')).toHaveValue('9')
  await expect(t.getByLabel('หน่วยข้อ 1')).toHaveValue('J')
  // เพิ่มเองในตัวแก้
  await t.getByRole('button', { name: '+ เพิ่มคำถาม' }).click()
  await t.getByLabel('คำถามข้อ 3', { exact: true }).fill('ด้านตรงข้ามมุมฉากของสามเหลี่ยมที่มีด้านประกอบ 1 และ 1 ยาวเท่าใด')
  await t.getByRole('radiogroup', { name: 'แบบของข้อ 3' }).getByRole('radio', { name: 'เติมคำตอบ' }).click()
  await t.getByLabel('คำตอบข้อ 3').fill('แรง')
  await expect(t.getByTestId('fill-editor').nth(1)).toContainText('อ่านคำตอบนี้ไม่ออก')
  await t.getByRole('button', { name: 'บันทึกชุดคำถาม' }).click()
  await expect(t.getByLabel('คำตอบข้อ 3')).toBeVisible() // ยังบันทึกไม่ได้
  await t.getByLabel('คำตอบข้อ 3').fill('√2')
  await expect(t.getByTestId('fill-read').nth(1)).toContainText('≈ 1.41421')
  if (SHOT) await t.getByTestId('fill-editor').first().scrollIntoViewIfNeeded()
  if (SHOT) await t.screenshot({ path: `${SHOT}-1edit.png` })
  await t.getByRole('button', { name: 'บันทึกชุดคำถาม' }).click()
  await expect(t.getByText('3 ข้อ · เติมคำตอบ 2')).toBeVisible()
  await expect(t.getByTestId('fill-skip')).toContainText('เกมจะข้ามให้ เล่น 1 ข้อ')
  const quizzes = (await (await t.request.get('/api/teacher/card-quizzes')).json()) as { id: string; title: string }[]
  const quizId = quizzes.find((q) => q.title === 'อัตนัย: งานและพลังงาน')!.id
  await t.goto(`/teacher/practice?quiz=${quizId}`)
  const sw = t.getByRole('switch', { name: 'เปิดให้ โรงเรียนทดสอบ ชั้น 1' })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'true')

  const s = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(SHOT ? { deviceScaleFactor: 2 } : {}) })).newPage()
  s.on('dialog', (d) => void d.accept())
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /^สวัสดี/ })).toBeVisible()
  await s.goto('/me/practice')
  await s.getByTestId('practice-set').filter({ hasText: 'อัตนัย' }).getByRole('button', { name: 'เริ่มทำ' }).click()

  // ฝึกทีละข้อ: แป้นคณิต
  const pad = s.getByRole('group', { name: 'แป้นคณิต' })
  const press = async (...names: string[]) => {
    for (const n of names) await pad.getByRole('button', { name: n, exact: true }).click()
  }
  const box = s.getByLabel('คำตอบข้อ 1')
  await expect(s.getByTestId('fill-unit')).toHaveText('J')
  await expect(s.getByRole('button', { name: 'ส่งคำตอบ' })).toBeDisabled()
  await press('3', '6', 'เศษส่วน')
  await expect(s.getByTestId('fill-preview')).toContainText('อ่านคำตอบไม่ออก')
  await s.getByRole('button', { name: 'ส่งคำตอบ' }).click()
  await expect(s.getByRole('alert')).toContainText('อ่านคำตอบไม่ออก')
  await press('2', 'เลื่อนไปซ้าย', 'ลบทีละตัว', 'เศษส่วน') // แก้ตรงกลาง
  await expect(box).toHaveValue('36/2')
  if (SHOT) await s.screenshot({ path: `${SHOT}-2pad.png` })
  await s.getByRole('button', { name: 'ส่งคำตอบ' }).click()
  await expect(s.getByRole('status')).toContainText('ยังไม่ถูก')
  await expect(pad).toHaveCount(0)
  await s.getByRole('button', { name: 'ข้อถัดไป' }).click()
  await s.getByRole('button', { name: 'ตอบ ก' }).click()
  await s.getByRole('button', { name: 'ข้อถัดไป' }).click()
  await press('ราก', '2') // ลืมปิดวงเล็บก็ได้
  await expect(s.getByTestId('fill-preview').getByTestId('math')).toBeVisible()
  if (SHOT) await s.screenshot({ path: `${SHOT}-3root.png` })
  await s.getByRole('button', { name: 'ส่งคำตอบ' }).click()
  await expect(s.getByRole('status')).toContainText('ถูกต้อง')
  await s.getByRole('button', { name: 'ดูผล' }).click()
  await expect(s.getByTestId('practice-result')).toContainText('2/3')
  await s.getByRole('button', { name: 'ดูเฉลย' }).click()
  await expect(s.getByTestId('practice-solution').first()).toContainText('เฉลย 9 J')
  if (SHOT) await s.screenshot({ path: `${SHOT}-4key.png`, fullPage: true })

  // เหมือนสอบจริง: พิมพ์แล้วส่งทันที คำตอบสุดท้ายต้องไม่หาย · กลับมาแก้ได้
  await s.getByRole('link', { name: 'กลับไปเลือกชุด' }).click()
  await s.getByRole('radio', { name: /เหมือนสอบจริง/ }).click()
  await s.getByRole('button', { name: 'ทำอีกครั้ง' }).click()
  await expect(s.getByText('ข้อ 1 จาก 3')).toBeVisible()
  for (let i = 1; i <= 3; i++) {
    await s.getByRole('button', { name: new RegExp(`^ไปข้อ ${i} `) }).click()
    await expect(s.getByText(`ข้อ ${i} จาก 3`)).toBeVisible()
    if (await s.getByText('พลังงานจลน์').count()) await s.getByLabel(`คำตอบข้อ ${i}`).pressSequentially('9')
    else if (await s.getByText('ด้านตรงข้าม').count()) await s.getByLabel(`คำตอบข้อ ${i}`).pressSequentially('1.41')
    else await s.getByRole('button', { name: /^ตอบ/ }).filter({ hasText: 'จูล' }).click()
  }
  if (SHOT) await s.screenshot({ path: `${SHOT}-5exam.png` })
  await s.getByRole('button', { name: 'ส่งคำตอบ (3/3)' }).click()
  await expect(s.getByTestId('practice-result')).toContainText('3/3')

  await t.reload()
  await expect(t.getByTestId('practice-common')).toContainText('เฉลย 9 J')
  await expect(t.getByTestId('practice-common')).toContainText('1 คน')
  if (SHOT) await t.screenshot({ path: `${SHOT}-6teacher.png` })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
})
