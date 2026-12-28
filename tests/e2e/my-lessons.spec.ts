import { expect, test } from '@playwright/test'

const SHOT = process.env.LESSON_SHOT

test('แผนการสอน: สร้างแผน → ผูกห้อง → ติ๊กเนื้อหาที่สอนแล้ว (หน้าแผน + ก่อนเข้าห้อง) → ความคืบหน้า', async ({ browser }) => {
  test.setTimeout(120_000)
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()

  await t.getByRole('link', { name: 'แผนการสอน & สอนถึงไหน' }).first().click()
  await t.getByRole('button', { name: '+ สร้างแผนการสอน' }).click()
  const f = t.getByTestId('plan-form')
  await f.getByLabel('ชื่อแผนการสอน').fill('ฟิสิกส์ทดสอบ')
  await f.getByLabel('หัวข้อของแผน').fill('การเคลื่อนที่แนวตรง\nแรงและกฎการเคลื่อนที่\nงานและพลังงาน')
  await expect(f).toContainText('3 หัวข้อ')
  await f.getByLabel('ใช้แผนนี้ โรงเรียนทดสอบ ชั้น 1').check()
  await f.getByLabel(/^ใช้แผนนี้ โรงเรียนตัวอย่าง/).first().check()
  await f.getByRole('button', { name: 'บันทึกแผน' }).click()
  const plan = t.getByTestId('plan-ฟิสิกส์ทดสอบ')
  await expect(plan.getByTestId('progress-row')).toHaveCount(2)
  await expect(plan).toContainText('ต่อไป: การเคลื่อนที่แนวตรง (สอนแล้ว 0/3)')

  await expect(plan).not.toContainText('คาบ')

  // ติ๊กที่หน้าแผน: เฉพาะห้องนั้น · ติ๊กผิดเอาออกได้
  const row = plan.getByTestId('progress-row').filter({ hasText: 'โรงเรียนทดสอบ ชั้น 1' })
  await row.getByRole('button', { name: 'ติ๊กเนื้อหา โรงเรียนทดสอบ ชั้น 1' }).click()
  await row.getByLabel('สอนแล้ว: การเคลื่อนที่แนวตรง').click()
  await expect(row).toContainText('ต่อไป: แรงและกฎการเคลื่อนที่ (สอนแล้ว 1/3)')
  await row.getByLabel('สอนแล้ว: แรงและกฎการเคลื่อนที่').click()
  await expect(row).toContainText('ต่อไป: งานและพลังงาน (สอนแล้ว 2/3)')
  if (SHOT) await t.screenshot({ path: `${SHOT}-lessons.png`, fullPage: true })
  await row.getByLabel('สอนแล้ว: แรงและกฎการเคลื่อนที่').click()
  await expect(row).toContainText('ต่อไป: แรงและกฎการเคลื่อนที่ (สอนแล้ว 1/3)')
  await expect(plan.getByTestId('progress-row').filter({ hasNotText: 'โรงเรียนทดสอบ ชั้น 1' })).toContainText('ช้ากว่าห้องอื่น 1 หัวข้อ')

  // ก่อนเข้าห้อง: เห็นติ๊กเดิม · จดโน้ตกันลืม · ติ๊กเพิ่ม แล้วโน้ตยังโชว์
  await row.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1' }).click()
  await expect(t.getByRole('heading', { name: /ก่อนเข้าห้อง/ })).toBeVisible()
  const brief = t.getByTestId('brief-lesson')
  await expect(brief.getByLabel('สอนแล้ว: การเคลื่อนที่แนวตรง')).toBeChecked()
  await brief.getByText('จดโน้ตกันลืม').click()
  await brief.getByLabel('โน้ตหลังคาบ').fill('ถึงกฎข้อ 2 หน้า 45')
  await brief.getByRole('button', { name: 'บันทึกโน้ต' }).click()
  await expect(brief).toContainText(/คาบที่แล้ว \(.*\): ถึงกฎข้อ 2 หน้า 45/)
  await brief.getByLabel('สอนแล้ว: งานและพลังงาน').click()
  await expect(brief).toContainText('(สอนแล้ว 2/3)')
  await expect(brief).toContainText(/คาบที่แล้ว \(.*\): ถึงกฎข้อ 2 หน้า 45/)
  if (SHOT) await t.screenshot({ path: `${SHOT}-brief.png`, fullPage: true })
  await brief.getByLabel('สอนแล้ว: งานและพลังงาน').click()
  await expect(brief).toContainText('(สอนแล้ว 1/3)')
  await expect(t.getByTestId('brief-overdue')).toBeVisible()
  await expect(t.getByTestId('brief-absent')).toBeVisible()

  // ภาพรวมในเมนูห้องเรียน
  await t.goto('/teacher/menu/lessons')
  await expect(t.getByText('ต่อไป: แรงและกฎการเคลื่อนที่ (สอนแล้ว 1/3)')).toBeVisible()

  // เก็บกวาด: ลบแผน
  await t.goto('/teacher/lessons')
  await plan.getByRole('button', { name: 'แก้หัวข้อ/ห้อง' }).click()
  t.once('dialog', (d) => void d.accept())
  await t.getByRole('button', { name: 'ลบแผนนี้' }).click()
  await expect(t.getByTestId('plan-ฟิสิกส์ทดสอบ')).toHaveCount(0)
})
