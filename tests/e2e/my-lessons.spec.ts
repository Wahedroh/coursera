import { expect, test } from '@playwright/test'

const SHOT = process.env.LESSON_SHOT

test('แผนการสอน: สร้างแผน → ผูกห้อง → ก่อนเข้าห้อง บันทึกสอนถึงไหน → ความคืบหน้า', async ({ browser }) => {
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
  await f.getByLabel('หัวข้อของแผน').fill('การเคลื่อนที่แนวตรง | 2\nแรงและกฎการเคลื่อนที่ | 3\nงานและพลังงาน | 2')
  await expect(f).toContainText('3 หัวข้อ · รวม 7 คาบ')
  await f.getByLabel('ใช้แผนนี้ โรงเรียนทดสอบ ชั้น 1').check()
  await f.getByLabel(/^ใช้แผนนี้ โรงเรียนตัวอย่าง/).first().check()
  await f.getByRole('button', { name: 'บันทึกแผน' }).click()
  const plan = t.getByTestId('plan-ฟิสิกส์ทดสอบ')
  await expect(plan.getByTestId('progress-row')).toHaveCount(2)
  await expect(plan).toContainText('สอนถึง: การเคลื่อนที่แนวตรง (0/3)')

  // ก่อนเข้าห้อง → บันทึกหลังคาบ (จบหัวข้อแรก 3 คาบ = เกินแผน 1)
  await plan.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1' }).click()
  await expect(t.getByRole('heading', { name: /ก่อนเข้าห้อง/ })).toBeVisible()
  const form = t.getByTestId('lesson-log-form')
  await form.getByLabel('จำนวนคาบที่สอน').selectOption('3')
  await form.getByLabel('หมายเหตุสอนถึง').fill('ถึงกราฟความเร็ว หน้า 20')
  await form.getByLabel(/จบหัวข้อนี้แล้ว/).check()
  await form.getByRole('button', { name: 'บันทึก' }).click()
  await expect(t.getByTestId('brief-lesson')).toContainText('สอนถึง: แรงและกฎการเคลื่อนที่ (1/3)')
  await expect(t.getByTestId('brief-lesson')).toContainText('คาบที่แล้ว')
  await expect(t.getByTestId('lesson-logs')).toContainText('การเคลื่อนที่แนวตรง · 3 คาบ · ✓ จบหัวข้อ · ถึงกราฟความเร็ว หน้า 20')
  await expect(t.getByTestId('brief-overdue')).toBeVisible()
  await expect(t.getByTestId('brief-absent')).toBeVisible()
  if (SHOT) await t.screenshot({ path: `${SHOT}-brief.png`, fullPage: true })

  await t.goto('/teacher/lessons')
  await expect(plan).toContainText('ใช้เกินแผน 1 คาบ')
  await expect(plan.getByTestId('progress-row').nth(1)).toContainText('ช้ากว่าห้องอื่น 1 หัวข้อ')
  if (SHOT) await t.screenshot({ path: `${SHOT}-lessons.png`, fullPage: true })

  // ภาพรวมในเมนูห้องเรียน
  await t.goto('/teacher/menu/lessons')
  await expect(t.getByText('สอนถึง: แรงและกฎการเคลื่อนที่ (1/3)')).toBeVisible()

  // เก็บกวาด: ลบแผน
  await t.goto('/teacher/lessons')
  await plan.getByRole('button', { name: 'แก้หัวข้อ/ห้อง' }).click()
  t.once('dialog', (d) => void d.accept())
  await t.getByRole('button', { name: 'ลบแผนนี้' }).click()
  await expect(t.getByTestId('plan-ฟิสิกส์ทดสอบ')).toHaveCount(0)
})
