import { expect, test } from '@playwright/test'

const SHOT = process.env.GLASS_SHOT

test('ธีม Liquid Glass: ครูเลือก เดิม/กระจก/กระจกมืด จำในเครื่อง · นักเรียนเลือกได้ที่หน้าแรก', async ({ browser }) => {
  // ครู (จอใหญ่: ตัวเลือกอยู่ในเมนูข้าง)
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const pick = (name: string) => t.getByRole('radiogroup', { name: 'ธีม' }).getByRole('radio', { name, exact: true })
  await expect(pick('เดิม')).toHaveAttribute('aria-checked', 'true')
  await expect(t.locator('html')).not.toHaveAttribute('data-theme', /glass/)
  await pick('กระจก').click()
  await expect(t.locator('html')).toHaveAttribute('data-theme', 'glass')
  await pick('กระจกมืด').click()
  await expect(t.locator('html')).toHaveAttribute('data-theme', 'glass-dark')
  await t.reload()
  await expect(t.locator('html')).toHaveAttribute('data-theme', 'glass-dark')
  await expect(pick('กระจกมืด')).toHaveAttribute('aria-checked', 'true')
  if (SHOT) {
    await t.evaluate(() => window.scrollTo(0, 0))
    await t.screenshot({ path: `${SHOT}-teacher-dark.png` })
  }
  await pick('เดิม').click()
  await expect(t.locator('html')).not.toHaveAttribute('data-theme', /glass/)

  // นักเรียน (มือถือ)
  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  await s.getByRole('radiogroup', { name: 'ธีม' }).getByRole('radio', { name: 'กระจกมืด', exact: true }).click()
  await expect(s.locator('html')).toHaveAttribute('data-theme', 'glass-dark')
  if (SHOT) {
    await s.evaluate(() => window.scrollTo(0, 0))
    await s.screenshot({ path: `${SHOT}-student-dark.png` })
  }
})
