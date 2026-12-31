import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect, test, type Page } from '@playwright/test'
import { layoutOf } from '../../src/shared/omr/layout'
import { trialTask } from '../../src/shared/omr/trial'
import { teacherNav } from './nav'
import { expectExactA4, sheetPdfPages } from './sheetPdf'

/** ฝนตามใบโจทย์ลงบนกระดาษที่พิมพ์จากแอปจริง แล้วถ่ายเป็นภาพวางเอียงบนโต๊ะ */
async function shoot(page: Page, sheet: number, deg: number, wrongFirst = false): Promise<Buffer> {
  await page.goto('/teacher/scan-lab/print')
  const svg = await page.getByTestId('omr-sheet').nth(sheet - 1).innerHTML()
  const t = trialTask(sheet)
  const { groups } = layoutOf(t.parts)!
  let marks = ''
  const put = (kind: string, q: number, col: number, label: string, fill = '#4a4a4e') => {
    const g = groups.find((x) => x.kind === kind && x.q === q && x.col === col)!
    const p = g.at[g.labels.indexOf(label)]
    marks += `<circle cx="${p.x + 0.6}" cy="${p.y - 0.5}" r="7" fill="${fill}"/>`
  }
  const first = t.mc.findIndex((m) => m.do === 'fill')
  t.mc.forEach((m, i) => {
    if (m.do === 'blank') return
    if (m.do === 'double') put('mc', i + 1, 0, m.b)
    if (m.do === 'erase') put('mc', i + 1, 0, m.b, '#f2f2f2')
    put('mc', i + 1, 0, wrongFirst && i === first ? (m.a === 'A' ? 'B' : 'A') : m.a, m.do === 'light' ? '#a8a8a8' : undefined)
  })
  t.num.forEach((s, i) => [...s].forEach((ch, c) => put('num', 41 + i, c, ch)))
  t.work.forEach((s, i) => put('work', 46 + i, 0, s))
  const desk = await (await page.context().browser()!.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, isMobile: false })).newPage()
  await desk.setContent(`<body style="margin:0;background:#4a3d32;height:1920px;display:grid;place-items:center"><div style="width:960px;height:1358px;background:#f4f1ea;transform:rotate(${deg}deg)">${svg.replace('</svg>', `${marks}</svg>`)}</div></body>`)
  const png = await desk.screenshot()
  await desk.context().close()
  return png
}

test('ทดลองสแกนกระดาษ: พิมพ์ → ส่องกล้องอ่านเอง → เลือกรูป → เห็นข้อที่อ่านไม่ตรง → ไม่นับข้อที่คนฝนผิด', async ({ page }, testInfo) => {
  await page.goto('/teacher/login')
  await page.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await teacherNav(page, 'ทดลองสแกนกระดาษ')
  await expect(page.getByRole('heading', { name: 'ทดลองสแกนกระดาษคำตอบ' })).toBeVisible()

  // พิมพ์จริง: กระดาษคำตอบ 10 หน้า · ใบโจทย์ 6 หน้า ไม่มีหน้าว่างเกิน
  for (const [link, id, pages] of [['กระดาษคำตอบ', 'omr-sheet', 10], ['ใบโจทย์ให้ฝน', 'omr-tasks', 6]] as const) {
    await page.goto('/teacher/scan-lab')
    await page.getByRole('link', { name: link }).click()
    await expect(page.getByTestId(id)).toHaveCount(pages)
    for (const s of await page.getByTestId(id).all()) expect(await s.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'ไม่ล้นหน้า').toBe(true)
    await page.emulateMedia({ media: 'print' })
    const pdf = (await page.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1')
    await page.emulateMedia({ media: 'screen' })
    expect(pdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(pages)
    const file = await sheetPdfPages(page)
    expect(file.pages).toHaveLength(pages)
    if (id === 'omr-sheet') file.pages.forEach(expectExactA4)
  }

  // กล้องมือถือครู (ภาพนิ่งของแผ่น 1 เอียง 4°)
  const base = join(tmpdir(), `omr-${testInfo.workerIndex}-${Date.now()}`)
  const { writeFileSync } = await import('node:fs')
  writeFileSync(`${base}.png`, await shoot(page, 1, 4))
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', `${base}.png`, '-t', '1', '-r', '5', '-pix_fmt', 'yuv420p', `${base}.y4m`])
  const photo2 = await shoot(page, 2, 178, true)
  const cam = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${base}.y4m`] })
  try {
    const ctx = await cam.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 412, height: 900 }, permissions: ['camera'] })
    await ctx.addCookies((await page.context().cookies()).map((c) => ({ ...c })))
    const phone = await ctx.newPage()
    const sent: string[] = []
    phone.on('request', (r) => r.method() !== 'GET' && sent.push(r.url()))
    await phone.goto('/teacher/scan-lab/scan')
    await expect(phone.getByTestId('scan-result')).toContainText('แผ่นที่ 1 อ่านแล้ว', { timeout: 30_000 })
    await expect(phone.getByTestId('scan-result')).toContainText('อ่านผิด 0')
    await expect(phone.getByTestId('scan-hint')).toContainText('วางแผ่นถัดไปได้เลย')
    await testInfo.attach('scan', { body: await phone.screenshot(), contentType: 'image/png' })
    // รูปที่ถ่ายไว้ (กลับหัว · จงใจฝนผิด 1 ข้อ) + รูปที่ไม่ใช่กระดาษคำตอบ
    await phone.getByLabel(/เลือกรูปที่ถ่ายไว้/).setInputFiles([
      { name: 'other.png', mimeType: 'image/png', buffer: await phone.screenshot({ clip: { x: 0, y: 0, width: 200, height: 40 } }) },
      { name: 'two.png', mimeType: 'image/png', buffer: photo2 },
    ])
    await expect(phone.getByTestId('scan-result')).toContainText('แผ่นที่ 2 อ่านแล้ว', { timeout: 15_000 })
    await expect(phone.getByTestId('scan-result')).toContainText('อ่านผิด 1')
    await expect(phone.getByText('other.png: ให้เห็นกระดาษทั้งแผ่นและ QR')).toBeVisible()
    expect(sent, 'ไม่ส่งภาพ/ผลขึ้นระบบ').toEqual([])

    await phone.getByRole('link', { name: '← ดูผลทดลอง' }).click()
    await expect(phone.getByTestId('trial-summary')).toContainText('2/10 แผ่น · 94 จุด')
    const two = phone.getByTestId('trial-sheet-2')
    await expect(two).toContainText('อ่านไม่ตรงใบโจทย์')
    await expect(two.getByRole('img').first()).toBeVisible()
    await testInfo.attach('result', { body: await phone.screenshot({ fullPage: true }), contentType: 'image/png' })
    await two.getByText('อ่านไม่ตรงใบโจทย์').locator('../..').getByRole('button', { name: 'คนฝนผิดเอง ไม่นับข้อนี้' }).click()
    await expect(phone.getByTestId('trial-summary')).toContainText('93 จุด')
    await phone.reload()
    await expect(phone.getByTestId('trial-summary')).toContainText('93 จุด')
    await phone.getByRole('button', { name: 'เริ่มใหม่' }).click()
    await phone.getByRole('button', { name: 'ลบผลทั้งหมดในเครื่องนี้' }).click()
    await expect(phone.getByTestId('trial-summary')).toHaveCount(0)
  } finally {
    await cam.close()
  }
})
