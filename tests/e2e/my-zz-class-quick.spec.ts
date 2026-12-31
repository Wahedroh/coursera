import { expect, test } from '@playwright/test'

const QUICK = ['ตารางทวงงาน', 'คะแนนสอบ', 'เช็กชื่อ', 'ผังห้อง & แต้ม']
const SHOT = process.env.SHOT

for (const width of [360, 390, 1280])
  test(`หน้าห้องกว้าง ${width}: 4 ปุ่มไอคอนอยู่แถวเดียวกัน · ไม่ซ้ำในเมนูห้อง · เมนูหน้าแรกก็แถวเดียว`, async ({ browser }) => {
    const t = await (await browser.newContext({ viewport: { width, height: 844 }, isMobile: false, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
    await t.goto('/teacher/login')
    await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
    await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    const menuBtn = t.getByRole('button', { name: /^เมนูห้องเรียน/ })
    const menu = t.getByRole('menu', { name: 'เมนูห้องเรียน' })
    const oneRow = async (role: 'link' | 'menuitem', scope: typeof menu) => {
      const boxes = await Promise.all(QUICK.map(async (name) => (await scope.getByRole(role, { name, exact: true }).boundingBox())!))
      for (const b of boxes) {
        expect(b.y).toBe(boxes[0].y)
        expect(b.height).toBeGreaterThanOrEqual(44)
        expect(b.x).toBeGreaterThanOrEqual(0)
        expect(b.x + b.width).toBeLessThanOrEqual(width)
      }
    }
    await menuBtn.click()
    await oneRow('menuitem', menu)
    for (const name of ['งาน', 'สอบ', 'เช็กชื่อ', 'ห้อง']) await expect(menu.getByText(name, { exact: true })).toBeVisible()
    if (SHOT) await t.screenshot({ path: `${SHOT}-home-${width}.png` })
    await t.keyboard.press('Escape')

    await t.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
    const quick = t.getByTestId('class-quick')
    await expect(quick.getByRole('link')).toHaveCount(4)
    await oneRow('link', quick)
    await expect(quick.getByRole('link')).toHaveText(['งาน', 'สอบ', 'เช็กชื่อ', 'ห้อง'])
    if (SHOT) await t.screenshot({ path: `${SHOT}-class-${width}.png` })
    await menuBtn.click()
    await expect(menu.getByRole('menuitem', { name: '+ สร้างงาน', exact: true })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'เช็กชื่อ', exact: true })).toHaveCount(0)
    // แบ่งเป็นหมวด · ทุกเมนูอยู่ในหมวดใดหมวดหนึ่ง
    const groups = { 'ใช้ในคาบ': 5, 'งาน & เอกสาร': 4, 'คะแนน & ผลการเรียน': 5, 'สื่อสาร & จัดการห้อง': 4 }
    for (const [name, n] of Object.entries(groups)) await expect(menu.getByRole('group', { name }).getByRole('menuitem')).toHaveCount(n)
    await expect(menu.getByRole('menuitem')).toHaveCount(18)
    expect(await t.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    if (SHOT) await t.screenshot({ path: `${SHOT}-open-${width}.png`, fullPage: true })
    await t.keyboard.press('Escape')
    await quick.getByRole('link', { name: 'ผังห้อง & แต้ม' }).click()
    await expect(t).toHaveURL(/\/seating$/)
  })
