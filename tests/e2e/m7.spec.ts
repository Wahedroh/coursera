import { expect, test } from '@playwright/test'
import { classMenu } from './nav'

// ต่อจาก m3/m1: ห้อง "โรงเรียนทดสอบ ชั้น 1" มีคะแนนสอบและงานที่ตรวจแล้ว · มานี (รหัส 3, PIN 1357)
test('ครูดูเกรดอิงกลุ่ม ปรับเกณฑ์ · นักเรียนไม่เห็นเกรด', async ({ browser }) => {
  const teacher = await (await browser.newContext()).newPage()
  await teacher.goto('/teacher/login')
  await teacher.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await teacher.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await teacher.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await classMenu(teacher, 'เกรด')
  await expect(teacher.getByRole('heading', { name: 'เกรด (อิงกลุ่ม)' })).toBeVisible()
  await expect(teacher.getByTestId('grade-3')).not.toHaveText('')
  await expect(teacher.getByTestId('grade-dist')).toContainText('เกรด 4')

  // เปลี่ยนเป็น 5 ระดับแล้วบันทึก
  await teacher.getByRole('button', { name: 'ใช้ 5 ระดับ' }).click()
  await teacher.getByRole('button', { name: 'บันทึกเกณฑ์' }).click()
  await expect(teacher.getByText('บันทึกเกณฑ์แล้ว')).toBeVisible()
  await expect(teacher.getByTestId('grade-dist')).not.toContainText('3.5')

  const student = await (await browser.newContext()).newPage()
  await student.goto('/')
  await student.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await student.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await student.getByRole('button', { name: d, exact: true }).click()
  await student.getByRole('link', { name: /คะแนนสอบ/ }).click()
  await expect(student.getByRole('heading', { name: 'คะแนนสอบ' })).toBeVisible()
  await expect(student.getByTestId('my-grade')).toHaveCount(0)
  await expect(teacher.getByLabel('ให้นักเรียนเห็นเกรดของตัวเอง')).toHaveCount(0)
  await student.getByRole('link', { name: /งานของฉัน/ }).click()
  await expect(student.getByTestId('student-totals')).toBeVisible()
  await expect(student.getByTestId('student-totals')).not.toContainText('เกรด')
  await expect(student.getByRole('region', { name: 'เป้าหมายเกรด' })).toHaveCount(0)
})
