import { expect, test } from '@playwright/test'

test('วันที่ปิดแยกรายชั้น: แตะชั้นที่ขาด → กำหนดวันชดได้ตรงนั้น', async ({ browser }) => {
  const shot = process.env.SHOT
  const t = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shot ? 2 : 1 })).newPage()
  t.setDefaultTimeout(15_000)
  const crashes: string[] = []
  t.on('pageerror', (e) => crashes.push(e.message))
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  const ymd = (n: number) => new Date(Date.now() + 7 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
  const missed = ymd(-10)
  const weekday = new Date(`${missed}T00:00:00Z`).getUTCDay() || 7
  // โรงเรียนเฉพาะของ spec นี้ มี 2 ชั้น (ไฟล์ชื่อ mz- ให้รันท้ายสุด เพราะห้องที่นำเข้าจะค้างอยู่)
  const name = 'โรงเรียนตัวอย่างชด'
  const csv = ['ZipGrade ID,External ID,First Name,Last Name,Classes', ...[1, 2].map((n) => `9000${n},,เด็กตัวอย่าง,คนที่ ${n},${name} ชั้น ${n}`)].join('\n')
  expect((await t.request.post('/api/teacher/roster/apply', { data: { csv, deactivateMissing: false } })).ok()).toBe(true)
  const schools = (await (await t.request.get('/api/teacher/classes')).json()) as { schoolId: string; schoolName: string; classes: { id: string; name: string }[] }[]
  const school = schools.find((s) => s.schoolName === name)!
  const [a, b] = [1, 2].map((n) => school.classes.find((c) => c.name === `${name} ชั้น ${n}`)!)
  const slots: string[] = []
  for (const [cls, start, end] of [[a, '03:00', '04:00'], [b, '04:00', '05:00']] as const) {
    const s = await (await t.request.post('/api/teacher/timetable', { data: { classId: cls.id, weekday, start, end, validFrom: missed, validTo: missed } })).json()
    await t.request.put(`/api/teacher/timetable/${s.id}/periods`, { data: { periods: 2 } })
    slots.push(s.id)
  }
  const closure = await (await t.request.post('/api/teacher/closures', { data: { schoolId: school.schoolId, from: missed, to: missed, reason: 'leave', note: 'หมอนัด (ตัวอย่าง)' } })).json()
  const made: string[] = []
  try {
    await t.goto('/teacher/route')
    const item = t.getByTestId('closures').locator('> li').filter({ hasText: 'หมอนัด (ตัวอย่าง)' })
    const rows = item.getByTestId('closure-class')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('ชั้น 1 ขาดอีก 2 คาบ')
    await expect(rows.nth(1)).toContainText('ชั้น 2 ขาดอีก 2 คาบ')
    await item.scrollIntoViewIfNeeded()
    if (shot) await t.screenshot({ path: `${shot}-list.png` })

    await rows.nth(1).getByRole('button', { name: /^กำหนดวันชด / }).click()
    const f = rows.nth(1).getByTestId('makeup-form')
    await expect(f.getByLabel('ชดของวันที่ขาดสอน')).toHaveValue(`${closure.id}|${missed}`)
    // เลื่อนมาที่ฟอร์ม โดยยังเห็นแถวที่แตะ
    await t.waitForTimeout(700)
    await expect(rows.nth(1).getByRole('button', { name: /^กำหนดวันชด / })).toBeInViewport()
    if (shot) await t.screenshot({ path: `${shot}-open.png` })
    // เลือกไว้เฉพาะชั้นที่แตะ · วันชดเริ่มที่วันนี้ ไม่ใช่วันที่ผ่านไปแล้ว
    await expect(f.getByLabel(`ห้องชดเชย ${name} ชั้น 2`)).toBeChecked()
    await expect(f.getByLabel(`ห้องชดเชย ${name} ชั้น 1`)).not.toBeChecked()
    await expect(f.getByLabel('วันที่สอนชดเชย')).toHaveValue(ymd(0))
    await f.getByLabel('วันที่สอนชดเชย').fill(ymd(3))

    // บันทึกไม่ผ่าน: ข้อความขึ้นติดกับฟอร์ม
    await t.route('**/api/teacher/makeups', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { error: { code: 'x', message: 'เวลาชนกับคาบอื่น (ทดสอบ)' } } }) : r.continue()))
    await f.getByRole('button', { name: 'บันทึกคาบชดเชย' }).click()
    await expect(rows.nth(1).getByRole('alert')).toBeVisible()
    await t.unroute('**/api/teacher/makeups')

    const res = t.waitForResponse((r) => r.url().endsWith('/api/teacher/makeups') && r.request().method() === 'POST')
    await f.getByRole('button', { name: 'บันทึกคาบชดเชย' }).click()
    made.push(...((await (await res).json()) as { ids: string[] }).ids)
    await expect(rows.nth(1)).toContainText('✓ ชดครบ 2 คาบ')
    await expect(rows.nth(1).getByRole('status')).toContainText('นัดสอนชดเชย')
    await expect(rows.nth(0)).toContainText('ขาดอีก 2 คาบ')
    if (shot) await t.screenshot({ path: `${shot}-done.png` })

    // การ์ด "ยังต้องสอนชดเชย" ด้านบน: แตะวันที่ปิด → ฟอร์มเปิดตรงนั้นเช่นกัน
    const owed = t.getByTestId(`owed-school-${name}`)
    await owed.getByRole('button', { name: /^กำหนดวันชดของ / }).click()
    await expect(owed.getByLabel(`ห้องชดเชย ${name} ชั้น 1`)).toBeChecked()
    await t.waitForTimeout(700)
    if (shot) await t.screenshot({ path: `${shot}-owed.png` })
    await owed.getByRole('button', { name: 'ยกเลิก' }).click()
    await expect(owed.getByTestId('makeup-form')).toHaveCount(0)
    expect(await t.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    expect(crashes).toEqual([])
  } finally {
    for (const id of made) await t.request.delete(`/api/teacher/makeups/${id}`)
    await t.request.delete(`/api/teacher/closures/${closure.id}`)
    for (const id of slots) await t.request.delete(`/api/teacher/timetable/${id}`)
  }
})
