import { expect, test, type Browser } from '@playwright/test'

const SHOT = process.env.TOOLS_SHOT

async function teacher(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })
  const t = await ctx.newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  return { t, ctx, cls: cls as { id: string; name: string } }
}

test('เช็กชื่อออฟไลน์: เน็ตหลุดก็เริ่มวัน/แตะได้ → กลับมาออนไลน์ส่งเอง', async ({ browser }) => {
  const { t, ctx, cls } = await teacher(browser)
  // เปิดตอนออนไลน์สักครั้ง → เครื่องจำรายชื่อห้องไว้
  await t.goto(`/teacher/classes/${cls.id}/attendance?date=2025-01-06`)
  await t.getByRole('button', { name: 'เริ่มเช็กชื่อวันนี้' }).click()
  await expect(t.getByRole('button', { name: 'มานี มีนา มา', exact: true })).toBeVisible()

  await ctx.setOffline(true)
  await t.getByLabel('วันที่').fill('2025-01-07')
  await expect(t.getByTestId('offline-banner')).toContainText('ออฟไลน์อยู่')
  await t.getByRole('button', { name: 'เริ่มเช็กชื่อวันนี้' }).click()
  await t.getByRole('button', { name: 'มานี มีนา ขาด', exact: true }).click()
  await t.getByRole('button', { name: 'สมชาย รักเรียน สาย', exact: true }).click()
  await expect(t.getByTestId('offline-banner')).toContainText('รอส่ง 3 รายการ')
  if (SHOT) await t.screenshot({ path: `${SHOT}-offline.png`, fullPage: true })

  await ctx.setOffline(false)
  await t.getByRole('button', { name: 'ส่งตอนนี้' }).click().catch(() => {})
  await expect(t.getByText(/ส่งเช็กชื่อที่ค้างไว้แล้ว 2 รายการ/)).toBeVisible()
  await expect(t.getByTestId('offline-banner')).toHaveCount(0)
  const day = await (await t.request.get(`/api/teacher/classes/${cls.id}/attendance?date=2025-01-07`)).json()
  const st = (n: string) => day.records.find((r: { firstName: string }) => r.firstName === n)?.status
  expect([st('มานี'), st('สมชาย'), st('สมใจ')]).toEqual(['absent', 'late', 'present'])
})

test('เช็กลิสต์ของที่ต้องเตรียมก่อนไปโรงเรียน (หน้าเส้นทาง)', async ({ browser }) => {
  const { t, cls } = await teacher(browser)
  const { id: slotId } = await (await t.request.post('/api/teacher/timetable', { data: { classId: cls.id, weekday: 1, start: '06:00', end: '06:50' } })).json()
  try {
    await t.goto('/teacher/route')
    await t.getByLabel('วันที่').fill('2030-01-07')
    const box = t.getByTestId('prep-โรงเรียนทดสอบ').first()
    await box.getByRole('button', { name: /ของที่ต้องเตรียม/ }).click()
    await box.getByRole('button', { name: 'แก้รายการ' }).click()
    await box.getByLabel(/ใช้ทุกโรงเรียน/).fill('ปากกาไวท์บอร์ด\nใบงาน')
    await box.getByLabel('เฉพาะ โรงเรียนทดสอบ').fill('สาย HDMI')
    await box.getByRole('button', { name: 'บันทึกรายการ' }).click()
    await expect(box.getByRole('button', { name: /ของที่ต้องเตรียม \(0\/3\)/ })).toBeVisible()
    await box.getByLabel('สาย HDMI').check()
    await expect(box.getByRole('button', { name: /ของที่ต้องเตรียม \(1\/3\)/ })).toBeVisible()
    if (SHOT) await t.screenshot({ path: `${SHOT}-prep.png`, fullPage: true })
    // ติ๊กจำไว้ในเครื่องของวันนั้น
    await t.reload()
    await t.getByLabel('วันที่').fill('2030-01-07')
    await expect(t.getByTestId('prep-โรงเรียนทดสอบ').first().getByRole('button', { name: /ของที่ต้องเตรียม \(1\/3\)/ })).toBeVisible()
  } finally {
    await t.request.put('/api/teacher/prep-checklists', { data: { common: [], bySchool: {} } })
    await t.request.delete(`/api/teacher/timetable/${slotId}`)
  }
})

test('ค้นหาด่วน ⌘K: นักเรียน · ห้อง + ทางลัด · เมนู', async ({ browser }) => {
  const { t } = await teacher(browser)
  await t.keyboard.press('Control+k')
  const dlg = t.getByRole('dialog', { name: 'ค้นหาด่วน' })
  await dlg.getByLabel('คำค้นหา').fill('มานี')
  await expect(dlg.getByRole('option').filter({ hasText: 'มานี มีนา' })).toBeVisible()
  if (SHOT) await t.screenshot({ path: `${SHOT}-search.png` })
  await t.keyboard.press('Enter')
  await expect(t).toHaveURL(/\/teacher\/students\//)

  await t.getByRole('button', { name: 'ค้นหาด่วน (⌘K)' }).click()
  await dlg.getByLabel('คำค้นหา').fill('ทดสอบ ชั้น 1')
  await dlg.getByRole('option').filter({ hasText: 'โรงเรียนทดสอบ ชั้น 1 · เช็กชื่อ' }).click()
  await expect(t).toHaveURL(/\/attendance/)
  await expect(t.getByRole('heading', { name: 'เช็กชื่อ' })).toBeVisible()

  await t.keyboard.press('Meta+k')
  await dlg.getByLabel('คำค้นหา').fill('ภาระ')
  await expect(dlg.getByRole('option').first()).toContainText('ภาระสอน')
  await t.keyboard.press('Enter')
  await expect(t).toHaveURL(/\/teacher\/workload$/)
})
