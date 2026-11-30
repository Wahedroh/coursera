import { expect, test } from '@playwright/test'

test('ชุดข้อสอบย้อนหลัง: ข้อที่ไม่มีข้อถูก/ผิด ติ๊ก “ให้คะแนนฟรี” ได้ ไม่ต้องใส่เฉลยทุกข้อ', async ({ page: t }) => {
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  await t.goto('/teacher/exam-sets')
  await t.getByRole('button', { name: '+ พิมพ์ข้อสอบในระบบ' }).click()
  // ค่าเริ่มต้น: ตรวจด้วย ZipGrade ไม่ต้องใส่เฉลย · ข้อฟรีใช้กับ "ระบบตรวจให้"
  await expect(t.getByLabel('📄 ตรวจด้วย ZipGrade — ไม่ต้องใส่เฉลยในระบบ')).toBeChecked()
  await t.getByLabel('✅ ระบบตรวจให้ — ใส่เฉลยในระบบ').check()
  await t.getByLabel('ชื่อชุดข้อสอบ').fill('ชุดมีข้อฟรี')
  await t.getByLabel('คำถามข้อ 1', { exact: true }).fill('ข้อนี้ไม่มีถูกผิด')
  for (const [k, v] of [['A', 'หนึ่ง'], ['B', 'สอง'], ['C', 'สาม'], ['D', 'สี่']]) await t.getByLabel(`ข้อ 1 ตัวเลือก ${k}`).fill(v)
  await t.getByLabel('ข้อ 1 ให้คะแนนฟรี').check()
  await expect(t.getByLabel('ข้อ 1 คำตอบที่ถูกคือ A')).not.toBeChecked()
  await t.getByRole('button', { name: '+ เพิ่มคำถาม' }).click()
  await t.getByLabel('คำถามข้อ 2', { exact: true }).fill('หนึ่งบวกหนึ่ง')
  await t.getByLabel('ข้อ 2 ตัวเลือก A').fill('หนึ่ง')
  await t.getByLabel('ข้อ 2 ตัวเลือก B').fill('สอง')
  await t.getByLabel('ข้อ 2 คำตอบที่ถูกคือ B').check()
  t.once('dialog', (d) => {
    expect(d.message()).toContain('มี 1 ข้อที่ไม่ใส่เฉลย')
    void d.accept()
  })
  await t.getByRole('button', { name: 'บันทึกชุดข้อสอบ' }).click()
  await expect(t.getByText('ชุดมีข้อฟรี')).toBeVisible()

  const list = await (await t.request.get('/api/teacher/exam-sets')).json()
  const id = list.find((s: { title: string }) => s.title === 'ชุดมีข้อฟรี').id
  const set = await (await t.request.get(`/api/teacher/exam-sets/${id}`)).json()
  expect(set.questions.map((q: { answer: number }) => q.answer)).toEqual([-1, 1])
})
