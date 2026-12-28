import { expect, test } from '@playwright/test'
import { teacherNav } from './nav'

test('ครูร่วมเดินทาง: เพิ่มครู → แตะชื่อในวันนั้น → เอาบางที่ออก → สรุปรายเดือน · เห็นในหน้าเส้นทางด้วย', async ({ browser }) => {
  const t = await (await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  // วันที่ไกล ๆ มีแค่นัด 2 ที่ (ไม่ขึ้นกับตารางสอนของ spec อื่น)
  const date = '2031-05-04' // อาทิตย์
  for (const [start, title] of [['09:00', 'อบรมที่ยะลา'], ['13:00', 'ประชุมที่ปัตตานี']])
    expect((await t.request.post('/api/teacher/appointments', { data: { date, start, title } })).ok()).toBe(true)

  await teacherNav(t, 'ครูร่วมเดินทาง')
  await t.getByLabel('วันที่เดินทาง').fill(date)
  const day = t.getByTestId('companion-day')
  await day.getByLabel('ชื่อครู').fill('ครูซัลมา')
  await expect(day.getByLabel('บาท ต่อที่ ต่อครั้ง')).toHaveValue('200')
  await day.getByRole('button', { name: 'เพิ่มครู' }).click()
  await day.getByRole('button', { name: 'ครูซัลมา' }).click()
  await expect(day).toContainText('2 ครั้ง · 400 บาท')
  const month = t.getByTestId('companion-month')
  await expect(month).toContainText('พฤษภาคม 2574')
  await expect(month.getByTestId('companion-row')).toContainText('400 บาท')
  await day.getByLabel('ครูซัลมา ไป ประชุมที่ปัตตานี').click()
  await expect(day).toContainText('1 ครั้ง · 200 บาท')
  await expect(month.getByTestId('companion-row')).toContainText('200 บาท')
  await month.getByRole('button', { name: 'คัดลอกสรุปของ ครูซัลมา' }).click()
  await expect(month.getByRole('button', { name: 'คัดลอกสรุปของ ครูซัลมา' })).toHaveText('✓ คัดลอกแล้ว')
  expect(await t.evaluate(() => navigator.clipboard.readText())).toContain('4/5 อบรมที่ยะลา 200 บาท')

  // หน้าเส้นทาง: บันทึก/แก้ได้ที่เดียวกัน
  await t.goto('/teacher/route')
  await t.getByLabel('วันที่', { exact: true }).fill(date)
  await expect(day).toContainText('1 ครั้ง · 200 บาท')
  await day.getByRole('button', { name: 'ครูซัลมา' }).click()
  await expect(day).not.toContainText('บาท')
})
