import { expect, test } from '@playwright/test'

const SHOT = process.env.PAPER_SHOT
const PAPER_HTML = `<body style="margin:0;font:22px sans-serif;padding:48px;width:900px;background:#fff"><h2 style="text-align:center">ข้อสอบเรื่อง พลังงาน ม.2</h2>${[
  ['ข้อใดเป็นหน่วยของงาน', 'นิวตัน', 'จูล', 'วัตต์', 'เมตร'],
  ['วัตถุมวล 2 kg เคลื่อนที่ด้วยอัตราเร็ว 3 m/s มีพลังงานจลน์เท่าใด', '3 J', '6 J', '9 J', '18 J'],
  ['พลังงานศักย์โน้มถ่วงขึ้นอยู่กับข้อใด', 'ความสูง', 'สี', 'อุณหภูมิ', 'รูปร่าง'],
  ['กำลัง 100 W นาน 10 s ทำงานได้เท่าใด', '10 J', '100 J', '110 J', '1000 J'],
]
  .map(([q, ...c], i) => `<p><b>${i + 1}. ${q}</b></p><p>${c.map((x, k) => `${'กขคง'[k]}. ${x}`).join(' &nbsp;&nbsp;&nbsp; ')}</p>`)
  .join('')}</body>`

test('สนามลองทำแบบไฟล์: ครูอัปโหลดข้อสอบ+เฉลย → นักเรียนตอบ ส่ง เห็นคะแนน เฉลย % ความพร้อม → ครูแก้เฉลย ตรวจใหม่', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  t.on('dialog', (d) => void d.accept())
  await t.setContent(PAPER_HTML)
  const png = await t.screenshot({ clip: { x: 0, y: 0, width: 996, height: 640 } })
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  await t.goto('/teacher/practice')
  await t.getByRole('button', { name: '+ อัปโหลดข้อสอบ (PDF/รูป)' }).click()
  await t.getByLabel('ชื่อชุด').fill('ข้อสอบไฟล์: พลังงาน ม.2')
  await t.getByRole('button', { name: 'บันทึกข้อสอบ' }).click()
  await expect(t.getByRole('alert')).toContainText('เพิ่มไฟล์ข้อสอบก่อน')
  await t.getByLabel('ไฟล์ข้อสอบ').setInputFiles({ name: 'p1.png', mimeType: 'image/png', buffer: png })
  await expect(t.getByAltText('หน้า 1')).toBeVisible()
  await t.getByLabel('จำนวนข้อ').fill('4')
  await t.getByRole('button', { name: 'เฉลยข้อ 1 ข', exact: true }).click()
  await t.getByRole('button', { name: 'บันทึกข้อสอบ' }).click()
  await expect(t.getByRole('alert')).toContainText('ยังไม่ได้ใส่เฉลย 3 ข้อ: ข้อ 2, 3, 4')
  await t.getByLabel('วางเฉลยทั้งชุด').fill('1.ข 2.ค 3.ก 4.ค') // ข้อ 4 ตั้งใจใส่ผิด (ที่ถูกคือ ง)
  await t.getByRole('button', { name: 'ใช้เฉลย 4 ข้อ' }).click()
  await expect(t.getByRole('alert')).toHaveCount(0)
  await t.getByLabel('เวลาทำ (นาที)').fill('20')
  if (SHOT) await t.screenshot({ path: `${SHOT}-1form.png` })
  await t.getByRole('button', { name: 'บันทึกข้อสอบ' }).click()
  await expect(t.getByRole('status')).toContainText('บันทึกแล้ว')
  await expect(t.getByLabel('ชุดข้อสอบ')).toContainText('📄 ข้อสอบไฟล์: พลังงาน ม.2 (4 ข้อ)')
  const sw = t.getByRole('switch', { name: 'เปิดให้ โรงเรียนทดสอบ ชั้น 1' })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'true')

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(SHOT ? { deviceScaleFactor: 2 } : {}) })
  // ไม่ขอใช้กล้องเลย
  await ctx.addInitScript(() => {
    const w = window as unknown as { camAsked: number }
    w.camAsked = 0
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => ((w.camAsked += 1), Promise.reject(new Error('no')))
  })
  const s = await ctx.newPage()
  s.on('dialog', (d) => void d.accept())
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await expect(s.getByRole('heading', { name: /^สวัสดี/ })).toBeVisible()
  await s.goto('/me/practice')
  const set = s.getByTestId('practice-set').filter({ hasText: 'ข้อสอบไฟล์' })
  await expect(set).toContainText('4 ข้อ · ข้อสอบ 1 หน้า')
  await expect(set).toContainText('จับเวลา 20 นาที')
  await set.getByRole('button', { name: 'เริ่มทำ' }).click()
  const img = s.getByAltText('ข้อสอบหน้า 1')
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0)
  await s.getByRole('button', { name: 'ขยาย 100%' }).click()
  await expect(s.getByRole('button', { name: 'ขยาย 150%' })).toBeVisible()
  for (let i = 0; i < 2; i++) await s.getByRole('button', { name: /^ขยาย/ }).click()
  const pick = (n: number, l: string) => s.getByRole('radio', { name: `ข้อ ${n} ตอบ ${l}`, exact: true }).click()
  await pick(1, 'ก')
  await pick(1, 'ข') // เปลี่ยนใจได้
  await pick(2, 'ค')
  if (SHOT) await s.screenshot({ path: `${SHOT}-2run.png` })
  await expect(s.getByRole('button', { name: 'ตอบให้ครบทุกข้อก่อนส่ง' })).toBeDisabled()
  // ออกแล้วกลับมาทำต่อ
  await s.getByRole('link', { name: /^ออก/ }).click()
  await set.getByRole('button', { name: 'ทำต่อ (ตอบแล้ว 2/4)' }).click()
  await expect(s.getByRole('radio', { name: 'ข้อ 1 ตอบ ข' })).toHaveAttribute('aria-checked', 'true')
  await pick(3, 'ข')
  await pick(4, 'ง')
  await s.getByRole('button', { name: 'ส่งคำตอบ' }).click()
  await expect(s.getByTestId('ready')).toContainText('50%')
  await expect(s.getByTestId('ready')).toContainText('เกือบพร้อม')
  await expect(s.getByTestId('practice-result')).toContainText('ถูก 2 ข้อ · ผิด 2 ข้อ')
  const row = s.getByTestId('paper-key').getByRole('row')
  await expect(row.nth(3)).toContainText('3ขก✗ ผิด')
  await s.getByRole('button', { name: 'เปิดดูข้อสอบเทียบเฉลย' }).click()
  await expect(img).toBeVisible()
  expect(await s.evaluate(() => (window as unknown as { camAsked: number }).camAsked)).toBe(0)

  // ครูแก้เฉลยข้อ 4 → ตรวจใหม่
  await t.reload()
  await expect(t.getByTestId('practice-ready')).toContainText('50%')
  await expect(t.getByTestId('practice-item').filter({ hasText: 'ข้อ 4' })).toContainText('เฉลย ค · ตอบ ง (1 คน)')
  await t.getByRole('button', { name: 'แก้ข้อสอบ/เฉลย' }).click()
  await t.getByRole('button', { name: 'เฉลยข้อ 4 ง', exact: true }).click()
  await t.getByRole('button', { name: 'บันทึกข้อสอบ' }).click()
  await expect(t.getByRole('status')).toContainText('ตรวจผลใหม่ให้นักเรียน 1 รอบ')
  await expect(t.getByTestId('practice-ready')).toContainText('75%')
  await t.getByRole('button', { name: /^ลองแล้ว 1\// }).click()
  await expect(t.getByTestId('practice-students')).toContainText('75%')
  if (SHOT) await t.screenshot({ path: `${SHOT}-4teacher.png` })
  await s.reload()
  await expect(s.getByTestId('ready')).toContainText('75%')
  if (SHOT) await s.screenshot({ path: `${SHOT}-3result.png`, fullPage: true })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
})
