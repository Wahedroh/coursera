import { expect, test } from '@playwright/test'

test('หน้าแรกนักเรียน: ปุ่ม “รีเฟรช” โหลดของใหม่ทั้งหมด (ประกาศใหม่ขึ้นทันทีโดยไม่ต้องปิดแอป)', async ({ browser }) => {
  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  await expect(s.getByRole('button', { name: 'เช็กเกมการ์ด' })).toHaveCount(0)

  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((x: { classes: { id: string; name: string }[] }) => x.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  await t.request.post('/api/teacher/announcements', { data: { title: 'ประกาศหลังเปิดแอปแล้ว', body: 'พรุ่งนี้มีสอบย่อย', pinned: false, expiresOn: null, classIds: [cls.id] } })

  await expect(s.getByText('ประกาศหลังเปิดแอปแล้ว')).toHaveCount(0)
  await s.getByRole('button', { name: 'รีเฟรช' }).click()
  await expect(s.getByText('ประกาศหลังเปิดแอปแล้ว')).toBeVisible()
  await expect(s.getByRole('status').filter({ hasText: /อัปเดตแล้ว/ })).toBeVisible()
})
