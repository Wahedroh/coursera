import { expect, test } from '@playwright/test'

test('นักเรียนเห็นบอสประจำสัปดาห์ + คู่หู และสร้างการ์ดแชร์ได้ · ครูเห็นบอสในหน้าห้อง', async ({ page: s, browser }) => {
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()

  const boss = s.getByTestId('boss-card')
  await expect(boss).toBeVisible()
  await expect(boss.getByRole('progressbar', { name: 'เลือดบอส' })).toBeVisible()
  await expect(boss).toContainText(/บอสประจำสัปดาห์ของห้อง/)
  const pet = s.getByTestId('pet-card')
  await expect(pet).toBeVisible()
  await expect(pet).toContainText(/คู่หู/)
  // หน้าต่างฉลองวิวัฒนาการ (ถ้ามี) ปิดได้
  const celebrate = s.getByRole('dialog', { name: 'วิวัฒนาการ' })
  if (await celebrate.isVisible()) {
    await celebrate.getByRole('button', { name: 'เย้!' }).click()
    await expect(celebrate).toBeHidden()
  }

  await s.goto('/me/avatar')
  await s.getByRole('button', { name: /แชร์การ์ดตัวละคร/ }).click()
  const card = s.getByRole('dialog', { name: 'การ์ดโชว์ตัวละคร' })
  await expect(card.getByRole('img', { name: 'การ์ดโชว์ตัวละคร' })).toBeVisible()
  await expect(card).toContainText('ไม่มีชื่อจริง')
  await card.getByRole('button', { name: 'ปิด' }).click()
  await expect(card).toBeHidden()

  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  const tb = t.getByTestId('boss-card')
  await expect(tb).toBeVisible()
  await expect(tb).toContainText(/ยังไม่ได้ช่วย \d+ คน/)
})
