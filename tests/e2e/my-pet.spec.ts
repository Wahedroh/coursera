import { expect, test } from '@playwright/test'

test('คู่หูและการ์ดแชร์ตัวละครใช้ได้ · ไม่มีบอสประจำห้องแล้วทั้งฝั่งนักเรียนและครู', async ({ page: s, browser }) => {
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()

  const pet = s.getByTestId('pet-card')
  await expect(pet).toBeVisible()
  await expect(pet).toContainText(/คู่หู/)
  await expect(pet.getByRole('img').first().locator('img')).toBeVisible()
  // บอสประจำห้องเลิกใช้แล้ว
  await expect(s.getByText('บอส')).toHaveCount(0)
  // หน้าต่างฉลองวิวัฒนาการ (ถ้ามี) ปิดได้
  const celebrate = s.getByRole('dialog', { name: 'วิวัฒนาการ' })
  if (await celebrate.isVisible()) {
    await celebrate.getByRole('button', { name: 'เย้!' }).click()
    await expect(celebrate).toBeHidden()
  }

  await s.goto('/me/avatar')
  // ตัวละครหมุนดูรอบตัวได้: กดปุ่ม และลากด้วยนิ้ว/เมาส์
  const spin = s.getByTestId('avatar-preview').getByRole('img', { name: 'ตัวละครของฉัน' })
  const shot = () => spin.evaluate((el) => (el as HTMLCanvasElement).toDataURL())
  const start = await shot()
  await s.getByRole('button', { name: 'หมุนตัวละครไปทางขวา' }).click()
  await expect.poll(shot).not.toBe(start)
  await s.waitForTimeout(500)
  const turned = await shot()
  const box = (await spin.boundingBox())!
  await s.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await s.mouse.down()
  await s.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 })
  await s.mouse.up()
  expect(await shot()).not.toBe(turned)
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
  await expect(t.getByRole('link', { name: 'ตารางทวงงาน' })).toBeVisible()
  await expect(t.getByText('บอส')).toHaveCount(0)
})
