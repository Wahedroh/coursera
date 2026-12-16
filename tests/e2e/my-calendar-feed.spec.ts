import { expect, test } from '@playwright/test'
import { teacherNav } from './nav'

test('ลิงก์ปฏิทิน: สร้าง → คัดลอก → ไฟล์ .ics ใช้ได้ · สร้างใหม่แล้วลิงก์เดิมใช้ไม่ได้ · ปิดลิงก์', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  const t = await ctx.newPage()
  const origin = new URL(baseURL!).origin
  t.on('dialog', (d) => d.accept())

  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  await teacherNav(t, 'ลิงก์ปฏิทิน Mac/มือถือ')
  await expect(t.getByRole('heading', { name: 'ลิงก์ปฏิทิน' })).toBeVisible()

  await t.getByRole('button', { name: /^สร้างลิงก์/ }).click()
  const box = t.getByLabel('ลิงก์ปฏิทิน')
  await expect(box).toHaveValue(new RegExp(`^${origin}/api/ical/[A-Za-z0-9_-]+\\.ics$`))
  const first = await box.inputValue()
  await expect(t.getByRole('link', { name: 'เปิดใน Apple Calendar' })).toHaveAttribute('href', first.replace(/^https?:/, 'webcal:'))
  await t.getByRole('button', { name: 'คัดลอก' }).click()
  expect(await t.evaluate(() => navigator.clipboard.readText())).toBe(first)

  const res = await t.request.get(first)
  expect(res.status()).toBe(200)
  const ics = await res.text()
  expect(ics).toContain('BEGIN:VCALENDAR')
  expect(ics).toContain('X-WR-CALNAME:ผู้ช่วยครู')
  expect(ics).not.toContain('มานี')
  await expect(t.getByTestId('feed-status')).toContainText('มีลิงก์ใช้งานอยู่')

  await t.getByRole('button', { name: 'สร้างลิงก์ใหม่' }).click()
  await expect(box).not.toHaveValue(first)
  expect((await t.request.get(first)).status()).toBe(404)
  const second = await box.inputValue()
  expect((await t.request.get(second)).status()).toBe(200)

  await t.getByRole('button', { name: 'ปิดลิงก์' }).click()
  await expect(t.getByTestId('feed-status')).toContainText('ยังไม่มีลิงก์')
  await expect(t.getByTestId('feed-created')).toHaveCount(0)
  expect((await t.request.get(second)).status()).toBe(404)
})
