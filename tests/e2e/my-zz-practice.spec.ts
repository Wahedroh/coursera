import { expect, test } from '@playwright/test'
import { teacherNav } from './nav'

const SHOT = process.env.PRACTICE_SHOT
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

// หน้าที่เทสต์ก่อนหน้าเปิดทิ้งไว้ยังดึงข้อมูลต่อเนื่อง ทำให้เครื่องช้าจนการ์ดขึ้นไม่ทัน 5 วินาที → ปิดก่อนเริ่ม
test.beforeEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((c) => c.close()))
})

test('สนามลองทำ: ครูเปิดให้ห้อง → นักเรียนฝึกทีละข้อ ดูเฉลย ทำข้อที่ผิด → ทำแบบสอบจริง → ครูเห็นข้อที่ผิด', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  const { key } = await (await t.request.post('/api/files?kind=quiz', { headers: { 'content-type': 'image/png' }, data: PNG })).json()
  const { id: quizId } = await (
    await t.request.post('/api/teacher/card-quizzes', {
      data: {
        title: 'ลองทำ: พื้นฐานเวกเตอร์',
        questions: [
          { q: 'ถ้า $\\vec{u}=(3,\\,4)$ แล้ว $|\\vec{u}|$ เท่ากับข้อใด', choices: ['$7$', '$5$', '$12$', '$25$'], answer: 1 },
          { q: 'ข้อใดเป็นปริมาณเวกเตอร์', choices: ['มวล', 'ความเร็ว', 'เวลา', 'อุณหภูมิ'], answer: 1 },
          { q: 'จากรูป ข้อใดถูกต้อง', image: key, choices: ['', '', '', ''], answer: 2 },
        ],
      },
    })
  ).json()

  // ครูเปิดให้ห้องทดสอบ
  await teacherNav(t, 'สนามลองทำ')
  await t.getByLabel('ชุดข้อสอบ').selectOption(quizId)
  const sw = t.getByRole('switch', { name: 'เปิดให้ โรงเรียนทดสอบ ชั้น 1' })
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await t.getByLabel('วันเปิด โรงเรียนทดสอบ ชั้น 1').fill('2030-01-07')
  await expect(t.getByTestId('practice-classes')).toContainText('ตั้งเปิด')
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'true')

  // มานี (ZipGrade 3): ฝึกทีละข้อ
  const s = await (await browser.newContext(SHOT ? { deviceScaleFactor: 2 } : {})).newPage()
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  const card = s.getByTestId('practice-card')
  await expect(card).toContainText('ครูเปิดให้ลอง 1 ชุด')
  if (SHOT) {
    await card.scrollIntoViewIfNeeded()
    await s.screenshot({ path: `${SHOT}-1home.png` })
  }
  await card.getByRole('link', { name: 'ลองทำข้อสอบ' }).click()
  await expect(s.getByTestId('practice-set')).toContainText('ชุดใหม่')
  if (SHOT) await s.screenshot({ path: `${SHOT}-2pick.png` })
  await s.getByRole('button', { name: 'เริ่มทำ' }).click()
  await expect(s.getByText('ข้อ 1 จาก 3')).toBeVisible()
  await s.getByRole('button', { name: 'ตอบ ข' }).click()
  await expect(s.getByRole('status')).toContainText('ถูกต้อง')
  if (SHOT) await s.screenshot({ path: `${SHOT}-3run.png` })
  await s.getByRole('button', { name: 'ข้อถัดไป' }).click()
  await s.getByRole('button', { name: 'ตอบ ก' }).click()
  await expect(s.getByRole('status')).toContainText('ยังไม่ถูก')
  await expect(s.getByRole('button', { name: 'ตอบ ข' })).toBeDisabled()
  // ออกกลางคัน → กลับมาทำต่อได้ที่ข้อ 3
  await s.getByRole('link', { name: /^ออก/ }).click()
  await s.getByRole('button', { name: 'ทำต่อ (ตอบแล้ว 2/3)' }).click()
  await expect(s.getByText('ข้อ 3 จาก 3')).toBeVisible()
  const img = s.getByRole('img', { name: 'โจทย์' })
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0)
  await expect(s.getByRole('button', { name: 'ตอบ ค' })).toContainText('C ในรูป')
  await s.getByRole('button', { name: 'ตอบ ค' }).click()
  await s.getByRole('button', { name: 'ดูผล' }).click()
  const result = s.getByTestId('practice-result')
  await expect(result).toContainText('2/3')
  await expect(result).toContainText('+5 EXP')
  if (SHOT) await s.screenshot({ path: `${SHOT}-4result.png`, fullPage: true })
  await s.getByRole('button', { name: 'ดูเฉลย' }).click()
  await expect(s.getByTestId('practice-solution').nth(1)).toContainText('เฉลย ข. ความเร็ว')
  await expect(s.getByTestId('practice-solution').nth(1)).toContainText('เราตอบ ก. มวล')

  // ทำเฉพาะข้อที่ผิด
  await s.getByRole('button', { name: 'ทำเฉพาะข้อที่ผิด (1 ข้อ)' }).click()
  await expect(s.getByText('ข้อ 1 จาก 1')).toBeVisible()
  await s.getByRole('button', { name: 'ตอบ ข' }).click()
  await s.getByRole('button', { name: 'ดูผล' }).click()
  await expect(result).toContainText('1/1')
  await expect(result).toContainText('ถูกหมดเลย')
  await expect(s.getByRole('button', { name: /ทำเฉพาะข้อที่ผิด/ })).toHaveCount(0)

  // เหมือนสอบจริง: ไม่บอกถูก/ผิด · กดตอบแล้วส่งทันที คำตอบสุดท้ายต้องไม่หาย
  await s.getByRole('link', { name: 'กลับไปเลือกชุด' }).click()
  await expect(s.getByTestId('practice-set')).toContainText('ครั้งแรก 2/3 · ดีที่สุด 2/3')
  await s.getByRole('radio', { name: /เหมือนสอบจริง/ }).click()
  await s.getByRole('button', { name: 'ทำอีกครั้ง' }).click()
  for (let i = 1; i <= 3; i++) {
    await s.getByRole('button', { name: new RegExp(`^ไปข้อ ${i} `) }).click()
    await expect(s.getByText(`ข้อ ${i} จาก 3`)).toBeVisible()
    await s.getByRole('button', { name: 'ตอบ ก' }).click()
    await expect(s.getByRole('status')).toHaveCount(0)
  }
  if (SHOT) await s.screenshot({ path: `${SHOT}-5exam.png` })
  await s.getByRole('button', { name: 'ส่งคำตอบ (3/3)' }).click()
  await expect(result).toContainText('ผลรายข้อ')
  await expect(s.getByRole('button', { name: 'ดูเฉลย' })).toBeVisible() // ครบทั้ง 3 ข้อ = คำตอบไม่หาย

  // ครูเห็นข้อที่ผิด (ครั้งแรก) และผลรายคน
  await t.reload()
  await expect(t.getByTestId('practice-item')).toHaveCount(1)
  await expect(t.getByTestId('practice-item')).toContainText('ข้อ 2')
  await expect(t.getByTestId('practice-item')).toContainText('ผิด 1 จาก 1 คน')
  await t.getByRole('button', { name: /^ลองแล้ว 1\// }).click()
  await expect(t.getByTestId('practice-students')).toContainText('2 ครั้ง')
  if (SHOT) await t.screenshot({ path: `${SHOT}-6teacher.png` })

  // ปิด → หน้าแรกนักเรียนไม่มีการ์ด
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await s.goto('/me')
  await expect(s.getByRole('heading', { name: /^สวัสดี/ })).toBeVisible()
  await expect(s.getByTestId('practice-card')).toHaveCount(0)
})
