import { expect, test } from '@playwright/test'

test('ตัวละครลึกลับที่ได้จากไข่ เลือกเป็นสัตว์คู่ใจ แล้วยืนข้างตัวละครที่หน้าแรก', async ({ browser }) => {
  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  // นักเรียนทดสอบ (99999) มีของแถมจากไข่ครบทุกอย่าง รวมตัวละครลึกลับ
  const made = await t.request.post(`/api/teacher/classes/${cls.id}/students`, { data: { zipgradeId: '99999', title: null, firstName: 'ทดสอบ', lastName: 'ลึกลับ' } })
  expect(made.ok(), await made.text()).toBe(true)

  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('99999')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  await s.getByRole('button', { name: 'ใช่ ตั้ง PIN' }).click()
  for (let i = 0; i < 2; i++) for (const d of '2468') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()

  await s.goto('/me/avatar')
  const cat = s.getByRole('button', { name: 'แมวเทวดา' })
  await cat.click()
  await expect(cat).toHaveAttribute('aria-pressed', 'true')
  await s.getByRole('button', { name: 'บันทึกตัวละคร' }).click()
  await expect(s.getByRole('button', { name: '✓ บันทึกแล้ว' })).toBeVisible()
  if (process.env.SHOTS) {
    await cat.scrollIntoViewIfNeeded()
    await s.screenshot({ path: `${process.env.SHOTS}/pick.png` })
  }

  await s.goto('/me')
  await expect(s.getByTestId('home-pet').locator('[aria-label="แมวเทวดา"]')).toBeAttached()
  await expect(s.getByTestId('pet-card')).toContainText('แมวเทวดา')
  if (process.env.SHOTS) await s.screenshot({ path: `${process.env.SHOTS}/home.png` })
  await s.goto('/me/progress')
  await expect(s.getByTestId('item-collection')).toContainText('เลือกเป็นสัตว์คู่ใจได้')
  expect((await t.request.delete(`/api/teacher/students/${(await made.json()).id}`)).ok()).toBe(true)
})
