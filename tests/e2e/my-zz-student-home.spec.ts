import { expect, test, type Page } from '@playwright/test'

const SHOT = process.env.HOME2_SHOT

async function login(s: Page, id = '3', pin = '1357') {
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill(id)
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of pin) await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
}

test('หน้าแรกนักเรียนแบบใหม่: สิ่งที่ต้องทำและเมนูอยู่จอแรก · ไปได้ครบทุกหน้า · ไม่ล้นจอเล็ก', async ({ browser }) => {
  const s = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  // โพล/เกมที่ค้างจากเทสต์อื่นขึ้นเหนือรายการ จึงปิดไว้
  for (const p of ['poll', 'card-games/active', 'makeups']) await s.route(`**/api/student/${p}`, (r) => r.fulfill({ json: p === 'makeups' ? [] : null }))
  const day = 86400_000
  const now = Date.now()
  const iso = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10)
  const work = (id: string, title: string, dueAt: number) => ({ id, title, instructions: '', attachmentKeys: [], dueAt, maxScore: 10, submitMode: 'both', status: 'missing', closed: false, submission: null })
  await s.route('**/api/student/assignments', (r) => r.fulfill({ json: [work('w2', 'ใบงานที่ 5', now + 6 * day), work('w1', 'ใบงานที่ 4 กฎการอนุรักษ์พลังงานกล', now + day)] }))
  await s.route('**/api/student/announcements', (r) =>
    r.fulfill({ json: [{ id: 'n1', title: 'แนวข้อสอบ ฟิสิกส์ ม.4 ครั้งที่ 2 เรื่อง กฎการอนุรักษ์พลังงาน', body: 'ปรนัย 20 ข้อ', pinned: false, createdAt: now, read: false }] }))
  await s.route('**/api/student/announcements/n1/read', (r) => r.fulfill({ json: { ok: true } }))
  await s.route('**/api/student/practice', (r) => r.fulfill({ json: [{ id: 'p', title: 'ชุด 1', count: 3, examMinutes: 10, paper: null, tries: 0, first: null, best: null, unfinished: null }] }))
  await s.route('**/api/student/chat/unread', (r) => r.fulfill({ json: { enabled: true, unread: 3 } }))
  await s.route('**/api/student/home-cards', async (r) => {
    const json = await (await r.fetch()).json()
    const x = { at: null, maxScore: 20, detail: '' }
    json.upcoming = [{ ...x, kind: 'assignment', id: 'w1', title: 'ใบงานที่ 4 กฎการอนุรักษ์พลังงานกล', date: iso(now + day), at: now + day }, { ...x, kind: 'exam', id: 'e1', title: 'สอบกลางภาค', date: iso(now + 5 * day) }, { ...x, kind: 'assignment', id: 'w2', title: 'ใบงานที่ 5', date: iso(now + 6 * day), at: now + 6 * day }]
    await r.fulfill({ json })
  })
  // กรณียากของหัว: ชื่อยาว + ของในมือสองข้าง + สัตว์คู่ใจ
  await s.route('**/api/me', async (r) => {
    const response = await r.fetch()
    const json = await response.json()
    if (json.student) json.student.firstName = 'อับดุลเราะห์มาน'
    await r.fulfill({ response, json })
  })
  await s.route('**/api/student/avatar', async (r) => {
    const json = await (await r.fetch()).json()
    await r.fulfill({ json: { ...json, nickname: 'อัศวินมังกรทอง', isDefault: false, pets: ['dragon-gold'], config: { ...json.config, job: 'knight', hand: 'sword', offhand: 'shield', pet: 'dragon-gold' } } })
  })
  await login(s)

  const todo = s.getByTestId('todo')
  await expect(todo.getByRole('listitem')).toHaveCount(3)
  await expect(todo.getByRole('listitem').first()).toContainText('ส่งพรุ่งนี้')
  await expect(todo.getByRole('link', { name: /ใบงานที่ 4/ })).toHaveAttribute('href', '/me/assignments/w1')
  // ไม่ขึ้นซ้ำในรายการข้างล่าง · สอบครั้งหน้าเป็นการ์ดเด่น
  await expect(s.getByTestId('home-cards').getByText('ใบงานที่ 4')).toHaveCount(0)
  await expect(s.getByTestId('home-cards').getByText('ใบงานที่ 5')).toBeVisible()
  await expect(s.getByTestId('next-exam')).toContainText('สอบอีก 5 วัน')

  // เมนูแถวแรกอยู่เหนือแถบ "งานของฉัน" โดยไม่ต้องเลื่อน
  const menu = s.getByRole('navigation', { name: 'เมนูนักเรียน' })
  const peek = (await s.getByTestId('sheet-peek').boundingBox())!
  const first = (await menu.getByRole('link', { name: 'คะแนนสอบ' }).boundingBox())!
  expect(first.y + first.height).toBeLessThanOrEqual(peek.y)
  const hrefs = await menu.getByRole('link').evaluateAll((xs) => xs.map((x) => x.getAttribute('href')))
  expect(hrefs).toEqual(['/me/scores', '/me/videos', '/me/materials', '/me/calendar', '/me/chat', '/me/fees', '/me/stats', '/me/leave'])
  await expect(s.getByTestId('home-chat')).toContainText('3')
  await expect(s.getByTestId('home-badges')).toHaveAttribute('href', '/me/progress')

  if (SHOT) {
    await s.waitForTimeout(800)
    await s.screenshot({ path: `${SHOT}-1.png` })
    await s.getByTestId('sheet-peek').evaluate((e) => (e.style.display = 'none'))
    await s.screenshot({ path: `${SHOT}-2full.png`, fullPage: true })
    for (const theme of ['glass', 'glass-dark']) {
      await s.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      await s.waitForTimeout(300)
      await s.screenshot({ path: `${SHOT}-3${theme}.png`, fullPage: true })
    }
    await s.evaluate(() => document.documentElement.removeAttribute('data-theme'))
  }
  // จอเล็กสุด: ไม่ล้นข้าง
  await s.setViewportSize({ width: 320, height: 640 })
  expect(await s.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  // ตัวละครกับสัตว์คู่ใจไม่ทับชื่อ และไม่ล้นหัว
  const inkOf = (sel: string) => s.locator(sel).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right } })
  const art = (await s.getByTestId('avatar-stage').locator('img').first().boundingBox())!
  const pet = (await s.getByTestId('home-pet').locator('img').boundingBox())!
  expect((await inkOf('header h1')).right).toBeLessThanOrEqual(art.x + 4)
  expect(pet.x + pet.width).toBeLessThanOrEqual(324)
  if (SHOT) await s.screenshot({ path: `${SHOT}-4small.png`, fullPage: true })

  // ประกาศ: อ่านในแถว → รับทราบ → ย้ายไปรายการที่อ่านแล้ว
  await todo.getByRole('button', { name: /แนวข้อสอบ/ }).click()
  await expect(todo.getByText('ปรนัย 20 ข้อ')).toBeVisible()
  await todo.getByRole('button', { name: 'รับทราบ' }).click()
  await expect(todo.getByText(/แนวข้อสอบ/)).toHaveCount(0)
  await expect(s.getByRole('region', { name: 'ประกาศที่อ่านแล้ว' })).toContainText('แนวข้อสอบ')
})

test('หน้าแรกนักเรียน: ไม่มีอะไรค้าง → บอกชัด · ห้องไม่มีแชท ช่องนั้นเป็น “ไข่และแต้ม”', async ({ browser }) => {
  const s = await (await browser.newContext()).newPage()
  for (const p of ['assignments', 'announcements', 'practice', 'fees']) await s.route(`**/api/student/${p}`, (r) => r.fulfill({ json: [] }))
  // นัดสอบของวันนี้ที่ spec อื่นสร้างไว้ ไม่นับ
  await s.route('**/api/student/home-cards', async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, json: { ...(await res.json()), upcoming: [], remedials: [] } })
  })
  await s.route('**/api/student/chat/unread', (r) => r.fulfill({ json: { enabled: false, unread: 0 } }))
  await login(s)
  await expect(s.getByTestId('todo')).toContainText('ไม่มีอะไรค้างแล้ว')
  await expect(s.getByRole('link', { name: 'ไข่และแต้ม' })).toHaveAttribute('href', '/me/progress')
})
