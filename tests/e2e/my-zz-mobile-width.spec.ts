import { expect, test } from '@playwright/test'

/** ชื่อยาว ๆ ต้องไม่ดันหน้าให้กว้างเกินจอมือถือ */
test('หน้าครูบนมือถือไม่ล้นจอ แม้ชื่อชุดคำถามยาวมาก', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.goto('/teacher/login')
  await page.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(page.getByLabel('รหัสผ่านครู')).toHaveCount(0)
  const title = 'แบบจำลอง ข้อสอบครั้งที่ 2 เวกเตอร์ในสามมิติ ชั้นมัธยมศึกษาปีที่ 5 ภาคเรียนที่ 2'
  const made = await page.request.post('/api/teacher/card-quizzes', { data: { title, questions: [{ q: '1+1', choices: ['1', '2'], answer: 1 }] } })
  expect(made.ok(), await made.text()).toBe(true)
  const { id } = await made.json()
  const schools = await (await page.request.get('/api/teacher/classes')).json()
  const classId: string | undefined = JSON.stringify(schools).match(/"classes":\[\{"id":"([^"]+)"/)?.[1]
  const paths = ['', '/card-game', '/practice', '/battles', '/library', '/scheduled', '/calendar', '/timetable', '/lessons', '/route', '/companions', '/workload', '/makeup-exams', '/exam-sets', '/leaves', '/notifications', '/watchlist', '/insights', '/storage', '/export', '/import', '/scan-lab', '/assignments/new']
  if (classId) for (const p of ['', '/gradebook', '/scores', '/attendance', '/materials', '/videos', '/announcements', '/fees', '/groups', '/seating', '/at-risk', '/brief', '/analysis', '/report-cards', '/answer-sheets', '/poll', '/faces', '/grades']) paths.push(`/classes/${classId}${p}`)
  const wide: string[] = []
  try {
    for (const p of paths) {
      await page.goto(`/teacher${p}`)
      await expect(page.locator('main h1, main h2').first()).toBeVisible()
      await page.waitForTimeout(250)
      const w = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth))
      if (w > 376) wide.push(`${p.replace(classId ?? '-', ':id') || '/'} กว้าง ${w}`)
      if (p === '/card-game') {
        await expect(page.getByLabel('ชุดคำถาม').locator('option', { hasText: title })).toHaveCount(1)
        await test.info().attach('card-game', { body: await page.screenshot(), contentType: 'image/png' })
      }
    }
  } finally {
    await page.request.delete(`/api/teacher/card-quizzes/${id}`)
    await ctx.close()
  }
  expect(paths.length).toBeGreaterThan(22)
  expect(wide).toEqual([])
})
