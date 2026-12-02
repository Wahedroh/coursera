import { expect, test } from '@playwright/test'

test('ครูกดชื่อนักเรียนในหน้าห้อง → เห็นรายละเอียดรายคน (ตัวละคร · ไข่ · EXP · มาเรียน · งาน · สอบ)', async ({ page: t }) => {
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await t.getByRole('link', { name: 'รายละเอียด มานี มีนา' }).click()
  await t.waitForURL(/\/teacher\/students\//)
  await expect(t.getByRole('heading', { name: 'มานี มีนา' })).toBeVisible()
  await expect(t.getByTestId('profile-avatar')).toBeVisible()
  await expect(t.getByTestId('tile-exp')).toContainText(/\d+ · LV \d+/)
  await expect(t.getByTestId('profile-eggs')).toContainText(/ไข่ทั้งหมด \d+ ใบ/)
  await expect(t.getByTestId('tile-attendance')).toBeVisible()
  await expect(t.getByTestId('profile-exams')).toBeVisible()
  await t.getByRole('link', { name: '← โรงเรียนทดสอบ ชั้น 1' }).click()
  await expect(t.getByText('รหัสห้อง')).toBeVisible()
})
