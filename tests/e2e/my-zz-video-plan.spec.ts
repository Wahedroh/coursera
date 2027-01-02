import { expect, test, type Browser, type Page } from '@playwright/test'

const SHOT = process.env.SHOT
const iso = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10)

/** ตัวเล่น YouTube จำลอง: 1 วินาทีจริง = 2 วินาทีของคลิป (ยาว 100 วินาที) */
const FAKE_YT = `
window.YT = { Player: class {
  constructor(el, o) {
    const f = document.createElement('iframe'); el.replaceWith(f); this.f = f; this.t = o.playerVars.start || 0; this.s = -1; this.o = o
    window.__yt = this
    setInterval(() => { if (this.s === 1) { this.t += 0.2; if (this.t >= 100) { this.t = 100; this.set(0) } } }, 100)
    setTimeout(() => o.events.onReady({ target: this }), 50)
  }
  set(s) { this.s = s; this.o.events.onStateChange({ data: s, target: this }) }
  getIframe() { return this.f } getDuration() { return 100 } getCurrentTime() { return this.t } getPlayerState() { return this.s }
  playVideo() { this.set(1) } pauseVideo() { this.set(2) } seekTo(v) { this.t = v } setPlaybackRate() {} mute() {} unMute() {} destroy() { this.s = 2; this.f.remove() }
} }
window.onYouTubeIframeAPIReady()`

async function fake(p: Page) {
  p.setDefaultTimeout(10_000)
  await p.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }))
  const thumb = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#14532d"/><text x="160" y="80" fill="#fff" font-size="26" text-anchor="middle" font-family="sans-serif">กฎของนิวตัน</text></svg>`
  await p.route('https://i.ytimg.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: thumb }))
}
async function teacher(browser: Browser) {
  const t = await (await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await fake(t)
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  return t
}
async function student(browser: Browser) {
  const s = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await fake(s)
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  return s
}

test('คลิปของวันที่ขาดเรียน · กำหนดดู · ดูต่อจากที่ค้าง · เตือนคนที่ยังไม่ดู', async ({ browser }) => {
  test.setTimeout(90_000)
  const t = await teacher(browser)
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')!
  // วันเรียนที่ไม่ชนกับเทสต์อื่น
  const day = iso(Date.now() - 5 * 86400_000)
  const due = iso(Date.now() + 86400_000)
  // เช็กชื่อ: มานีขาด คนอื่นมา
  const opened = await t.request.post(`/api/teacher/classes/${cls.id}/attendance`, { data: { date: day } })
  expect(opened.status()).toBe(200)
  const att = await (await t.request.get(`/api/teacher/classes/${cls.id}/attendance?date=${day}`)).json()
  for (const s of att.records as { studentId: string; firstName: string }[]) {
    const r = await t.request.put(`/api/teacher/attendance/${att.day.id}/records/${s.studentId}`, { data: { status: s.firstName === 'มานี' ? 'absent' : 'present' } })
    expect(r.status()).toBe(200)
  }

  await t.goto(`/teacher/classes/${cls.id}/videos`)
  await t.getByLabel('ลิงก์ YouTube').fill('https://youtu.be/dQw4w9WgXcQ')
  await t.getByLabel('ชื่อคลิป').fill('กฎข้อที่ 2 ของนิวตัน')
  const plan = t.getByTestId('clip-plan')
  await plan.getByLabel('เรียนเรื่องนี้วันที่').fill(day)
  await expect(plan.getByRole('radio', { name: 'เฉพาะคนที่ไม่ได้มาเรียนวันนั้น' })).toBeChecked()
  await expect(plan.getByTestId('clip-missed')).toContainText('ไม่ได้มาเรียน 1 คน')
  await plan.getByLabel('ควรดูภายในวันที่').fill(due)
  if (SHOT) await plan.locator('xpath=ancestor::form').screenshot({ path: `${SHOT}-1form.png` })
  await t.getByRole('button', { name: 'เพิ่มคลิป' }).click()
  await expect(t.getByText('เพิ่มคลิปแล้ว 1 ห้อง')).toBeVisible()
  await expect(t.getByText('คนที่ไม่ได้มา ดูแล้ว 0/1')).toBeVisible()

  // นักเรียน: ขึ้นในวันนี้ต้องทำ และในหน้าคลิป
  const s = await student(browser)
  await expect(s.getByTestId('todo').getByRole('link', { name: /กฎข้อที่ 2 ของนิวตัน/ })).toContainText('คลิปวันที่ไม่ได้มาเรียน')
  if (SHOT) await s.screenshot({ path: `${SHOT}-2home.png` })
  await s.goto('/me/videos')
  const card = s.getByRole('link', { name: /กฎข้อที่ 2 ของนิวตัน/ })
  await expect(card).toContainText('วันที่ไม่ได้มาเรียน')
  // เน็ตช้า: แตะเล่นตั้งแต่คลิปยังโหลดไม่เสร็จ → เล่นให้เองเมื่อพร้อม
  await s.route('https://www.youtube.com/iframe_api', async (r) => {
    await new Promise((ok) => setTimeout(ok, 1500))
    await r.fulfill({ contentType: 'text/javascript', body: FAKE_YT })
  })
  await card.click()
  await expect(s.getByTestId('protected-player')).not.toContainText('ดูต่อจาก')
  await s.getByRole('button', { name: 'เล่นคลิป' }).click()
  await expect(s.getByText('กำลังโหลดคลิป… เสร็จแล้วจะเล่นให้เลย')).toBeVisible()
  if (SHOT) await s.screenshot({ path: `${SHOT}-queued.png` })
  await expect(s.getByTestId('watch-reward')).toContainText(/ดูแล้ว 1\d%/, { timeout: 15_000 })
  // ข้ามไปช่วง 30–60 (ไม่นับช่วงที่ข้าม)
  await s.evaluate(() => ((window as unknown as { __yt: { t: number } }).__yt.t = 30))
  await expect(s.getByTestId('watch-reward')).toContainText(/ดูแล้ว 2\d%/, { timeout: 15_000 })
  await s.getByRole('link', { name: '← คลิปทั้งหมด' }).click()

  // เปิดใหม่ (เหมือนวันถัดไป): แถบ % ในรายการ + ดูต่อจากที่ค้าง
  await s.goto('/me/videos')
  await expect(card).toContainText(/ดูแล้ว 2\d% · แตะเพื่อดูต่อ/)
  if (SHOT) await s.screenshot({ path: `${SHOT}-3list.png` })
  await card.click()
  await expect(s.getByTestId('protected-player')).toContainText(/ดูต่อจาก 0:[34]\d/)
  if (SHOT) await s.screenshot({ path: `${SHOT}-4resume.png` })
  await s.getByRole('button', { name: 'เล่นคลิป' }).click()
  await expect.poll(() => s.evaluate(() => (window as unknown as { __yt: { t: number } }).__yt.t)).toBeGreaterThan(36)
  await expect(s.getByTestId('watch-reward')).toContainText(/ดูแล้ว 3\d%/, { timeout: 15_000 })
  // ออกแล้วเข้าใหม่ → เลือกดูตั้งแต่ต้นได้
  await s.reload()
  await s.getByRole('button', { name: 'ดูตั้งแต่ต้น' }).click()
  await expect.poll(() => s.evaluate(() => (window as unknown as { __yt: { t: number } }).__yt.t)).toBeLessThan(20)

  // ครู: เห็นคนที่ขาดอยู่บนสุด กดเตือนได้วันละครั้ง
  await t.reload()
  await t.getByRole('button', { name: /👀 ดูแล้ว/ }).first().click()
  const list = t.getByTestId('video-viewers')
  await expect(list.getByTestId('video-missed')).toContainText('ยังดูไม่ครบ 1 คน')
  await expect(list.getByRole('listitem').first()).toContainText('ขาด')
  await list.getByRole('button', { name: 'เตือนคนที่ยังดูไม่ครบ 1 คน' }).click()
  await expect(list.getByRole('status')).toHaveText('แจ้งเตือนแล้ว 1 คน')
  if (SHOT) await t.screenshot({ path: `${SHOT}-5teacher.png` })
  await list.getByRole('button', { name: 'เตือนคนที่ยังดูไม่ครบ 1 คน' }).click()
  await expect(list.getByRole('status')).toContainText('วันนี้เตือนครบทุกคนแล้ว')

  // แก้: เปลี่ยนเป็นทั้งห้อง
  await t.getByRole('button', { name: 'แก้', exact: true }).first().click()
  const edit = t.getByTestId('clip-plan').first()
  await expect(edit.getByLabel('เรียนเรื่องนี้วันที่')).toHaveValue(day)
  await edit.getByRole('radio', { name: 'ทั้งห้อง' }).check()
  await t.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
  await expect(t.getByRole('button', { name: 'บันทึกการแก้ไข' })).toHaveCount(0)
  const [v] = (await (await t.request.get(`/api/teacher/classes/${cls.id}/videos`)).json()).filter((x: { title: string }) => x.title === 'กฎข้อที่ 2 ของนิวตัน')
  expect(v).toMatchObject({ audience: 'all', taughtOn: day, dueOn: due, missed: { total: 1, done: 0 } })
  expect((await t.request.delete(`/api/teacher/videos/${v.id}`)).status()).toBe(200)
})
