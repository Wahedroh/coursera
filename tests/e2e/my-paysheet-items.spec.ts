import { expect, test, type Browser } from '@playwright/test'
import { classMenu } from './nav'

const SHOT = process.env.PAY_SHOT

async function teacher(browser: Browser) {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  return t
}

test('ใบสรุปค่าสอนรายเดือน: แถวรายวัน · รวมกลุ่ม · ช่องลงชื่อ', async ({ browser }) => {
  const t = await teacher(browser)
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
  const onl = await t.request.post('/api/teacher/makeups', { data: { closureId: null, mode: 'online', meetUrls: ['https://meet.google.com/x'], classIds: [cls.id], date: today, start: '05:00', end: '06:40' } })
  expect(onl.status()).toBe(200)
  try {
    await t.goto('/teacher/workload')
    await t.getByTestId('pay-sheet-link').click()
    await expect(t.getByText('ใบสรุปค่าสอนและค่าเดินทาง').first()).toBeVisible()
    await t.getByLabel('ชื่อผู้สอน').fill('ครูทดสอบ')
    const sheet = t.getByTestId('sheet-change')
    await expect(sheet).toContainText('ห้อง Change · ประจำเดือน')
    const row = sheet.getByTestId('sheet-row').filter({ hasText: 'โรงเรียนทดสอบ ชั้น 1' }).last()
    await expect(row).toContainText('525') // ออนไลน์ 2 คาบ × 262.5
    await expect(sheet.getByTestId('sheet-total')).toContainText('รวม ห้อง Change')
    await expect(sheet).toContainText('(ครูทดสอบ)')
    await expect(sheet).toContainText('ผู้ตรวจสอบ')
    // ยอดรวมของใบ = การ์ดค่าสอนในหน้าภาระสอน
    const sheetTotal = (await sheet.getByTestId('sheet-total').locator('td').last().innerText()).trim()
    if (SHOT) await t.screenshot({ path: `${SHOT}-paysheet.png`, fullPage: true })
    await t.getByRole('link', { name: '← ภาระสอน' }).click()
    await expect(t.getByTestId('pay-change')).toContainText(`${sheetTotal} บาท`)
  } finally {
    for (const id of (await onl.json()).ids) await t.request.delete(`/api/teacher/makeups/${id}`)
  }
})

test('วิเคราะห์ข้อสอบรายข้อจาก ZipGrade → สร้างงานซ่อมเสริม', async ({ browser }) => {
  const t = await teacher(browser)
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).first().click()
  await classMenu(t, 'คะแนนสอบ')
  await t.getByLabel('ชื่อรายการ').fill('สอบย่อยรายข้อ')
  await t.getByLabel('คะแนนเต็ม').fill('3')
  await t.getByRole('button', { name: 'สร้างรายการ' }).click()
  await t.getByRole('button', { name: 'นำเข้าจาก ZipGrade' }).click()
  const head = 'Quiz Name,ZipGrade ID,Earned Points,Possible Points,Stu1,PriKey1,Points1,Mark1,Stu2,PriKey2,Points2,Mark2,Stu3,PriKey3,Points3,Mark3'
  const csv = [head, 'q,0001,3,3,A,A,1,C,B,B,1,C,C,C,1,C', 'q,2,1,3,A,A,1,C,C,B,0,X,D,C,0,X', 'q,3,0,3,B,A,0,X,C,B,0,X,D,C,0,X', ''].join('\n')
  await t.getByLabel('ไฟล์ผลสอบ (CSV)').setInputFiles({ name: 'quiz.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await t.getByRole('button', { name: /วิเคราะห์ข้อสอบรายข้อ \(3 ข้อ\)/ }).click()
  const box = t.getByTestId('item-analysis')
  await expect(box.getByTestId('item-row')).toHaveCount(3)
  await expect(box).toContainText('3 คน (เฉพาะห้องนี้)')
  await expect(box.getByTestId('item-row').nth(0)).toContainText('0.67')
  await expect(box).toContainText('ผิดบ่อย: ข้อ 2 (33%), ข้อ 3 (33%)')
  if (SHOT) await t.screenshot({ path: `${SHOT}-items.png`, fullPage: true })
  await box.getByTestId('remedial-link').click()
  await expect(t.getByLabel('ชื่องาน')).toHaveValue('ซ่อมเสริม: สอบย่อยรายข้อ')
  await expect(t.getByRole('textbox', { name: 'คำสั่ง', exact: true })).toHaveValue(/ข้อ 2 \(ตอบถูก 33% · ส่วนใหญ่เลือก C\)/)
})
