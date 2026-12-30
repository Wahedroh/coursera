import { expect, test } from '@playwright/test'

const SHOT = process.env.TODAY_SHOT
test('หน้าแรกครู: ใต้คาบถัดไปมีคาบที่เหลือวันนี้ (เวลา + ชื่อห้อง) แตะแล้วเข้าห้องนั้น · กำลังสอนก็ยังเห็น', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 3 : 1, isMobile: true, hasTouch: true })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const real = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  // เวลาคงที่ (ไม่ขึ้นกับเวลาที่รันเทสต์)
  const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
  const occ = (id: string, start: string, end: string, plus = 0) => {
    const at = (h: string) => Date.parse(`${day}T${h}:00+07:00`) + plus * 86400_000
    return { id, classId: real.id, weekday: 3, start, end, startAt: at(start), endAt: at(end) }
  }
  const all = [occ('a', '09:00', '09:50'), occ('b', '10:30', '11:20'), occ('c', '13:00', '13:50'), occ('d', '08:00', '08:50', 1)]
  let now: { current: unknown; upcoming: unknown[] } = { current: null, upcoming: all }
  await t.route('**/api/teacher/timetable/now', (r) => r.fulfill({ json: { paused: false, hasSlots: true, missingAttendance: [], currentDayId: null, selfie: null, ...now } }))

  await t.goto('/teacher')
  const rest = t.getByTestId('today-rest')
  await expect(t.getByRole('heading', { name: /วันนี้ 09:00 · โรงเรียนทดสอบ ชั้น 1/ })).toBeVisible()
  // ไม่ซ้ำคาบแรก · ไม่รวมคาบพรุ่งนี้
  await expect(rest.getByRole('link')).toHaveCount(2)
  await expect(rest.getByRole('link').nth(0)).toContainText('10:30')
  await expect(rest.getByRole('link').nth(1)).toContainText('13:00')
  expect(await t.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  if (SHOT) await t.screenshot({ path: `${SHOT}-next.png` })

  now = { current: all[0], upcoming: all.slice(1) }
  await t.reload()
  await expect(t.getByTestId('now-card')).toContainText('กำลังสอน')
  await expect(rest.getByRole('link')).toHaveCount(2)
  if (SHOT) await t.screenshot({ path: `${SHOT}-teaching.png`, fullPage: true })

  // ไม่มีคาบต่อวันนี้ → ไม่ขึ้นหัวข้อ
  now = { current: null, upcoming: [all[3]] }
  await t.reload()
  await expect(t.getByRole('heading', { name: /พรุ่งนี้ 08:00/ })).toBeVisible()
  await expect(rest).toHaveCount(0)

  now = { current: null, upcoming: all }
  await t.reload()
  await rest.getByRole('link').first().click()
  await expect(t).toHaveURL(new RegExp(`/teacher/classes/${real.id}$`))
})
