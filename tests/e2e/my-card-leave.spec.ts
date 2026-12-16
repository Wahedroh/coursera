import { expect, test, type Page } from '@playwright/test'

/** จำลองสลับแอป/ปิดจอ: หน้าถูกซ่อน แล้วกลับมา */
async function hideAndReturn(s: Page) {
  for (const state of ['hidden', 'visible'])
    await s.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', { value: v, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
}

test('เกมการ์ด: นักเรียนสลับแอประหว่างเล่น → จบเกมของคนนั้น ตอบต่อไม่ได้ · จอครูขึ้นว่าออกจากเกม · สรุปผลบอกออกกลางเกม', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  const classId = new URL(t.url()).pathname.split('/').pop()!
  const { id: quizId } = await (
    await t.request.post('/api/teacher/card-quizzes', { data: { title: 'ห้ามออก', questions: [{ q: '1+1', choices: ['2', '3'], answer: 0 }, { q: '2+2', choices: ['4', '5'], answer: 0 }] } })
  ).json()
  const { id: gameId } = await (await t.request.post('/api/teacher/card-games', { data: { quizId, classId } })).json()

  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  await s.goto(`/me/card-game/${gameId}`)
  // อ่านกฎ: ระหว่างอ่าน สลับแอปได้ ไม่นับ
  await expect(s.getByTestId('device-rules')).toContainText('สลับแอป')
  await hideAndReturn(s)
  for (const i of [1, 2, 3, 4, 5]) await s.getByLabel(`กฎข้อ ${i}`).check()
  await s.getByRole('button', { name: 'เข้าใจแล้ว พร้อมเล่น ✓' }).click()
  await expect(s.getByTestId('device-lobby')).toBeVisible()
  await expect(s.getByTestId('device-stay-warning')).toBeVisible()
  // ห้องรอ สลับแอปได้ ไม่นับ
  await hideAndReturn(s)
  await expect(s.getByTestId('device-lobby')).toBeVisible()

  await t.goto(`/teacher/card-games/${gameId}`)
  await t.getByRole('button', { name: 'เริ่มเกม ▶' }).click()
  await expect(s.getByTestId('device-start-countdown')).toBeVisible({ timeout: 10_000 })
  // ระหว่างนับถอยหลัง สลับแอปได้ ไม่นับ
  await hideAndReturn(s)
  await expect(s.getByTestId('device-start-countdown')).toBeVisible()
  await t.getByRole('button', { name: 'เริ่มเลย ▶' }).click()
  await expect(s.getByTestId('device-q-no')).toHaveText('ข้อ 1 / 2')
  await s.getByRole('button', { name: 'ตอบ A 2' }).click()
  await expect(s.getByTestId('device-status')).toContainText('เลือก A')

  // สลับแอปไปหาคำตอบ → กลับมา: จบเกมของฉันแล้ว ไม่มีปุ่มตอบ
  await hideAndReturn(s)
  await expect(s.getByTestId('device-left')).toContainText('รอเพื่อนเล่นให้จบเกม')
  await expect(s.getByRole('button', { name: /^ตอบ / })).toHaveCount(0)
  await s.reload()
  await expect(s.getByTestId('device-left')).toBeVisible()
  await expect(s.getByTestId('device-stay-warning')).toHaveCount(0)

  await expect(t.getByTestId('left-count')).toContainText('ออกจากเกม 1', { timeout: 10_000 })
  // เผลอออก → อุทธรณ์ → ครูให้กลับเข้าเกม → ตอบต่อได้
  await s.getByLabel('เหตุผลที่ออกจากเกม').fill('จอดับเอง')
  await s.getByRole('button', { name: 'ขอกลับเข้าเกม' }).click()
  await expect(s.getByTestId('device-appeal')).toContainText('รอครูอนุมัติ')
  await expect(t.getByTestId('appeals')).toContainText('จอดับเอง', { timeout: 10_000 })
  await t.getByTestId('appeals').getByRole('button', { name: /^ให้กลับเข้าเกม/ }).click()
  await expect(t.getByTestId('appeals')).toHaveCount(0)
  await expect(s.getByRole('button', { name: 'ตอบ A 2' })).toBeVisible({ timeout: 10_000 })
  await expect(s.getByTestId('device-stay-warning')).toBeVisible()
  // ออกอีกครั้ง → ขอกลับ → ครูไม่อนุมัติ
  await hideAndReturn(s)
  await expect(s.getByTestId('device-left')).toBeVisible()
  await s.getByRole('button', { name: 'ขอกลับเข้าเกม' }).click()
  await expect(t.getByTestId('appeals')).toBeVisible({ timeout: 10_000 })
  await t.getByTestId('appeals').getByRole('button', { name: /^ไม่อนุมัติ/ }).click()
  await expect(s.getByTestId('device-appeal')).toContainText('ครูไม่อนุมัติ', { timeout: 10_000 })
  await expect(t.getByTestId('left-count')).toContainText('ออกจากเกม 1', { timeout: 10_000 })
  await t.getByRole('button', { name: 'จบเกม' }).click()
  await t.getByRole('dialog', { name: 'จบเกม' }).getByRole('button', { name: 'จบเกม' }).click()
  await expect(t.getByTestId('game-results')).toContainText('ออกกลางเกม')
  await expect(s.getByTestId('device-summary')).toContainText('ถูก 1 / 2 ข้อ', { timeout: 10_000 })
  await expect(s.getByTestId('device-summary-left')).toBeVisible()
})
