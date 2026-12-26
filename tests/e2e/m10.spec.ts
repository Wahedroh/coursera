import { teacherNav, classMenu } from './nav'
import { expect, test, type Browser } from '@playwright/test'

// ห้อง "โรงเรียนทดสอบ ชั้น 1": สมใจ (1), สมชาย (2), มานี (3, PIN 1357)
async function teacherPage(browser: Browser) {
  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await expect(t.getByText('รหัสห้อง')).toBeVisible()
  return t
}
async function studentPage(browser: Browser) {
  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  return s
}

test('นำเข้าคะแนนจาก ZipGrade แบบเทียบสัดส่วน แล้วแก้รายคนต่อได้', async ({ browser }) => {
  const t = await teacherPage(browser)
  await classMenu(t, 'คะแนนสอบ')
  await t.getByLabel('ชื่อรายการ').fill('สอบ ZipGrade บทที่ 4')
  await t.getByLabel('คะแนนเต็ม').fill('20')
  await t.getByRole('button', { name: 'สร้างรายการ' }).click()
  await expect(t.getByRole('heading', { name: 'สอบ ZipGrade บทที่ 4' })).toBeVisible()
  await t.getByRole('button', { name: 'นำเข้าจาก ZipGrade' }).click()
  const csv = 'Quiz Name,Student First Name,Student Last Name,ZipGrade ID,Earned Points,Possible Points\nบท4,ก,ข,0001,8,10\nบท4,ค,ง,3,9.5,10\nบท4,จ,ฉ,999,5,10\n'
  await t.getByLabel('ไฟล์ผลสอบ (CSV)').setInputFiles({ name: 'quiz.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await expect(t.getByTestId('import-summary')).toContainText('พบในห้องนี้2 คน')
  await expect(t.getByText(/ไม่อยู่ในห้องนี้ \(จะข้าม\): 999/)).toBeVisible()
  // ค่าเริ่มต้น = คะแนนดิบ (EarnedPoints) · ครูเลือกเทียบสัดส่วนเอง
  await expect(t.getByLabel(/ใช้คะแนนดิบตามไฟล์/)).toBeChecked()
  await t.getByLabel(/เทียบสัดส่วนเป็นคะแนนเต็ม 20/).check()
  await t.getByLabel(/ติ๊ก "ขาดสอบ" ให้คนที่ไม่มีในไฟล์/).check()
  await t.getByRole('button', { name: /ยืนยันนำเข้า 2 คน/ }).click()
  await expect(t.getByText(/นำเข้าคะแนน 2 คน · ติ๊กขาดสอบ 1 คน/)).toBeVisible()
  await expect(t.getByLabel('คะแนน มานี มีนา')).toHaveValue('19')
  await expect(t.getByLabel('คะแนน สมใจ ใจดี')).toHaveValue('16')
  await expect(t.getByLabel('ขาดสอบ สมชาย รักเรียน')).toBeChecked()
  // แก้รายคนหลังนำเข้า
  await t.getByLabel('คะแนน มานี มีนา').fill('18.5')
  await t.getByLabel('คะแนน มานี มีนา').press('Enter')
  await t.reload()
  await expect(t.getByLabel('คะแนน มานี มีนา')).toHaveValue('18.5')
})

test('ครูประกาศ → นักเรียนเห็นที่หน้าแรกแล้วกดรับทราบ → ครูเห็นอ่านแล้ว 1/3', async ({ browser }) => {
  const t = await teacherPage(browser)
  await classMenu(t, 'ประกาศ')
  await t.getByLabel('หัวข้อ').fill('พรุ่งนี้สอบบทที่ 2')
  await t.getByLabel(/รายละเอียด/).fill('นำเครื่องคิดเลขมาด้วย')
  await t.getByLabel(/ปักหมุด/).check()
  await t.getByRole('button', { name: 'ประกาศ', exact: true }).click()
  await expect(t.getByText(/ประกาศ "พรุ่งนี้สอบบทที่ 2" แล้ว 1 ห้อง/)).toBeVisible()
  await expect(t.getByText('อ่านแล้ว 0/3')).toBeVisible()

  const s = await studentPage(browser)
  await expect(s.getByText('พรุ่งนี้สอบบทที่ 2')).toBeVisible()
  await s.getByRole('button', { name: /พรุ่งนี้สอบบทที่ 2/ }).click()
  await expect(s.getByText('นำเครื่องคิดเลขมาด้วย')).toBeVisible()
  await s.getByRole('button', { name: 'รับทราบ' }).click()
  await expect(s.getByRole('button', { name: 'รับทราบ' })).toHaveCount(0)
  await s.reload()
  await expect(s.getByText('พรุ่งนี้สอบบทที่ 2')).toBeVisible()
  await expect(s.getByRole('button', { name: 'รับทราบ' })).toHaveCount(0)

  await t.reload()
  await expect(t.getByText('อ่านแล้ว 1/3')).toBeVisible()
  await t.getByRole('button', { name: 'ใครยังไม่อ่าน' }).click()
  await expect(t.getByText(/ยังไม่อ่าน 2 คน: .*สมใจ ใจดี/)).toBeVisible()
})

test('หน้านักเรียนที่ต้องติดตาม', async ({ browser }) => {
  const t = await teacherPage(browser)
  await teacherNav(t, 'ติดตามนักเรียน')
  await expect(t.getByRole('heading', { name: 'นักเรียนที่ต้องติดตาม' })).toBeVisible()
  await expect(t.getByRole('tab', { name: /ทั้งหมด \d+/ })).toBeVisible()
  await t.getByLabel('ค้างงานอย่างน้อย').fill('1')
  await expect(t.getByText('🎉 ไม่มีนักเรียนที่เข้าเงื่อนไข').or(t.getByRole('link', { name: /โรงเรียน.*ชั้น/ }).first())).toBeVisible()
  await t.getByRole('tab', { name: /ยังไม่ตั้ง PIN/ }).click()
})

test('ส่งออก Excel ทั้งโรงเรียน และเลือกเฉพาะบางข้อมูล', async ({ browser }) => {
  const { execFileSync } = await import('node:child_process')
  const sheetsOf = (file: string) => [...execFileSync('unzip', ['-p', file, 'xl/workbook.xml']).toString().matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1])
  const t = await teacherPage(browser)
  await teacherNav(t, 'ส่งออกข้อมูล')
  await expect(t.getByRole('heading', { name: 'ส่งออกข้อมูล (Excel)' })).toBeVisible()
  await t.getByLabel('โรงเรียน', { exact: true }).selectOption({ label: 'โรงเรียนทดสอบ' })
  const [dl] = await Promise.all([t.waitForEvent('download'), t.getByRole('button', { name: 'ส่งออก Excel' }).click()])
  expect(sheetsOf((await dl.path())!)).toEqual(['คะแนน', 'เช็กชื่อ', 'เกรด', 'ค่าเอกสาร'])
  await expect(t.getByText('ส่งออกแล้ว 1 ห้อง · 4 ชีต')).toBeVisible()

  await t.getByLabel('คะแนน', { exact: true }).uncheck()
  await t.getByLabel('ค่าเอกสาร', { exact: true }).uncheck()
  await t.getByLabel('เช็กชื่อตั้งแต่').fill('2020-01-01')
  const [dl2] = await Promise.all([t.waitForEvent('download'), t.getByRole('button', { name: 'ส่งออก Excel' }).click()])
  expect(sheetsOf((await dl2.path())!)).toEqual(['เช็กชื่อ', 'เกรด'])
})
