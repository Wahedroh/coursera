import { expect, test } from '@playwright/test'
import { teacherNav } from './nav'

const SHOT = process.env.SIDEBAR_SHOT

test('ซ่อนแถบด้านข้าง: เหลือแต่ไอคอน · ยังกดเมนูได้ · จำค่าไว้หลังรีเฟรช · Ctrl+\\ สลับ', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  const aside = t.locator('aside')
  const wide = (await aside.boundingBox())!.width

  await t.getByRole('button', { name: 'ซ่อนแถบด้านข้าง' }).click()
  await expect(aside).toHaveAttribute('data-collapsed', 'true')
  await expect.poll(async () => (await aside.boundingBox())!.width).toBeLessThan(80)
  const nav = t.getByRole('navigation', { name: 'เมนูหลัก' })
  await expect(nav.getByText('ปฏิทินใหญ่ทั้งเดือน')).toHaveCount(0)
  if (SHOT) await t.screenshot({ path: `${SHOT}-collapsed.png` })

  // ไอคอนยังเป็นลิงก์ที่มีชื่อ (tooltip) → กดไปได้
  await teacherNav(t, 'ปฏิทินใหญ่ทั้งเดือน')
  await expect(t.getByTestId('calendar-board')).toBeVisible()
  await t.reload()
  await expect(t.locator('aside')).toHaveAttribute('data-collapsed', 'true')

  await t.keyboard.press('Control+\\')
  await expect(t.locator('aside')).toHaveAttribute('data-collapsed', 'false')
  await expect.poll(async () => (await t.locator('aside').boundingBox())!.width).toBeGreaterThan(wide - 2)
  await expect(t.getByRole('navigation', { name: 'เมนูหลัก' }).getByText('ปฏิทินใหญ่ทั้งเดือน')).toBeVisible()
  await expect(t.getByRole('button', { name: 'ซ่อนแถบด้านข้าง' })).toBeVisible()
})
