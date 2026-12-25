import { execFileSync } from 'node:child_process'
import { chromium, expect, test } from '@playwright/test'
import qrcode from 'qrcode-generator'

test('เกมการ์ด: ห้องรอ ครูสแกนการ์ดแล้วนับว่าพร้อม · เปิดกล้องค้างไว้แล้วเริ่มเกม คำตอบข้อแรกยังครบ', async ({ browser }, testInfo) => {
  test.setTimeout(90_000)
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, isMobile: false, hasTouch: false })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  const classId = new URL(t.url()).pathname.split('/').pop()!
  const { id: quizId } = await (await t.request.post('/api/teacher/card-quizzes', { data: { title: 'การ์ดในห้องรอ', questions: [{ q: '1+1', choices: ['2', '3', '4', '5'], answer: 0 }] } })).json()
  const { id: gameId } = await (await t.request.post('/api/teacher/card-games', { data: { quizId, classId } })).json()
  const { students } = (await (await t.request.get(`/api/teacher/classes/${classId}/cards`)).json()) as { students: { id: string; zipgradeId: string }[] }
  const all = students.length

  // มานีพร้อมในเครื่องตัวเอง
  const s = await (await browser.newContext()).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /สวัสดี/ })).toBeVisible()
  await s.goto(`/me/card-game/${gameId}`)
  for (const i of [1, 2, 3, 4, 5]) await s.getByLabel(`กฎข้อ ${i}`).check()
  await s.getByRole('button', { name: 'เข้าใจแล้ว พร้อมเล่น ✓' }).click()

  // จอหน้าห้อง: มี QR เปิดกล้องตั้งแต่ห้องรอ
  await t.goto(`/teacher/card-games/${gameId}`)
  await expect(t.getByTestId('lobby-ready-count')).toContainText(`พร้อมแล้ว 1 / ${all}`)
  await expect(t.getByRole('link', { name: /มือถือครู/ })).toBeVisible()
  await expect(t.getByTestId('lobby-not-ready')).toContainText('ชูการ์ดให้ครูสแกน')

  // กล้องปลอม: การ์ดของ 2 คนที่ไม่มีเครื่อง (หันด้าน A และ B ขึ้น)
  const two = students.filter((x) => x.zipgradeId !== '3').slice(0, 2)
  const svg = (text: string) => {
    const q = qrcode(0, 'L')
    q.addData(text, 'Alphanumeric')
    q.make()
    const n = q.getModuleCount()
    let d = ''
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`
    return `<svg viewBox="0 0 ${n + 4} ${n + 4}" width="230" height="230" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}"/></svg>`
  }
  const img = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false })).newPage()
  await img.setContent(
    `<body style="margin:0;background:#8a8f8c;display:flex;gap:200px;align-items:center;justify-content:center;height:720px">${two
      .map((x, k) => `<div style="transform:rotate(${[0, -90][k]}deg)">${svg(`CC:${x.zipgradeId.toUpperCase()}`)}</div>`)
      .join('')}</body>`,
  )
  // Chrome อ่านไฟล์กล้องปลอมจาก path ภาษาไทยไม่ได้ → ใช้โฟลเดอร์ชั่วคราวของระบบ
  const { tmpdir } = await import('node:os')
  const base = `${tmpdir()}/cc-lobby-${testInfo.workerIndex}-${Date.now()}`
  await img.screenshot({ path: `${base}.png` })
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', `${base}.png`, '-t', '1', '-r', '5', '-pix_fmt', 'yuv420p', `${base}.y4m`])

  const cam = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${base}.y4m`] })
  try {
    const ctx = await cam.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 412, height: 800 }, deviceScaleFactor: 2, permissions: ['camera'] })
    await ctx.addCookies(await t.context().cookies())
    const phone = await ctx.newPage()
    await phone.goto(`/teacher/card-games/${gameId}/scan`)
    await expect(phone.getByTestId('scan-status')).toContainText(`ห้องรอ · พร้อมแล้ว 3/${all}`, { timeout: 30_000 })
    await expect(t.getByTestId('lobby-ready-count')).toContainText(`พร้อมแล้ว 3 / ${all}`, { timeout: 10_000 })
    await expect(t.getByTestId('lobby-split')).toContainText('ในเครื่อง 1 · ใช้การ์ด 2')
    await expect(s.getByTestId('device-ready-count')).toContainText('พร้อมแล้ว 3 คน', { timeout: 10_000 })
    // ยังไม่เริ่ม: ไม่มีปุ่มเฉลย และการสแกนยังไม่ใช่คำตอบ
    await expect(phone.getByRole('button', { name: 'เฉลย' })).toHaveCount(0)
    await testInfo.attach('phone', { body: await phone.screenshot(), contentType: 'image/png' })
    await testInfo.attach('screen', { body: await t.screenshot(), contentType: 'image/png' })

    // กล้องเปิดค้าง → เริ่มเกม: ช่วงนับถอยหลังไม่นับ · พอเริ่มข้อแรกได้คำตอบครบเอง
    await phone.getByRole('button', { name: 'เริ่มเกม ▶' }).click()
    await expect(phone.getByTestId('scan-start-countdown')).toBeVisible()
    await expect(phone.getByTestId('scan-status')).toContainText(`ตอบแล้ว 0/${all}`)
    await phone.waitForTimeout(2500)
    await expect(phone.getByTestId('scan-status')).toContainText(`ตอบแล้ว 0/${all}`)
    await expect(t.getByTestId('game-question')).toBeVisible({ timeout: 15_000 })
    await expect
      .poll(async () => {
        const st = await (await t.request.get(`/api/teacher/card-games/${gameId}`)).json()
        return two.map((x) => st.answers[x.id])
      }, { timeout: 10_000 })
      .toEqual([0, 1])
    await expect(phone.getByTestId('scan-status')).toContainText(`ตอบแล้ว 2/${all}`)
  } finally {
    await cam.close()
    await t.request.delete(`/api/teacher/card-games/${gameId}`)
  }
})
