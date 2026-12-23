import { expect, test } from '@playwright/test'

const SHOT = process.env.HOME_SHOT

test('หน้าแรกครู: ยังต้องสอนชดเชย → เสี่ยงติด มส/ค่าเอกสาร → การ์ดเทอม อยู่ล่างสุดตามลำดับ', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.route('**/api/teacher/home-insights', (r) =>
    r.fulfill({ json: { atRisk: { attendance: 3, incomplete: 0, zero: 0 }, remedialToReview: 0, leavesPending: 0, fees: { students: 5, baht: 250 } } }))
  await t.route('**/api/teacher/makeups/owed', (r) =>
    r.fulfill({ json: { total: 4, schools: [{ name: 'โรงเรียนทดสอบ', owed: 4, classes: [] }] } }))
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()

  const owed = t.getByTestId('owed-makeup-banner')
  const rows = t.getByTestId('insight-rows')
  const term = t.getByRole('heading', { name: /เทอม \d\/\d{4}/ })
  const today = t.getByRole('heading', { name: 'สรุปวันนี้' })
  for (const l of [owed, rows, term, today]) await expect(l).toBeVisible()
  const top = async (l: typeof owed) => (await l.boundingBox())!.y
  await expect
    .poll(async () => {
      const ys = [await top(today), await top(owed), await top(rows), await top(term)]
      return ys.every((y, i) => i === 0 || y > ys[i - 1])
    })
    .toBe(true)
  if (SHOT) {
    await term.scrollIntoViewIfNeeded()
    await t.screenshot({ path: `${SHOT}.png`, fullPage: true })
  }
})
