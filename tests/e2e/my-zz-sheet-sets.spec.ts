import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect, test, type Page } from '@playwright/test'
import { layoutOf } from '../../src/shared/omr/layout'

const SHOT = process.env.SHOT
test.use({ actionTimeout: 10_000 })
const PARTS = { mc: 10, num: 0, work: 1 }

/** ฝนกระดาษแผ่นที่ nth จากหน้าพิมพ์จริง แล้วถ่ายบนโต๊ะ · hand = ชื่อที่นักเรียนเขียนเอง */
async function shoot(page: Page, nth: number, mc: string, work: string, hand = ''): Promise<Buffer> {
  const svg = await page.getByTestId('answer-sheet').nth(nth).innerHTML()
  const { groups } = layoutOf(PARTS)!
  const marks: [number, string][] = [...[...mc].map((c, i): [number, string] => [i + 1, c]), [11, work]]
  const dots = marks.map(([q, label]) => {
    const g = groups.find((x) => x.q === q)!
    const p = g.at[g.labels.indexOf(label)]
    return `<circle cx="${p.x}" cy="${p.y}" r="7" fill="#4a4a4e"/>`
  })
  const ink = hand ? `<text x="150" y="100" font-size="17" fill="#23408e" font-style="italic">${hand}</text>` : ''
  const desk = await (await page.context().browser()!.newContext({ viewport: { width: 1080, height: 1500 }, deviceScaleFactor: 1, isMobile: false })).newPage()
  await desk.setContent(`<body style="margin:0;background:#4a3d32;height:1500px;display:grid;place-items:center"><div style="width:960px;height:1358px;background:#f4f1ea;transform:rotate(2deg)">${svg.replace('</svg>', `${dots.join('')}${ink}</svg>`)}</div></body>`)
  const png = await desk.screenshot()
  await desk.context().close()
  return png
}

test('ข้อสอบ 2 ชุด + แผ่นสำรอง + เก็บรูป → นักเรียนดูผลรายข้อ', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await page.goto('/teacher/login')
  await page.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(page.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const classId = (await page.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).first().getAttribute('href'))!.split('/').at(-1)!
  const { students } = await (await page.request.get(`/api/teacher/classes/${classId}/cards`)).json()
  const today = new Date().toISOString().slice(0, 10)
  const { ids } = await (await page.request.post('/api/teacher/score-items', { data: { title: 'สอบสองชุด', category: 'quiz', maxScore: 15, takenOn: today, classIds: [classId] } })).json()
  const url = `/teacher/score-items/${ids[0]}/scan`

  // เฉลย 2 ชุด
  await page.goto(url)
  const editor = page.getByTestId('key-editor')
  await editor.getByLabel('จำนวนข้อปรนัย').fill('10')
  await editor.getByLabel('จำนวนข้ออัตนัย').fill('0')
  await editor.getByLabel('จำนวนข้อแสดงวิธีทำ').fill('1')
  await editor.getByLabel('พิมพ์เฉลยรวดเดียว').fill('ABCDEABCDE')
  await editor.getByRole('button', { name: 'ใส่ 10 ข้อ' }).click()
  await editor.getByRole('button', { name: '+ เพิ่มชุด B' }).click()
  await expect(editor.getByText('ชุด B ยังไม่มีเฉลยข้อ 1, 2, 3')).toBeVisible()
  await editor.getByLabel('พิมพ์เฉลยรวดเดียว').fill('EDCBAEDCBA')
  await editor.getByRole('button', { name: 'ใส่ 10 ข้อ' }).click()
  await expect(editor.getByTestId('key-total')).toHaveText('ชุด B คะแนนในกระดาษรวม 15 · รายการนี้เต็ม 15')
  if (SHOT) await page.screenshot({ path: `${SHOT}-sets-key.png`, fullPage: true })
  await editor.getByRole('tab', { name: 'ชุด A' }).click()
  await expect(editor.getByRole('group', { name: 'เฉลยข้อ 1', exact: true }).getByRole('button', { name: 'A' })).toHaveAttribute('aria-pressed', 'true')
  await editor.getByRole('button', { name: 'บันทึกเฉลย' }).click()
  await expect(page.getByTestId('key-summary')).toContainText('รวม 15 คะแนน · 2 ชุด (A B)')

  // พิมพ์: สลับชุดตามเลขที่ + แผ่นสำรอง 2 แผ่น
  await page.getByRole('link', { name: 'พิมพ์กระดาษคำตอบ' }).click()
  const sheets = page.getByTestId('answer-sheet')
  await expect(page.getByLabel('จำนวนชุดข้อสอบ')).toHaveValue('2')
  await page.getByLabel('จำนวนแผ่นสำรอง').fill('2')
  await expect(sheets).toHaveCount(students.length + 2)
  await expect(page.getByText('เลขที่ 1 ชุด A · เลขที่ 2 ชุด B แล้ววนใหม่')).toBeVisible()
  await expect(sheets.nth(students.length)).toContainText('ชื่อ–สกุล')
  if (SHOT) {
    const size = page.viewportSize()!
    await page.setViewportSize({ width: 1280, height: 1000 })
    await page.screenshot({ path: `${SHOT}-sets-print.png` })
    await page.addStyleTag({ content: '.no-print { position: static !important }' })
    await sheets.nth(1).screenshot({ path: `${SHOT}-sets-sheet.png` })
    await sheets.nth(students.length).screenshot({ path: `${SHOT}-sets-spare.png` })
    await page.setViewportSize(size)
  }
  const nth = (no: number) => students.findIndex((s: { no: number }) => s.no === no)
  const me = students.find((s: { zipgradeId: string }) => s.zipgradeId === '3')
  const setOf = (s: { no: number }) => 'AB'[(s.no - 1) % 2]
  const keyOf = { A: 'ABCDEABCDE', B: 'EDCBAEDCBA' } as Record<string, string>
  const other = students.find((s: { id: string; no: number }) => s.id !== me.id && setOf(s) !== setOf(me))
  const third = students.find((s: { id: string }) => s.id !== me.id && s.id !== other.id)
  // ของฉัน: ผิดข้อ 1 · วิธีทำได้ 3 วง
  const mine = await shoot(page, nth(me.no), `C${keyOf[setOf(me)].slice(1)}`, '3')
  const full = await shoot(page, nth(other.no), keyOf[setOf(other)], '5')
  const spare = await shoot(page, students.length + 1, keyOf.B, '4', third.name)

  const base = join(tmpdir(), `sets-${testInfo.workerIndex}-${Date.now()}`)
  writeFileSync(`${base}.png`, mine)
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', `${base}.png`, '-t', '1', '-r', '5', '-pix_fmt', 'yuv420p', `${base}.y4m`])
  const cam = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${base}.y4m`] })
  try {
    const ctx = await cam.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] })
    await ctx.addCookies(await page.context().cookies())
    const phone = await ctx.newPage()
    phone.setDefaultTimeout(10_000)
    await phone.goto(url)
    // เก็บรูปไม่สำเร็จ: คะแนนลงแล้ว กดส่งรูปใหม่ได้
    await phone.route('**/photo', (r) => r.abort())
    await phone.getByRole('link', { name: 'เริ่มสแกน' }).click()
    const result = phone.getByTestId('scan-result')
    await expect(result).toContainText('ลงคะแนน 12 / 15', { timeout: 30_000 })
    await expect(result).toContainText(`ชุด ${setOf(me)}`)
    await expect(result).toContainText('ยังไม่ได้เก็บรูป 1 แผ่น')
    await phone.unroute('**/photo')
    await result.getByRole('button', { name: 'ส่งรูปอีกครั้ง' }).click()
    await expect(result).not.toContainText('ยังไม่ได้เก็บรูป')
    if (SHOT) await phone.screenshot({ path: `${SHOT}-sets-camera.png` })

    const photo = phone.getByLabel(/เลือกรูปที่ถ่ายไว้/)
    await photo.setInputFiles({ name: 'full.png', mimeType: 'image/png', buffer: full })
    await expect(result).toContainText('ลงคะแนน 15 / 15', { timeout: 15_000 })

    // แผ่นสำรอง: เห็นชื่อที่เขียน → เลือกผิดคนก่อน แล้วลบทีหลัง
    await photo.setInputFiles({ name: 'spare.png', mimeType: 'image/png', buffer: spare })
    const owner = phone.getByTestId('sheet-owner')
    await expect(owner.getByRole('img', { name: 'ชื่อที่เขียนบนกระดาษ' })).toBeVisible({ timeout: 15_000 })
    await expect(owner.getByRole('button', { name: 'เลือกชื่อก่อน' })).toBeDisabled()
    await owner.getByLabel('เลือกนักเรียน').selectOption(me.id)
    await expect(owner).toContainText('คนนี้สแกนไว้แล้ว')
    await owner.getByLabel('เลือกนักเรียน').selectOption(third.id)
    await expect(owner).not.toContainText('คนนี้สแกนไว้แล้ว')
    await phone.waitForTimeout(200)
    if (SHOT) await phone.screenshot({ path: `${SHOT}-sets-owner.png` })
    expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await owner.getByRole('button', { name: new RegExp(`^ใช่ ของ .*${third.name}$`) }).click()
    await expect(result).toContainText('ลงคะแนน 14 / 15')
    await expect(result).toContainText('ชุด B')

    // ข้าม = ไม่บันทึกอะไร
    await photo.setInputFiles({ name: 'spare2.png', mimeType: 'image/png', buffer: spare })
    await owner.getByRole('button', { name: 'ข้ามแผ่นนี้' }).click({ timeout: 15_000 })
    await expect(phone.getByTestId('scan-count')).toContainText('สแกนแล้ว 3/')

    // เปิดแอปใหม่: รูปมาจากระบบ · ลบผลของคนที่เลือกผิด
    await expect.poll(async () => (await (await page.request.get(`/api/teacher/score-items/${ids[0]}/scan`)).json()).sheets.filter((s: { photo: string }) => s.photo).length).toBe(3)
    await phone.goto(url)
    const row = phone.getByTestId(`scan-row-${third.zipgradeId}`)
    await row.getByRole('button', { name: new RegExp(third.name) }).click()
    phone.once('dialog', (d) => void d.accept())
    await row.getByRole('button', { name: 'ไม่ใช่แผ่นของคนนี้ (ลบ)' }).click()
    await expect(phone.getByTestId('scan-list')).toContainText(`ลงคะแนนแล้ว 2/${students.length} คน`)
    const mineRow = phone.getByTestId(`scan-row-${me.zipgradeId}`)
    await mineRow.getByRole('button', { name: new RegExp(me.name) }).click()
    await mineRow.getByRole('button', { name: 'ดูรูปกระดาษและแก้คำตอบทุกข้อ' }).click()
    const kept = mineRow.getByAltText(new RegExp(`^กระดาษของ .*${me.name}$`))
    await expect(kept).toHaveAttribute('src', /\/api\/files\/sheet/)
    await expect.poll(() => kept.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(794)
    await mineRow.getByRole('button', { name: new RegExp(me.name) }).click()

    // เปิดให้นักเรียนดู
    const share = phone.getByTestId('scan-share')
    await share.getByRole('radio', { name: /ดูพร้อมเฉลย/ }).check()
    await expect(share).toContainText('นักเรียนจะเห็นเมื่อครูกดเผยแพร่คะแนน')
    if (SHOT) await phone.screenshot({ path: `${SHOT}-sets-item.png`, fullPage: true })
  } finally {
    await cam.close()
  }

  const s = await (await page.context().browser()!.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, baseURL: testInfo.project.use.baseURL })).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  await s.goto('/me/scores')
  await expect(s.getByText('สอบสองชุด')).toHaveCount(0)
  expect((await page.request.put(`/api/teacher/score-items/${ids[0]}/published`, { data: { published: true } })).ok()).toBe(true)
  await s.reload()
  const card = s.locator('a[href$="/paper"]').first()
  await expect(card).toBeVisible()
  if (SHOT) await s.screenshot({ path: `${SHOT}-sets-scores.png` })
  await s.goto(`/me/scores/${ids[0]}/paper`)
  await expect(s.getByTestId('paper-raw')).toHaveText('12/15')
  await expect(s.getByText(`ข้อสอบชุด ${setOf(me)}`)).toBeVisible()
  await expect(s.getByText('ตอบถูก 9 จาก 10 ข้อ')).toBeVisible()
  await expect(s.getByTestId('paper-1')).toContainText(`เฉลย ${keyOf[setOf(me)][0]}`)
  await expect(s.getByTestId('paper-11')).toContainText('3/5 คะแนน')
  expect(await s.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  if (SHOT) await s.screenshot({ path: `${SHOT}-sets-student.png`, fullPage: true })
  await s.getByLabel(/ดูเฉพาะข้อที่เสียคะแนน \(2 ข้อ\)/).check()
  await expect(s.locator('[data-testid^="paper-"]:not([data-testid="paper-raw"])')).toHaveCount(2)
  await s.getByText('ดูรูปกระดาษของฉัน').click()
  const img = s.getByAltText('กระดาษคำตอบของฉัน')
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(794)
  await page.request.delete(`/api/teacher/score-items/${ids[0]}`)
})
