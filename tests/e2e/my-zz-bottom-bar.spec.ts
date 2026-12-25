import { expect, test } from '@playwright/test'

test('แถบเมนูล่างของครู (มือถือ): 5 ปุ่ม ไปถูกหน้า ปุ่มที่เปิดอยู่เด่น · แจ้งเตือนเกิน 9 ขึ้น 9+ · โลโก้เปิดเมนูทั้งหมด', async ({ browser }) => {
  const t = await (await browser.newContext()).newPage()
  await t.route('**/api/teacher/notifications', async (r) => {
    const x = await r.fetch()
    await r.fulfill({ response: x, json: { ...(await x.json()), unread: 14 } })
  })
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  const bar = t.getByRole('navigation', { name: 'แถบเมนูล่าง' })
  await expect(bar.getByRole('link', { name: 'หน้าแรก' })).toHaveAttribute('aria-current', 'page')
  await expect(bar.getByRole('link', { name: 'แจ้งเตือน 14 รายการใหม่' })).toContainText('9+')

  for (const [name, url] of [['ห้องเรียน', /\/teacher\/menu\/gradebook/], ['ปฏิทินใหญ่ทั้งเดือน', /\/teacher\/calendar\/board/], ['แจ้งเตือน 14 รายการใหม่', /\/teacher\/notifications/], ['หน้าแรก', /\/teacher$/]] as const) {
    await bar.getByRole('link', { name }).click()
    await expect(t).toHaveURL(url)
    await expect(bar.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    await expect(bar.locator('[aria-current=page]')).toHaveCount(1)
  }

  // ทุกปุ่มกดง่าย (≥ 44px) และแถบไม่ล้นจอ
  const box = (await bar.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(t.viewportSize()!.width)
  for (const b of await bar.locator('a, button').all()) {
    const r = (await b.boundingBox())!
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44)
  }
  await bar.getByRole('button', { name: /^เมนูทั้งหมด/ }).click()
  await expect(t.getByRole('dialog', { name: 'เมนูทั้งหมด' })).toBeVisible()
})
