import { expect, test, type Page } from '@playwright/test'

const SHOT = process.env.SHOT
const TITLE = 'คลิปทดสอบผูกหัวข้อ'

test('คลิปย้อนหลังเลือกเรื่องจากแผนการสอน → นักเรียนกดจากเนื้อหาที่เรียนไปดูคลิป', async ({ browser }) => {
  const ctx = () => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1 })
  const t = await (await ctx()).newPage()
  t.setDefaultTimeout(15_000)
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  const schools = (await (await t.request.get('/api/teacher/classes')).json()) as { classes: { id: string; name: string }[] }[]
  const all = schools.flatMap((s) => s.classes)
  const cls = all.find((c) => c.name === 'โรงเรียนทดสอบ ชั้น 1')!
  const other = all.find((c) => c.id !== cls.id)!
  const videosOf = async (id: string) => (await (await t.request.get(`/api/teacher/classes/${id}/videos`)).json()) as { id: string; title: string }[]

  // ยังไม่มีแผน: บอกทางไปใส่แผน
  await t.goto(`/teacher/classes/${cls.id}/videos`)
  await expect(t.getByTestId('clip-topics')).toContainText('ยังไม่มีแผนการสอน')
  const topics = [['การดล', 'โมเมนตัม'], ['การชนยืดหยุ่น', 'โมเมนตัม'], ['การชนไม่ยืดหยุ่น', 'โมเมนตัม'], ['อุณหภูมิ', 'ความร้อน'], ['การถ่ายโอนความร้อน', 'ความร้อน']].map(([title, chapter]) => ({ title, chapter }))
  const plan = await (await t.request.post('/api/teacher/lesson-plans', { data: { name: 'แผนคลิป', topics } })).json()
  try {
    await t.request.put(`/api/teacher/lesson-plans/${plan.id}/classes`, { data: { classIds: [cls.id] } })
    const ids = ((await (await t.request.get('/api/teacher/lesson-plans')).json()) as { id: string; topics: { id: string }[] }[]).find((p) => p.id === plan.id)!.topics.map((x) => x.id)
    for (const [i, date] of ['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'].entries()) await t.request.put(`/api/teacher/classes/${cls.id}/topics/${ids[i]}/done`, { data: { done: true, date } })

    await t.reload()
    const form = t.locator('form').filter({ hasText: '+ เพิ่มคลิป' })
    const pick = form.getByLabel(/^เรื่องในแผนการสอน/)
    await form.getByLabel('ลิงก์ YouTube').fill('https://youtu.be/dQw4w9WgXcQ')
    await expect(pick.locator(`option[value="${ids[1]}"]`)).toHaveText(/^1\.2 การชนยืดหยุ่น \(สอนแล้ว .*15 ธ\.ค\./)
    await pick.selectOption(ids[1])
    // ชื่อคลิปว่างอยู่ → ใช้ชื่อหัวข้อ · เลือกหัวข้อที่สองไม่ทับชื่อ
    await expect(form.getByLabel('ชื่อคลิป')).toHaveValue('โมเมนตัม › การชนยืดหยุ่น')
    await form.getByLabel('ชื่อคลิป').fill(TITLE)
    await pick.selectOption(ids[2])
    await pick.selectOption(ids[0])
    await expect(form.getByLabel('ชื่อคลิป')).toHaveValue(TITLE)
    await form.getByRole('button', { name: 'เอาหัวข้อ โมเมนตัม › การดล ออก' }).click()
    await expect(form.getByTestId('clip-topics').getByRole('listitem')).toHaveCount(2)
    await form.getByRole('checkbox', { name: other.name, exact: true }).first().check()
    await expect(form.getByTestId('clip-topics')).toContainText('ไม่ได้ใช้แผนนี้')
    expect(await t.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    if (SHOT) {
      await form.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await t.screenshot({ path: `${SHOT}-teacher.png` })
    }
    await form.getByRole('checkbox', { name: other.name, exact: true }).first().uncheck()
    await form.getByRole('button', { name: 'เพิ่มคลิป' }).click()
    const mine = t.getByTestId('clip-topic-names')
    await expect(mine).toHaveText('เรื่อง: โมเมนตัม › การชนยืดหยุ่น, โมเมนตัม › การชนไม่ยืดหยุ่น')
    // คลิปที่สองของหัวข้อเดียวกัน ผูกทีหลังด้วยปุ่มแก้
    await t.request.post('/api/teacher/videos', { data: { title: `${TITLE} 2`, description: '', url: 'https://youtu.be/aaaaaaaaaaa', classIds: [cls.id], publishMode: 'now' } })
    await t.reload()
    const second = t.locator('.divide-y > div').filter({ hasText: `${TITLE} 2` })
    await second.getByRole('button', { name: 'แก้', exact: true }).click()
    await second.getByLabel(/^เรื่องในแผนการสอน/).selectOption(ids[2])
    await second.getByLabel(/^เรื่องในแผนการสอน/).selectOption(ids[3])
    await second.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
    await expect(second.getByTestId('clip-topic-names')).toContainText('ความร้อน › อุณหภูมิ')

    // นักเรียน
    const n: Page = await (await ctx()).newPage()
    n.setDefaultTimeout(15_000)
    await n.goto('/')
    await n.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
    await n.getByRole('button', { name: 'ถัดไป' }).click()
    for (const d of '1357') await n.getByRole('button', { name: d, exact: true }).click()
    await n.getByTestId('home-lessons').click()
    const list = n.getByTestId('student-lessons')
    const momentum = list.getByRole('button', { name: /โมเมนตัม/ })
    await expect(momentum).toContainText('มีคลิปย้อนหลัง 2 คลิป')
    await expect(list.getByRole('link', { name: 'ดูคลิปย้อนหลัง' })).toHaveCount(1) // อุณหภูมิ
    await momentum.click()
    await expect(list.getByRole('link')).toHaveCount(4)
    await expect(list.getByRole('link', { name: `${TITLE} 2` })).toHaveCount(1)
    expect(await n.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    if (SHOT) await n.screenshot({ path: `${SHOT}-student.png`, fullPage: true })
    await list.getByRole('link', { name: 'ดูคลิปย้อนหลัง' }).first().click()
    await expect(n.getByTestId('video-title')).toHaveText(TITLE)
    await expect(n.getByText('เรื่อง: โมเมนตัม › การชนยืดหยุ่น, โมเมนตัม › การชนไม่ยืดหยุ่น')).toBeVisible()
    await n.getByRole('link', { name: '← เนื้อหาที่เรียน' }).click()
    await expect(n.getByRole('heading', { name: 'เนื้อหาที่เรียน' })).toBeVisible()
    await n.goto('/me/videos')
    await expect(n.getByText('เรื่อง: โมเมนตัม › การชนยืดหยุ่น, โมเมนตัม › การชนไม่ยืดหยุ่น')).toBeVisible()
  } finally {
    for (const c of [cls, other]) for (const v of await videosOf(c.id)) if (v.title.startsWith(TITLE)) await t.request.delete(`/api/teacher/videos/${v.id}`)
    await t.request.delete(`/api/teacher/lesson-plans/${plan.id}`)
  }
})
