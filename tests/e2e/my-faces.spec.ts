import { expect, test } from '@playwright/test'
import { classMenu } from './nav'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQklEQVR4nO3OQQ0AIAwAsclGCZqQhQuOR5MK6Jy9vjL5QEhISKgeCAkJCdUDISEhoXogJCQkVA+EhISE6oGQkNBjF6VThvEYiAVCAAAAAElFTkSuQmCC',
  'base64',
)

test('นักเรียนส่งรูปหน้า → ครูอนุมัติ → เห็นในเช็กชื่อ · ฝึกจำหน้า · นักเรียนลบรูปได้', async ({ page: s, browser }) => {
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()

  await s.goto('/me/stats')
  const card = s.getByTestId('my-face')
  await expect(card).toContainText('ครูเห็นคนเดียว')
  await expect(card).toContainText('ยังไม่มีรูป')
  await card.getByLabel('เลือกรูปหน้า').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG })
  await expect(card).toContainText('รอครูอนุมัติ')
  await expect(card.getByRole('img', { name: 'รูปหน้าของฉัน (รออนุมัติ)' })).toBeVisible()

  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await classMenu(t, 'รูปหน้า & ฝึกจำ')
  await expect(t.getByRole('heading', { name: /รูปหน้านักเรียน/ })).toBeVisible()
  const queue = t.getByTestId('face-queue')
  await expect(queue.getByRole('listitem')).toHaveCount(1)
  await queue.getByRole('button', { name: /^อนุมัติ/ }).click()
  await expect(queue).toContainText('ไม่มีรูปรออนุมัติ')
  await expect(t.getByTestId('face-grid').getByRole('img')).toHaveCount(1)

  // ฝึกจำหน้า: โชว์หน้า ซ่อนชื่อ → แตะดูชื่อ
  await t.getByRole('button', { name: 'ฝึกจำหน้า' }).click()
  const quiz = t.getByTestId('face-quiz')
  await expect(quiz.getByRole('img')).toBeVisible()
  await quiz.getByRole('button', { name: 'ดูชื่อ' }).click()
  await expect(quiz.getByTestId('face-quiz-name')).toBeVisible()

  // เช็กชื่อ: เห็นหน้าคู่ชื่อ
  await t.getByRole('button', { name: 'ปิดฝึกจำ' }).click()
  await t.goBack()
  await classMenu(t, 'เช็กชื่อ')
  const start = t.getByRole('button', { name: 'เริ่มเช็กชื่อวันนี้' })
  await expect(start.or(t.getByTestId('face-thumb').first())).toBeVisible()
  if (await start.isVisible()) await start.click()
  await expect(t.getByTestId('face-thumb').first()).toBeVisible()

  await s.reload()
  await expect(card).toContainText('ใช้อยู่')
  s.once('dialog', (d) => d.accept())
  await card.getByRole('button', { name: 'ลบรูป' }).click()
  await expect(card).toContainText('ยังไม่มีรูป')
})
