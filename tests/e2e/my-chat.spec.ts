import { expect, test, type Browser } from '@playwright/test'

// ห้อง "โรงเรียนทดสอบ ชั้น 1": มานี (3, PIN 1357)
async function teacherPage(browser: Browser) {
  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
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

test('แชทห้อง: ครูเปิด → นักเรียนเห็นปุ่มที่หน้าแรก → คุยกัน (ชื่อผู้ส่ง · ป้ายครู) → ครูลบ/ห้ามส่ง → นักเรียนอ่านได้แต่ส่งไม่ได้ · คำหยาบถูกบล็อก', async ({ browser }) => {
  const t = await teacherPage(browser)
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')

  // ปิดอยู่ = นักเรียนไม่เห็นปุ่ม
  const s = await studentPage(browser)
  await expect(s.getByTestId('home-chat')).toHaveCount(0)

  // ครูเปิดจากเมนูห้อง (ตั้งเวลาทั้งวันกันเทสต์พังตอนกลางคืน)
  await t.goto(`/teacher/classes/${cls.id}/chat`)
  const settings = t.getByTestId('chat-settings')
  await settings.getByLabel('แชทเปิดตั้งแต่').fill('00:00')
  await settings.getByLabel('แชทเปิดถึง').fill('00:00')
  await settings.getByLabel('เปิดแชทห้องนี้').check()
  await expect(t.getByRole('status')).toContainText('เปิดแชทแล้ว')

  await s.reload()
  await s.getByTestId('home-chat').click()
  await expect(s.getByRole('heading', { name: /แชทห้อง โรงเรียนทดสอบ ชั้น 1/ })).toBeVisible()
  await s.getByLabel('พิมพ์ข้อความ').fill('สวัสดีทุกคน')
  await s.getByLabel('พิมพ์ข้อความ').press('Enter')
  await expect(s.getByTestId('chat-msg').filter({ hasText: 'สวัสดีทุกคน' })).toBeVisible()

  // ครูเห็นชื่อผู้ส่ง (ไม่มีนามสกุล) แล้วตอบ
  const msg = t.getByTestId('chat-msg').filter({ hasText: 'สวัสดีทุกคน' })
  await expect(msg).toContainText('มานี')
  await expect(msg).not.toContainText('มีนา')
  await t.getByLabel('พิมพ์ข้อความ').fill('สวัสดีครับ พรุ่งนี้สอบนะ')
  await t.getByRole('button', { name: 'ส่ง', exact: true }).click()
  // นักเรียนเห็นข้อความครูขึ้นเอง (ไม่ต้องรีเฟรช) พร้อมป้าย "ครู"
  const fromTeacher = s.getByTestId('chat-msg').filter({ hasText: 'พรุ่งนี้สอบนะ' })
  await expect(fromTeacher).toContainText('ครู', { timeout: 10_000 })

  // คำหยาบ → ส่งไม่ได้
  await s.waitForTimeout(3100)
  await s.getByLabel('พิมพ์ข้อความ').fill('เหี้ยจริง')
  await s.getByRole('button', { name: 'ส่ง', exact: true }).click()
  await expect(s.getByRole('alert')).toContainText('ข้อความมีคำไม่สุภาพ')

  // ครูลบ + ห้ามส่ง 1 ชั่วโมง
  t.on('dialog', (d) => void d.accept())
  await msg.getByRole('button', { name: 'ลบข้อความของ มานี' }).click()
  await expect(t.getByText('ข้อความถูกครูลบ')).toBeVisible()
  await t.getByLabel('พิมพ์ข้อความ').fill('ทดสอบห้ามส่ง')
  await t.getByRole('button', { name: 'ส่ง', exact: true }).click()
  await expect(s.getByText('ข้อความถูกครูลบ')).toBeVisible({ timeout: 10_000 })
  await s.waitForTimeout(3100)
  await s.getByLabel('พิมพ์ข้อความ').fill('ขอโทษครับ')
  await s.getByLabel('พิมพ์ข้อความ').press('Enter')
  const again = t.getByTestId('chat-msg').filter({ hasText: 'ขอโทษครับ' })
  await again.getByRole('button', { name: 'ห้าม มานี มีนา ส่งข้อความ' }).or(again.getByRole('button', { name: /^ห้าม มานี/ })).first().click()
  await again.getByRole('button', { name: '1 ชั่วโมง' }).click()
  await expect(t.getByTestId('chat-mutes')).toContainText('มานี', { timeout: 10_000 })
  await expect(s.getByTestId('chat-note')).toContainText('ครูปิดการส่งข้อความของคุณ', { timeout: 10_000 })
  await expect(s.getByLabel('พิมพ์ข้อความ')).toBeDisabled()

  // ปลด → ส่งได้อีก · ปิดแชท (ไม่กวนเทสต์อื่น)
  await t.getByTestId('chat-mutes').getByRole('button', { name: 'ปลด' }).click()
  await expect(s.getByLabel('พิมพ์ข้อความ')).toBeEnabled({ timeout: 10_000 })
  await settings.getByLabel('เปิดแชทห้องนี้').uncheck()
  await expect(t.getByRole('status')).toContainText('ปิดแชทแล้ว')
})
