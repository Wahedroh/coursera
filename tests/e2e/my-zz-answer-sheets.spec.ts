import { expect, test } from '@playwright/test'
import { classMenu } from './nav'
import { expectExactA4, sheetPdfPages } from './sheetPdf'

const SHOT = process.env.SHOT

test('กระดาษคำตอบรายคน: ทั้งห้อง คนละแผ่น · เลือกส่วนและจำนวนข้อ · เกินหน้าพิมพ์ไม่ได้ · รายคน', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, isMobile: false, deviceScaleFactor: 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await classMenu(t, 'กระดาษคำตอบ')

  const sheets = t.getByTestId('answer-sheet')
  const print = t.getByRole('button', { name: /^สร้าง PDF เพื่อพิมพ์/ })
  const field = (name: string) => t.getByLabel(`จำนวนข้อ${name}`)
  await expect(sheets.first()).toBeVisible()
  const options = (await t.getByLabel('พิมพ์ของใคร').locator('option').allTextContents()).slice(0, -1)
  const n = options.length - 1
  expect(n).toBeGreaterThan(1)
  await expect(sheets).toHaveCount(n)
  await expect(print).toHaveText(`สร้าง PDF เพื่อพิมพ์ ${n} แผ่น`)
  // ชื่อตรงคนตามลำดับเลขที่ และมีรหัส
  for (let i = 0; i < n; i++) {
    const [no, name] = options[i + 1].split(/\. (.*)/)
    await expect(sheets.nth(i)).toContainText(name)
    await expect(sheets.nth(i)).toContainText(`เลขที่ ${no} · รหัส `)
  }
  await expect(sheets.first()).toContainText('47.')
  if (SHOT) await t.screenshot({ path: `${SHOT}-mixed.png` })

  // PDF: คนละหน้า A4 พอดี มุมดำครบ · เปลี่ยนจำนวนข้อแล้วไฟล์เดิมหายไป ต้องสร้างใหม่
  const all = await sheetPdfPages(t)
  expect(all.name).toBe('กระดาษคำตอบ โรงเรียนทดสอบ ชั้น 1.pdf')
  expect(all.pages).toHaveLength(n)
  all.pages.forEach(expectExactA4)
  await expect(t.getByText(`✓ PDF ${n} แผ่นพร้อมแล้ว`)).toBeVisible()
  if (SHOT) await t.screenshot({ path: `${SHOT}-ready.png` })
  await field('ปรนัย').fill('30')
  await expect(t.getByRole('link', { name: 'ดาวน์โหลด PDF' })).toHaveCount(0)
  await expect(print).toBeVisible()

  // จำนวนหน้าที่พิมพ์ = จำนวนนักเรียน ทุกแบบ
  const pages = async () => {
    await t.emulateMedia({ media: 'print' })
    const pdf = (await t.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1')
    await t.emulateMedia({ media: 'screen' })
    return pdf.match(/\/Type\s*\/Page[^s]/g)?.length
  }
  for (const [mc, num, work, last] of [['40', '5', '2', 47], ['100', '0', '0', 100], ['0', '15', '0', 15], ['0', '0', '8', 8], ['20', '', '1', 21]] as const) {
    await field('ปรนัย').fill(mc)
    await field('อัตนัย').fill(num)
    await field('แสดงวิธีทำ').fill(work)
    await expect(t.getByRole('alert')).toHaveCount(0)
    const texts = await sheets.first().locator('text').allTextContents()
    expect(texts.some((s) => s === String(last) || s === `${last}.`), `ข้อ ${last}`).toBe(true)
    expect(texts.some((s) => s === String(last + 1) || s === `${last + 1}.`) && last > 9, `ไม่มีข้อ ${last + 1}`).toBe(false)
    expect(await pages()).toBe(n)
  }

  // เกินหน้า · 0 ทุกส่วน · ค่าที่ใช้ไม่ได้
  await field('ปรนัย').fill('80')
  await field('อัตนัย').fill('5')
  await field('แสดงวิธีทำ').fill('2')
  await expect(t.getByRole('alert')).toHaveText('เกิน 1 หน้ากระดาษ · ลดปรนัยเหลือ 70 ข้อ หรือ เอาอัตนัยออก หรือ เอาแสดงวิธีทำออก')
  await expect(print).toBeDisabled()
  await expect(sheets).toHaveCount(0)
  if (SHOT) await t.screenshot({ path: `${SHOT}-over.png` })
  await field('อัตนัย').fill('0')
  await expect(t.getByRole('alert')).toHaveCount(0)
  await field('ปรนัย').fill('')
  await field('แสดงวิธีทำ').fill('0')
  await expect(t.getByRole('alert')).toHaveText('ใส่จำนวนข้ออย่างน้อย 1 ส่วน')
  for (const bad of ['-3', '2.5', '101']) {
    await field('ปรนัย').fill(bad)
    await expect(t.getByRole('alert')).toHaveText('ปรนัยใส่ได้ 0–100 ข้อ')
    await expect(print).toBeDisabled()
  }

  // รายคน
  await field('ปรนัย').fill('40')
  await t.getByLabel('พิมพ์ของใคร').selectOption({ index: 2 })
  await expect(sheets).toHaveCount(1)
  await expect(sheets).toContainText(options[2].split(/\. (.*)/)[1])
  expect(await pages()).toBe(1)
  const one = await sheetPdfPages(t)
  expect(one.pages).toHaveLength(1)
  expectExactA4(one.pages[0])

  // เฉพาะแผ่นสำรอง 2 ชุด: เขียนชื่อเอง ชุดสลับกัน
  await t.getByLabel('พิมพ์ของใคร').selectOption('none')
  await expect(sheets).toHaveCount(0)
  await expect(print).toBeDisabled()
  await t.getByLabel('จำนวนแผ่นสำรอง').fill('3')
  await t.getByLabel('จำนวนชุดข้อสอบ').selectOption('2')
  await expect(sheets).toHaveCount(3)
  for (const [i, set] of ['A', 'B', 'A'].entries()) expect((await sheets.nth(i).locator('text').allTextContents()).join(' ')).toMatch(new RegExp(`ชื่อ–สกุล ห้อง เลขที่ ชุด ${set} `))
  const spare = await sheetPdfPages(t)
  expect(spare.name).toBe('กระดาษคำตอบ โรงเรียนทดสอบ ชั้น 1 แผ่นสำรอง.pdf')
  spare.pages.forEach(expectExactA4)
  await t.getByLabel('จำนวนแผ่นสำรอง').fill('51')
  await expect(t.getByRole('alert')).toHaveText('แผ่นสำรองใส่ได้ 0–50 แผ่น')
})

test('กระดาษคำตอบรายคน: รหัสที่ QR เก็บไม่ได้ · ชื่อยาว · ห้องว่าง · จอมือถือไม่ล้น', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const cls = { id: 'x', name: 'โรงเรียนชื่อยาวมากสำหรับทดสอบการแสดงผล ชั้น ม.5/7' }
  let students = [
    { id: 'a', no: 1, zipgradeId: '137', name: 'ชื่อยาวมากเป็นพิเศษเพื่อทดสอบหัวกระดาษ นามสกุลก็ยาวมากเช่นเดียวกันจนเกือบสุดบรรทัด' },
    { id: 'b', no: 2, zipgradeId: 'a_1', name: 'รหัสแปลก ทดสอบ' },
  ]
  await t.route('**/api/teacher/classes/x/cards', (r) => r.fulfill({ json: { class: cls, students } }))
  await t.goto('/teacher/classes/x/answer-sheets')
  await expect(t.getByTestId('answer-sheet')).toHaveCount(1)
  await expect(t.getByText('พิมพ์ไม่ได้เพราะรหัสมีอักขระที่ QR เก็บไม่ได้: รหัสแปลก ทดสอบ (a_1)')).toBeVisible()
  // ชื่อและรายละเอียดไม่ชน QR (เริ่มที่ 632 จาก 794)
  const right = await t.getByTestId('answer-sheet').evaluate((el) => {
    const svg = el.querySelector('svg')!.getBoundingClientRect()
    return Math.max(...[...el.querySelectorAll('text')].slice(0, 3).map((x) => ((x.getBoundingClientRect().right - svg.left) / svg.width) * 794))
  })
  expect(right).toBeLessThan(625)
  // พิมพ์จากรายการสอบชื่อยาวมาก: ไม่ชน QR และไม่ทับจุดดำกลางขอบบน (x 433–447, y ถึง 50.5)
  await t.goto(`/teacher/classes/x/answer-sheets?exam=${encodeURIComponent('สอบกลางภาคเรียนที่ 2 ปีการศึกษา 2569 รายวิชาฟิสิกส์เพิ่มเติม เรื่องคลื่นกลและเสียง ที่นี่ '.repeat(2))}`)
  const head = await t.getByTestId('answer-sheet').evaluate((el) => {
    const svg = el.querySelector('svg')!.getBoundingClientRect()
    const k = 794 / svg.width
    return [...el.querySelectorAll('text')].slice(0, 4).map((x) => ((r) => ({ left: (r.left - svg.left) * k, right: (r.right - svg.left) * k, top: (r.top - svg.top) * k }))(x.getBoundingClientRect()))
  })
  for (const h of head) {
    expect(h.right).toBeLessThan(625)
    expect(h.right < 425 || h.top > 51).toBe(true)
  }
  await t.goto('/teacher/classes/x/answer-sheets')
  await expect(t.getByTestId('answer-sheet')).toHaveCount(1)
  expect(await t.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  if (SHOT) await t.screenshot({ path: `${SHOT}-phone.png` })
  // เลื่อนดูขอบซ้ายของกระดาษได้ (ไม่โดนตัดตอนจัดกลาง)
  expect(await t.getByTestId('answer-sheet').evaluate((e) => e.getBoundingClientRect().left)).toBeGreaterThanOrEqual(0)

  // QR ที่พิมพ์อ่านออกจริง · หน้าทดลองบอกว่าให้ไปสแกนที่หน้าคะแนนสอบ
  const svg = await t.getByTestId('answer-sheet').innerHTML()
  const desk = await (await browser.newContext({ viewport: { width: 1080, height: 1500 }, deviceScaleFactor: 1, isMobile: false })).newPage()
  await desk.setContent(`<body style="margin:0;background:#4a3d32;height:1500px;display:grid;place-items:center"><div style="width:960px;height:1358px;background:#fff;transform:rotate(3deg)">${svg}</div></body>`)
  const photo = await desk.screenshot()
  await t.goto('/teacher/scan-lab/scan')
  await t.getByLabel(/เลือกรูปที่ถ่ายไว้/).setInputFiles({ name: 'student.png', mimeType: 'image/png', buffer: photo })
  await expect(t.getByText('student.png: กระดาษของนักเรียน สแกนลงคะแนนที่หน้า คะแนนสอบ ของห้องนั้น')).toBeVisible({ timeout: 15_000 })
  await t.goto('/teacher/classes/x/answer-sheets')
  await expect(t.getByTestId('answer-sheet')).toHaveCount(1)
  students = []
  await t.reload()
  await expect(t.getByText('ห้องนี้ยังไม่มีนักเรียน')).toBeVisible()
  await expect(t.getByRole('button', { name: /^สร้าง PDF เพื่อพิมพ์/ })).toBeDisabled()
})
