import { expect, test } from '@playwright/test'
import { classMenu } from './nav'

// ห้อง "โรงเรียนทดสอบ ชั้น 1" (จาก m0)
test.setTimeout(120_000)
test('สุ่มชื่อไม่ซ้ำจนครบทุกคน แล้วเริ่มรอบใหม่', async ({ page }) => {
  await page.goto('/teacher/login')
  await page.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await page.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await classMenu(page, 'ผังห้อง & แต้ม')
  const counter = page.getByText(/สุ่มชื่อ \(เหลือ \d+ คน/)
  await expect(counter).not.toContainText('เหลือ 0 คน')
  const total = Number((await counter.textContent())!.match(/เหลือ (\d+)/)![1])
  expect(total).toBeGreaterThan(1)
  const seen = new Set<string>()
  for (let i = 1; i <= total; i++) {
    await page.getByRole('button', { name: 'สุ่มชื่อ', exact: true }).click()
    await expect(counter).toContainText(`เหลือ ${total - i} คน`)
    if (i === 1) {
      // ขึ้นตัวละครก่อน ยังไม่บอกชื่อ แล้วเฉลยหลัง 3 วินาที
      await expect(page.getByRole('img', { name: 'ตัวละครของคนที่ถูกสุ่ม' })).toBeVisible()
      await expect(page.getByTestId('picked-name')).toHaveCount(0)
    }
    await expect(page.getByTestId('picked-name')).toBeVisible({ timeout: 5000 })
    seen.add((await page.getByTestId('pick-result').getAttribute('data-student-id'))!)
  }
  expect(seen.size).toBe(total)
  await page.getByRole('button', { name: 'สุ่มชื่อ', exact: true }).click()
  await expect(counter).toContainText(`เหลือ ${total - 1} คน`)
  // ให้แต้มคนที่ถูกสุ่มได้ทันที
  await expect(page.getByTestId('pick-points')).toBeVisible({ timeout: 5000 })
  const who = (await page.getByTestId('pick-result').getAttribute('data-first-name'))!
  await page.getByTestId('pick-points').getByRole('button', { name: '+2 แต้ม' }).click()
  await expect(page.getByText(`ให้ +2 แต้ม: ${who} (ตอบคำถาม (สุ่มชื่อ))`)).toBeVisible()
  // หน้ารายชื่อแสดง EXP รายคน
  await page.getByRole('link', { name: /← / }).first().click()
  await expect(page.getByRole('columnheader', { name: 'EXP (เทอมนี้)' })).toBeVisible()
  await expect(page.getByTestId('student-exp').first()).toContainText(/\d+ LV \d+/)
})
