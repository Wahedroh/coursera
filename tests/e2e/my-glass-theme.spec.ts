import { expect, test } from '@playwright/test'

const SHOT = process.env.GLASS_SHOT

test('ธีม Liquid Glass: ครูเลือก เดิม/กระจก/กระจกมืด จำในเครื่อง · นักเรียนเลือกได้ที่หน้าแรก', async ({ browser }) => {
  // ครู (จอใหญ่: ตัวเลือกอยู่ในเมนูข้าง)
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const pick = (name: string) => t.getByRole('radiogroup', { name: 'ธีม', exact: true }).getByRole('radio', { name, exact: true })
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
  await s.getByRole('button', { name: 'ธีม สี และออกจากระบบ' }).click()
  await s.getByRole('radiogroup', { name: 'ธีม', exact: true }).getByRole('radio', { name: 'กระจกมืด', exact: true }).click()
  await expect(s.locator('html')).toHaveAttribute('data-theme', 'glass-dark')
  if (SHOT) {
    await s.evaluate(() => window.scrollTo(0, 0))
    await s.screenshot({ path: `${SHOT}-student-dark.png` })
  }
})

test('สีธีม: เปลี่ยนตามสีประจำวันเอง · เลือกเองได้ 9 สี จำในเครื่อง · สีของ "ถูก/ผ่าน" ไม่เปลี่ยนตาม', async ({ browser }) => {
  const s = await (await browser.newContext()).newPage()
  await s.clock.install({ time: new Date('2026-12-27T23:50:00+07:00') }) // อาทิตย์
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  const css = (name: string) => s.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name)
  const html = s.locator('html')
  const bar = s.locator('meta[name="theme-color"]')
  await expect(html).toHaveAttribute('data-color', 'red')
  // เปิดแอปค้างไว้ข้ามเที่ยงคืน → วันจันทร์สีเหลือง
  await s.clock.fastForward('10:05')
  await expect(html).toHaveAttribute('data-color', 'yellow')
  await expect(bar).toHaveAttribute('content', '#f7c927')
  // พื้นเหลืองใช้ตัวหนังสือเข้ม
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toHaveCSS('color', 'rgb(59, 43, 0)')

  await s.getByRole('button', { name: 'ธีม สี และออกจากระบบ' }).click()
  const colors = s.getByRole('radiogroup', { name: 'สีธีม' })
  await expect(colors.getByRole('radio')).toHaveCount(10)
  await expect(colors.getByRole('radio', { name: 'เปลี่ยนตามสีประจำวัน' })).toHaveAttribute('aria-checked', 'true')
  await expect(s.getByText('สีธีม: วันจันทร์ สีเหลือง')).toBeVisible()
  const ok = await css('--color-ok')
  // เลือกเอง: จำไว้ และไม่เปลี่ยนตามวันอีก
  await colors.getByRole('radio', { name: 'ม่วง' }).click()
  expect(await css('--color-board')).toBe('#553c9a')
  expect(await css('--color-ok')).toBe(ok)
  await s.getByRole('radiogroup', { name: 'ธีม', exact: true }).getByRole('radio', { name: 'กระจก', exact: true }).click()
  await s.clock.fastForward('24:00:00')
  await s.reload()
  await s.getByRole('button', { name: 'ธีม สี และออกจากระบบ' }).click()
  await expect(colors.getByRole('radio', { name: 'ม่วง' })).toHaveAttribute('aria-checked', 'true')
  await expect(html).toHaveAttribute('data-theme', 'glass')
  await expect(bar).toHaveAttribute('content', '#553c9a')
  await colors.getByRole('radio', { name: 'เขียว' }).click()
  expect(await css('--color-board')).toBe('#1f5e46')
  // กลับไปตามวัน: อังคาร = ชมพู
  await colors.getByRole('radio', { name: 'เปลี่ยนตามสีประจำวัน' }).click()
  await expect(html).toHaveAttribute('data-color', 'pink')
})
