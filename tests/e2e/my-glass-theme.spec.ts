import { expect, test } from '@playwright/test'

const SHOT = process.env.GLASS_SHOT

test('ธีม Liquid Glass: ครูเปิด/ปิดได้ จำในเครื่อง · นักเรียนเปิดได้ที่หน้าแรก', async ({ browser }) => {
  // ครู (จอใหญ่: สวิตช์อยู่ในเมนูข้าง)
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const sw = t.getByRole('switch', { name: 'ธีม Liquid Glass' })
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await expect(t.locator('html')).not.toHaveAttribute('data-theme', 'glass')
  await sw.click()
  await expect(t.locator('html')).toHaveAttribute('data-theme', 'glass')
  await t.reload()
  await expect(t.locator('html')).toHaveAttribute('data-theme', 'glass')
  await expect(t.getByRole('switch', { name: 'ธีม Liquid Glass' })).toHaveAttribute('aria-checked', 'true')
  if (SHOT) await t.screenshot({ path: `${SHOT}-teacher.png` })
  await t.getByRole('switch', { name: 'ธีม Liquid Glass' }).click()
  await expect(t.locator('html')).not.toHaveAttribute('data-theme', 'glass')

  // นักเรียน (มือถือ)
  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  await s.getByRole('switch', { name: 'ธีม Liquid Glass' }).click()
  await expect(s.locator('html')).toHaveAttribute('data-theme', 'glass')
  if (SHOT) {
    await s.evaluate(() => window.scrollTo(0, 0))
    await s.screenshot({ path: `${SHOT}-student.png` })
  }
})
