import { expect, test } from '@playwright/test'
import { classMenu } from './nav'

// ห้อง "โรงเรียนทดสอบ ชั้น 1" · มานี (รหัส 3, PIN 1357)
test('ครูอัปโหลดเอกสาร PDF และ Word — นักเรียนเห็นตามหัวข้อและเปิดได้', async ({ browser }) => {
  const teacher = await (await browser.newContext()).newPage()
  await teacher.goto('/teacher/login')
  await teacher.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await teacher.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await teacher.getByRole('link', { name: 'โรงเรียนทดสอบ ชั้น 1', exact: true }).click()
  await classMenu(teacher, 'เอกสารเรียน')
  await expect(teacher.getByRole('heading', { name: 'เอกสารเรียน' })).toBeVisible()

  await teacher.getByLabel(/ไฟล์/).setInputFiles({ name: 'ใบความรู้ เรื่องแรง.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
  await expect(teacher.getByLabel('ชื่อเอกสาร')).toHaveValue('ใบความรู้ เรื่องแรง')
  await teacher.getByLabel(/หัวข้อ/).fill('บทที่ 1')
  await teacher.getByRole('button', { name: 'อัปโหลด' }).click()
  await expect(teacher.getByText(/อัปโหลด "ใบความรู้ เรื่องแรง" แล้ว 1 ห้อง/)).toBeVisible()

  await teacher.getByLabel(/ไฟล์/).setInputFiles({ name: 'แบบฝึก.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004rest') })
  await teacher.getByLabel(/หัวข้อ/).fill('บทที่ 1')
  await teacher.getByRole('button', { name: 'อัปโหลด' }).click()
  await expect(teacher.getByText('แบบฝึก.docx', { exact: false })).toBeVisible()

  await teacher.getByLabel(/ไฟล์/).setInputFiles({ name: 'โปรแกรม.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') })
  await expect(teacher.getByText('รองรับเฉพาะ PDF, Word, PowerPoint หรือรูป')).toBeVisible()
  await expect(teacher.getByRole('button', { name: 'อัปโหลด' })).toBeDisabled()

  const student = await (await browser.newContext()).newPage()
  await student.goto('/')
  await student.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await student.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await student.getByRole('button', { name: d, exact: true }).click()
  await student.getByRole('link', { name: /เอกสารเรียน/ }).click()
  await expect(student.getByRole('heading', { name: 'บทที่ 1' })).toBeVisible()
  // เปิดดูในแอป: มีแถบ "← ย้อนกลับ" ด้านบน · กดแล้วกลับหน้าเดิม
  await student.getByRole('button', { name: /ใบความรู้ เรื่องแรง/ }).click()
  const viewer = student.getByTestId('file-viewer')
  await expect(viewer).toBeVisible()
  // ดาวน์โหลดเป็นไฟล์จริง ชื่อเดิม ไม่เปิดทับแอป
  const [dl] = await Promise.all([student.waitForEvent('download'), viewer.getByRole('link', { name: 'ดาวน์โหลด' }).click()])
  // ตรวจชื่อไทยจากเซิร์ฟเวอร์ (เครื่องทดสอบที่ไม่ใช่ UTF-8 ตั้งชื่อไฟล์ไทยเป็น "download")
  const head = (await student.request.get(dl.url())).headers()
  expect(head['content-type']).toBe('application/pdf')
  expect(head['content-disposition']).toBe(`attachment; filename*=UTF-8''${encodeURIComponent('ใบความรู้ เรื่องแรง.pdf')}`)
  await expect(viewer).toBeVisible()
  await viewer.getByRole('button', { name: 'ย้อนกลับ' }).click()
  await expect(viewer).toHaveCount(0)
  await expect(student.getByRole('heading', { name: 'บทที่ 1' })).toBeVisible()
  // ปัดย้อนกลับของเครื่อง = ปิดหน้าดูไฟล์ ไม่ออกจากหน้าเอกสาร
  await student.getByRole('button', { name: /ใบความรู้ เรื่องแรง/ }).click()
  await expect(viewer).toBeVisible()
  await student.goBack()
  await expect(viewer).toHaveCount(0)
  await expect(student.getByRole('heading', { name: 'บทที่ 1' })).toBeVisible()
  await expect(student.getByRole('button', { name: /แบบฝึก/ })).toBeVisible()

  // เอกสารที่จดในห้อง: แยกแท็บ เรียงตามวันที่สอน
  await teacher.getByRole('tab', { name: /เอกสารที่จดในห้อง/ }).click()
  await expect(teacher.getByText('ยังไม่มีเอกสารที่จดในห้อง')).toBeVisible()
  await expect(teacher.getByRole('radio', { name: /เอกสารที่จดในห้อง/ })).toBeChecked()
  await teacher.getByLabel(/ไฟล์/).setInputFiles({ name: 'จดบนกระดาน.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
  await teacher.getByLabel('ชื่อเอกสาร').fill('จดบนกระดาน')
  await teacher.getByLabel('วันที่สอน').fill('2026-11-10')
  await teacher.getByLabel(/หัวข้อ/).fill('บทที่ 2')
  await teacher.getByRole('button', { name: 'อัปโหลด' }).click()
  await expect(teacher.getByText(/อัปโหลด "จดบนกระดาน" แล้ว 1 ห้อง · เอกสารที่จดในห้อง/)).toBeVisible()
  await expect(teacher.getByRole('heading', { name: /10 พ\.ย\. 69/ })).toBeVisible()
  await teacher.getByRole('tab', { name: /เอกสารเปล่า/ }).click()
  await expect(teacher.getByText('จดบนกระดาน.pdf')).toHaveCount(0)

  await student.reload()
  await expect(student.getByRole('link', { name: /จดบนกระดาน/ })).toHaveCount(0)
  await student.getByRole('tab', { name: /เอกสารที่จดในห้อง\s*\(1\)/ }).click()
  await expect(student.getByRole('heading', { name: /10 พ\.ย\. 69/ })).toBeVisible()
  await expect(student.getByRole('button', { name: /จดบนกระดาน.*บทที่ 2/ })).toBeVisible()
  await expect(student.getByRole('button', { name: /ใบความรู้ เรื่องแรง/ })).toHaveCount(0)
})

test('iPad (แอปบนหน้าจอโฮม): ปุ่มดาวน์โหลดเปิดเมนูแชร์พร้อมไฟล์ ไม่เปิดไฟล์ทับแอป · โหลดไม่สำเร็จกดลองใหม่ได้', async ({ browser }) => {
  const s = await (await browser.newContext()).newPage()
  await s.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' })
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 })
    const w = window as unknown as { shared: string[]; fail: string | null }
    w.shared = []
    w.fail = null
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'share', {
      value: async (d: { files: File[] }) => {
        if (w.fail) throw new DOMException('x', w.fail)
        w.shared.push(`${d.files[0].name} ${d.files[0].type} ${d.files[0].size > 0}`)
      },
    })
  })
  await s.goto('/')
  await s.getByLabel('รหัสนักเรียน (ZipGrade ID)').fill('3')
  await s.getByRole('button', { name: 'ถัดไป' }).click()
  for (const d of '1357') await s.getByRole('button', { name: d, exact: true }).click()
  await s.getByRole('link', { name: /เอกสารเรียน/ }).click()
  const viewer = s.getByTestId('file-viewer')
  const save = viewer.locator('header').getByRole('button', { name: 'ดาวน์โหลด' })
  const shared = () => s.evaluate(() => (window as unknown as { shared: string[] }).shared)
  const url = s.url()

  await s.getByRole('button', { name: /ใบความรู้ เรื่องแรง/ }).click()
  await save.click()
  await expect.poll(shared).toEqual(['ใบความรู้ เรื่องแรง.pdf application/pdf true'])
  // กดยกเลิกในเมนูแชร์ = เงียบ · เปิดเมนูไม่ได้ = บอกให้แตะอีกครั้ง
  await s.evaluate(() => ((window as unknown as { fail: string }).fail = 'AbortError'))
  await save.click()
  await expect(viewer.getByRole('status')).toContainText('บันทึกไปยังไฟล์')
  await s.evaluate(() => ((window as unknown as { fail: string }).fail = 'NotAllowedError'))
  await save.click()
  await expect(viewer.getByRole('status')).toContainText('แตะอีกครั้ง')
  expect(s.url()).toBe(url)
  await viewer.getByRole('button', { name: 'ย้อนกลับ' }).click()

  // Word: เน็ตหลุด → ลองใหม่ → ได้ไฟล์
  await s.evaluate(() => ((window as unknown as { fail: null }).fail = null))
  await s.route('**/api/files/**', (r) => r.abort(), { times: 1 })
  await s.getByRole('button', { name: /แบบฝึก/ }).click()
  await expect(viewer.getByRole('status')).toContainText('โหลดไฟล์ไม่สำเร็จ')
  await viewer.locator('header').getByRole('button', { name: 'ลองใหม่' }).click()
  await save.click()
  await expect.poll(async () => (await shared()).at(-1)).toMatch(/^แบบฝึก\.docx .* true$/)
})
