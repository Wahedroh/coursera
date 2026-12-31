import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect, test, type Page } from '@playwright/test'
import { layoutOf } from '../../src/shared/omr/layout'

const SHOT = process.env.SHOT
const PARTS = { mc: 30, num: 0, work: 4 }
const KEY = 'ABCDE'.repeat(6)

/** ฝนลงบนกระดาษที่พิมพ์จากแอปจริง แล้วถ่ายวางเอียงบนโต๊ะ · marks = [เลขข้อ, วงที่ฝน] */
async function shoot(page: Page, nth: number, deg: number, marks: [number, string][]): Promise<Buffer> {
  const svg = await page.getByTestId('answer-sheet').nth(nth).innerHTML()
  const { groups } = layoutOf(PARTS)!
  const dots = marks.map(([q, label]) => {
    const g = groups.find((x) => x.q === q)!
    const p = g.at[g.labels.indexOf(label)]
    // ข้อ 5–8 ฝนไม่เต็มวง (ครึ่งวง) ต้องอ่านได้เหมือนกัน
    if (q >= 5 && q <= 8) return `<path d="M${p.x} ${p.y - 7}a7 7 0 0 0 0 14z" fill="#4a4a4e"/>`
    return `<circle cx="${p.x + 0.6}" cy="${p.y - 0.5}" r="7" fill="#4a4a4e"/>`
  })
  const desk = await (await page.context().browser()!.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, isMobile: false })).newPage()
  await desk.setContent(`<body style="margin:0;background:#4a3d32;height:1920px;display:grid;place-items:center"><div style="width:960px;height:1358px;background:#f4f1ea;transform:rotate(${deg}deg)">${svg.replace('</svg>', `${dots.join('')}</svg>`)}</div></body>`)
  const png = await desk.screenshot()
  await desk.context().close()
  return png
}
const right = (n: number): [number, string][] => [...KEY].map((c, i) => [i + 1, i < n ? c : c === 'A' ? 'B' : 'A'])

test('สแกนลงคะแนน: ใส่เฉลย → พิมพ์ → ส่องกล้อง → ข้อไม่แน่ใจถามครู → ลงสมุดคะแนน → แก้เฉลยคิดใหม่', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await page.goto('/teacher/login')
  await page.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(page.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const classId = (await page.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).first().getAttribute('href'))!.split('/').at(-1)!
  const { students } = await (await page.request.get(`/api/teacher/classes/${classId}/cards`)).json()
  const today = new Date().toISOString().slice(0, 10)
  const { ids } = await (await page.request.post('/api/teacher/score-items', { data: { title: 'กลางภาคฟิสิกส์', category: 'midterm', maxScore: 40, takenOn: today, classIds: [classId] } })).json()

  // ใส่เฉลย: 30 ข้อ + แสดงวิธีทำ 4 ข้อ ข้อละ 2.5
  await page.goto(`/teacher/score-items/${ids[0]}`)
  await page.getByRole('link', { name: 'สแกนกระดาษคำตอบ' }).click()
  const editor = page.getByTestId('key-editor')
  await editor.getByLabel('จำนวนข้อปรนัย').fill('30')
  await editor.getByLabel('จำนวนข้ออัตนัย').fill('0')
  await editor.getByLabel('จำนวนข้อแสดงวิธีทำ').fill('4')
  await editor.getByLabel('พิมพ์เฉลยรวดเดียว').fill(KEY.slice(0, 29))
  await editor.getByRole('button', { name: 'ใส่ 29 ข้อ' }).click()
  await expect(editor.getByText('ยังไม่มีเฉลยข้อ 30')).toBeVisible()
  await editor.getByRole('group', { name: 'เฉลยข้อ 30', exact: true }).getByRole('button', { name: 'E' }).click()
  for (const q of [31, 32, 33, 34]) await editor.getByLabel(`คะแนนเต็มข้อ ${q}`).fill('2.5')
  await expect(editor.getByText('ฝนวง 0–5 ได้ 0 · 0.5 · 1 · 1.5 · 2 · 2.5')).toHaveCount(4)
  await expect(editor.getByTestId('key-total')).toHaveText('คะแนนในกระดาษรวม 40 · รายการนี้เต็ม 40')
  if (SHOT) await page.screenshot({ path: `${SHOT}-key.png`, fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await editor.getByRole('button', { name: 'บันทึกเฉลย' }).click()
  await expect(page.getByTestId('key-summary')).toContainText('ปรนัย 30 · แสดงวิธีทำ 4 · รวม 40 คะแนน')

  // กระดาษที่พิมพ์ใช้จำนวนข้อเดียวกับเฉลย
  await page.getByRole('link', { name: 'พิมพ์กระดาษคำตอบ' }).click()
  await expect(page.getByTestId('answer-sheet')).toHaveCount(students.length)
  await expect(page.getByLabel('จำนวนข้อแสดงวิธีทำ')).toHaveValue('4')
  await expect(page.getByTestId('answer-sheet').first()).toContainText('กลางภาคฟิสิกส์')
  await expect(page.getByTestId('sheet-exam')).toContainText('หัวกระดาษขึ้นชื่อการสอบ กลางภาคฟิสิกส์')
  const [a, b] = students
  const good = await shoot(page, 0, 4, [...right(28), [31, '5'], [32, '3'], [33, '0'], [34, '4']])
  // ข้อ 2 ฝนสองวง · ข้อ 32 ครูยังไม่ฝนคะแนน
  const unsure = await shoot(page, 1, 178, [...right(30), [2, 'D'], [31, '5'], [33, '5'], [34, '5']])
  await page.getByLabel('จำนวนข้อปรนัย').fill('40')
  await page.getByLabel('จำนวนข้อแสดงวิธีทำ').fill('2')
  await expect(page.getByTestId('answer-sheet').first()).toContainText('42.')
  await expect(page.getByTestId('answer-sheet').first()).not.toContainText('43.')
  const otherSheet = await page.getByTestId('answer-sheet').first().innerHTML()

  const base = join(tmpdir(), `scan-${testInfo.workerIndex}-${Date.now()}`)
  writeFileSync(`${base}.png`, good)
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', `${base}.png`, '-t', '1', '-r', '5', '-pix_fmt', 'yuv420p', `${base}.y4m`])
  const cam = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${base}.y4m`] })
  try {
    const ctx = await cam.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 412, height: 900 }, deviceScaleFactor: 2, permissions: ['camera'] })
    await ctx.addCookies(await page.context().cookies())
    const phone = await ctx.newPage()
    await phone.goto(`/teacher/score-items/${ids[0]}/scan`)
    // เน็ตหลุดตอนลงคะแนน → ไม่หาย กดส่งใหม่ได้
    await phone.route('**/scan/sheets/**', (r) => r.abort())
    await phone.getByRole('link', { name: 'เริ่มสแกน' }).click()
    const result = phone.getByTestId('scan-result')
    await expect(result).toContainText('บันทึกไม่สำเร็จ 1 แผ่น', { timeout: 30_000 })
    await phone.unroute('**/scan/sheets/**')
    await result.getByRole('button', { name: 'ส่งอีกครั้ง' }).click()
    // 28 + 2.5 + 1.5 + 0 + 2 = 34
    await expect(result).toContainText(a.name)
    await expect(result).toContainText('ลงคะแนน 34 / 40')
    await expect(phone.getByTestId('scan-exam')).toHaveText('กลางภาคฟิสิกส์โรงเรียนทดสอบ ชั้น 1')
    await expect(phone.getByTestId('scan-hint')).toContainText('วางแผ่นถัดไปได้เลย')
    if (SHOT) await phone.screenshot({ path: `${SHOT}-camera.png` })

    const photo = phone.getByLabel(/เลือกรูปที่ถ่ายไว้/)
    // แผ่นเดิมซ้ำ: ไม่บันทึกใหม่
    await photo.setInputFiles({ name: 'again.png', mimeType: 'image/png', buffer: good })
    await expect(result).toContainText('สแกนไว้แล้ว')
    await photo.setInputFiles({ name: 'two.png', mimeType: 'image/png', buffer: unsure })
    await expect(result).toContainText(b.name, { timeout: 15_000 })
    await expect(result).toContainText('ยังไม่ลงคะแนน · รอครูดู 2 จุด')
    await expect(phone.getByTestId('scan-count')).toContainText('รอครูดู 1')
    await result.getByRole('button', { name: 'ดูเลย' }).click()
    const ask = phone.getByTestId('scan-review')
    await expect(ask.getByTestId('ask-2')).toContainText('ฝนมากกว่า 1 วง · เห็นรอยที่ B และ D')
    await expect(ask.getByTestId('ask-2').getByRole('img')).toBeVisible()
    await expect(ask.getByTestId('ask-32')).toContainText('ยังไม่ได้ฝนคะแนนครู')
    await expect(ask.getByRole('button', { name: 'เหลืออีก 2 จุดที่ต้องเลือก' })).toBeDisabled()
    await ask.getByTestId('ask-2').getByRole('button', { name: 'B', exact: true }).click()
    await expect(phone.getByTestId('scan-exam')).toBeVisible()
    if (SHOT) await phone.screenshot({ path: `${SHOT}-ask.png` })
    await ask.getByTestId('ask-32').getByRole('button', { name: '1.5', exact: true }).click()
    await ask.getByRole('button', { name: 'ลงคะแนน 39 / 40' }).click()
    await expect(result).toContainText('ลงคะแนน 39 / 40')

    // กระดาษคนละแบบกับเฉลย: ไม่รับ พร้อมบอกเหตุผล
    const desk = await (await page.context().browser()!.newContext({ viewport: { width: 1080, height: 1500 }, deviceScaleFactor: 1, isMobile: false })).newPage()
    await desk.setContent(`<body style="margin:0;background:#4a3d32;height:1500px;display:grid;place-items:center"><div style="width:960px;height:1358px;background:#fff">${otherSheet}</div></body>`)
    await photo.setInputFiles({ name: 'other.png', mimeType: 'image/png', buffer: await desk.screenshot() })
    await expect(phone.getByText('other.png: กระดาษแบบ ปรนัย 40 · แสดงวิธีทำ 2 ไม่ตรงกับเฉลย (ปรนัย 30 · แสดงวิธีทำ 4)')).toBeVisible({ timeout: 15_000 })
    await desk.context().close()

    // ผลทั้งห้อง + เปิดดูรายข้อ
    await phone.getByRole('link', { name: '← ดูผลทั้งห้อง' }).click()
    await expect(phone.getByTestId('scan-list')).toContainText(`ลงคะแนนแล้ว 2/${students.length} คน`)
    if (SHOT) await phone.screenshot({ path: `${SHOT}-list.png`, fullPage: true })
    const row = phone.getByTestId(`scan-row-${a.zipgradeId}`)
    await row.getByRole('button', { name: new RegExp(a.name) }).click()
    await row.getByRole('button', { name: 'ดูและแก้คำตอบทุกข้อ' }).click()
    await expect(row.getByRole('button', { name: /^ลงคะแนน/ })).toHaveCount(0)
    await row.getByRole('button', { name: 'แก้ข้อ 29' }).click()
    await expect(row.getByTestId('fix-one')).toContainText('ข้อ 29 · เฉลย D · ได้ 0/1')
    // แก้แล้วคะแนนใหม่ขึ้นที่ปุ่ม ยังไม่บันทึกจนกว่าจะกด
    await row.getByTestId('fix-one').getByRole('button', { name: 'D', exact: true }).click()
    await expect(row.getByRole('button', { name: 'ลงคะแนน 35 / 40' })).toBeVisible()
    expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    if (SHOT) await phone.screenshot({ path: `${SHOT}-all.png`, fullPage: true })
  } finally {
    await cam.close()
  }

  // ครูแก้คะแนนคนที่สองเอง แล้วแก้เฉลย: คนแรกคิดใหม่ คนที่สองคงเดิม
  await page.goto(`/teacher/score-items/${ids[0]}`)
  await expect(page.getByLabel(`คะแนน ${a.name.replace(/^(นาย|นางสาว|นาง|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.)/, '')}`)).toHaveValue('34')
  await page.request.put(`/api/teacher/score-items/${ids[0]}/scores/${b.id}`, { data: { score: 40, absent: false, note: '' } })
  await page.getByRole('link', { name: 'สแกนกระดาษคำตอบ' }).click()
  await page.getByRole('button', { name: 'แก้เฉลย' }).click()
  await expect(editor.getByLabel('จำนวนข้อปรนัย')).toBeDisabled()
  await editor.getByLabel(/ถูกได้หลายคำตอบ/).check()
  for (const c of ['A', 'B', 'C', 'E']) {
    const btn = editor.getByRole('group', { name: 'เฉลยข้อ 29', exact: true }).getByRole('button', { name: c })
    if ((await btn.getAttribute('aria-pressed')) === 'false') await btn.click()
  }
  await editor.getByRole('button', { name: 'บันทึกเฉลย' }).click()
  await expect(page.getByTestId(`scan-row-${a.zipgradeId}`)).toContainText('✓ 35')
  await expect(page.getByTestId(`scan-row-${b.zipgradeId}`)).toContainText('ในสมุด 40 · กระดาษ 39')
  await page.request.delete(`/api/teacher/score-items/${ids[0]}`)
})
