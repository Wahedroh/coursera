import { expect, test } from '@playwright/test'
import { teacherNav } from './nav'

const SHOT = process.env.BOARD_SHOT
const bkk = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10)

test('ปฏิทินใหญ่: เห็นทุกอย่างย่อในช่องวัน · แตะวัน → รายละเอียด → เพิ่ม/ติ๊กสิ่งที่ต้องทำ · ซ่อนประเภทได้', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1366, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  const today = bkk(Date.now())
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  // วันสอบในวันนี้ (เดือนนี้แน่นอน)
  expect((await t.request.post('/api/teacher/events', { data: { kind: 'exam', title: 'สอบบอร์ด', date: today, period: 'คาบ 2', detail: '', classIds: [cls.id], scoreItem: null } })).ok()).toBe(true)
  if (SHOT) {
    const d = (n: number) => `${today.slice(0, 8)}${String(n).padStart(2, '0')}`
    for (const [date, title] of [[d(3), '🖨️ ปริ้นใบงาน'], [d(9), '📝 เตรียมข้อสอบ'], [d(17), '📊 กรอกคะแนน'], [d(26), 'ประชุมครู']] as const) await t.request.post('/api/teacher/todos', { data: { title, date } })
    for (const [date, kind, title] of [[d(5), 'holiday', 'วันพ่อแห่งชาติ'], [d(10), 'holiday', 'วันรัฐธรรมนูญ'], [d(16), 'activity', 'ทัศนศึกษา'], [d(24), 'exam', 'สอบย่อยบทที่ 3']] as const)
      await t.request.post('/api/teacher/events', { data: { kind, title, date, period: '', detail: '', classIds: [cls.id], scoreItem: null } })
    for (const weekday of [1, 3, 4]) await t.request.post('/api/teacher/timetable', { data: { classId: cls.id, weekday, start: '09:20', end: '11:00' } })
  }

  await teacherNav(t, 'ปฏิทินใหญ่ทั้งเดือน')
  const board = t.getByTestId('calendar-board')
  const cell = t.getByTestId(`board-day-${today}`)
  await expect(cell).toContainText('วันนี้')
  await expect(cell).toContainText(/สอบบอร์ด · ทดสอบ ชั้น 1|สอบ \d+ รายการ/)

  await cell.click()
  const dlg = t.getByRole('dialog')
  await expect(dlg.getByTestId('board-detail')).toContainText('สอบ: สอบบอร์ด · คาบ 2')
  await dlg.getByLabel('เพิ่มสิ่งที่ต้องทำ').fill('ล้างแอร์ห้องแล็บ')
  await dlg.getByRole('button', { name: 'เพิ่ม', exact: true }).click()
  await expect(dlg.getByTestId('board-detail')).toContainText('ล้างแอร์ห้องแล็บ')
  const row = dlg.getByRole('listitem').filter({ hasText: 'ล้างแอร์ห้องแล็บ' })
  await row.getByRole('button', { name: 'ทำแล้ว ✓' }).click()
  await expect(row.getByRole('button', { name: 'ยังไม่เสร็จ' })).toBeVisible()
  await dlg.getByRole('button', { name: 'ปิด' }).click()
  // ช่องวันแน่น: ประเภทที่มีหลายรายการรวมเป็นบรรทัดเดียว แต่ทุกประเภทยังเห็น
  await expect(cell).toContainText(/ล้างแอร์ห้องแล็บ|ต้องทำ \d+ รายการ/)
  await expect(cell).toContainText(/สอบบอร์ด|สอบ \d+ รายการ/)

  // ซ่อนประเภท "สอบ" → หายจากช่องวัน (จำไว้หลังรีเฟรช)
  await board.getByRole('button', { name: 'สอบ', exact: true }).click()
  await expect(cell).not.toContainText(/สอบบอร์ด|สอบ \d+ รายการ/)
  await t.reload()
  await expect(t.getByTestId(`board-day-${today}`)).toContainText(/ล้างแอร์ห้องแล็บ|ต้องทำ \d+ รายการ/)
  await expect(t.getByTestId(`board-day-${today}`)).not.toContainText(/สอบบอร์ด|สอบ \d+ รายการ/)
  await t.getByTestId('calendar-board').getByRole('button', { name: 'สอบ', exact: true }).click()
  await expect(t.getByTestId(`board-day-${today}`)).toContainText(/สอบบอร์ด|สอบ \d+ รายการ/)
  if (SHOT) await t.screenshot({ path: `${SHOT}-board.png`, fullPage: true })

  // เดือนถัดไป → กลับเดือนนี้
  await t.getByRole('button', { name: 'เดือนถัดไป' }).click()
  await expect(t).toHaveURL(/month=\d{4}-\d{2}/)
  await t.getByRole('button', { name: 'เดือนนี้' }).click()
  await expect(t.getByTestId(`board-day-${today}`)).toBeVisible()

  // มือถือ: รายการตามวัน
  await t.setViewportSize({ width: 390, height: 844 })
  await expect(t.getByTestId('board-agenda')).toContainText('ล้างแอร์ห้องแล็บ')
  if (SHOT) await t.screenshot({ path: `${SHOT}-board-mobile.png` })
})
