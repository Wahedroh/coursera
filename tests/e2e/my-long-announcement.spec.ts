import { expect, test } from '@playwright/test'

const SHOT = process.env.ANN_SHOT
const TITLE = 'แนวข้อสอบ เรื่องเวกเตอร์'
const LONG = ['ปรนัย 40 ข้อ ABCDE', '', '1) เวกเตอร์ 2 มิติ (11 ข้อ)', '• หา AB = B - A จากพิกัด', '• ขนาด |AB| = √(x² + y²)', '• บวก ลบ คูณสเกลาร์', ...Array.from({ length: 20 }, (_, i) => `• หัวข้อย่อยที่ ${i + 1}`), 'ทบทวนใบงานที่ 2–6 ให้คล่องครับ'].join('\n')

test('ประกาศยาว: ย่อไว้ กด “อ่านเพิ่มเติม” เห็นเต็ม กด “ย่อ” กลับ · ประกาศสั้นไม่มีปุ่ม', async ({ browser }) => {
  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((x: { classes: { id: string; name: string }[] }) => x.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  const ids: string[] = []
  for (const [title, body] of [[TITLE, LONG], ['ประกาศสั้น', 'พกเครื่องคิดเลขมาด้วย']])
    ids.push(...(await (await t.request.post('/api/teacher/announcements', { data: { title, body, pinned: false, expiresOn: null, classIds: [cls.id] } })).json()).ids)
  expect(ids).toHaveLength(2)

  const s = await (await browser.newContext({ viewport: { width: 390, height: 844 }, ...(SHOT ? { deviceScaleFactor: 2 } : {}) })).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  const box = s.getByTestId('todo-announcement').filter({ hasText: TITLE })
  await box.getByRole('button', { name: TITLE }).click()
  const short = s.getByTestId('todo-announcement').filter({ hasText: 'ประกาศสั้น' })
  await short.getByRole('button', { name: /ประกาศสั้น/ }).click()
  await expect(short.getByText('พกเครื่องคิดเลขมาด้วย')).toBeVisible()
  await expect(short.getByRole('button', { name: 'อ่านเพิ่มเติม' })).toHaveCount(0) // ประกาศสั้นไม่มีปุ่ม
  const body = box.getByText('ปรนัย 40 ข้อ')
  await expect(body).toBeVisible()
  const height = () => body.evaluate((e) => e.clientHeight)
  const more = box.getByRole('button', { name: 'อ่านเพิ่มเติม' })
  await expect(more).toHaveCount(1)
  const small = await height()
  expect(small).toBeLessThan(120)
  if (SHOT) await box.screenshot({ path: `${SHOT}-1.png` })
  await more.click()
  expect(await height()).toBeGreaterThan(small * 4)
  if (SHOT) await box.screenshot({ path: `${SHOT}-2.png` })
  await box.getByRole('button', { name: 'ย่อ', exact: true }).click()
  await expect.poll(height).toBe(small)
  await expect(s.getByText(TITLE)).toBeInViewport()

  // หน้าครูก็ย่อเหมือนกัน
  await t.goto(`/teacher/classes/${cls.id}/announcements`)
  await expect(t.getByRole('button', { name: 'อ่านเพิ่มเติม' })).toHaveCount(1)
  for (const id of ids) expect((await t.request.delete(`/api/teacher/announcements/${id}`)).ok()).toBe(true)
})
