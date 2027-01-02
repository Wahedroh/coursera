import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { big } from '../fixtures/exif-photos'
import { teacherNav } from './nav'

/** รูปตัวอย่าง (ไม่ใช่ภาพจริง) */
const photo = (t: Page, text: string, w: number, h: number) =>
  t.evaluate(
    ([text, w, h]) => {
      const c = document.createElement('canvas')
      c.width = w as number
      c.height = h as number
      const x = c.getContext('2d')!
      x.fillStyle = '#cfe3f7'
      x.fillRect(0, 0, c.width, c.height)
      x.fillStyle = '#17324d'
      x.font = `bold ${Math.round(c.width / 14)}px sans-serif`
      x.textAlign = 'center'
      x.fillText(text as string, c.width / 2, c.height / 2)
      return c.toDataURL('image/jpeg').split(',')[1]
    },
    [text, w, h] as const,
  )

test('สรุปสอนชดเชย: ชดไม่เกินที่ขาด → แนบหลักฐาน → มา/ลา/ขาด → PDF มีรูปในไฟล์', async ({ browser }) => {
  const shot = process.env.SHOT
  const t = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shot ? 2 : 1 })).newPage()
  // ค้างเมื่อไร ให้บอกว่าขั้นไหน (ไม่รอจนหมดเวลาทั้งเทสต์)
  t.setDefaultTimeout(15_000)
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()
  // ข้อมูลเฉพาะของ spec นี้: พฤหัสฯ 2 สัปดาห์ก่อน ขาด 3 คาบ ชดเมื่อวาน
  const schools = (await (await t.request.get('/api/teacher/classes')).json()) as { schoolId: string; classes: { id: string; name: string }[] }[]
  const school = schools.find((s) => s.classes.some((c) => c.name === 'โรงเรียนทดสอบ ชั้น 1'))!
  const cls = school.classes.find((c) => c.name === 'โรงเรียนทดสอบ ชั้น 1')!
  const ymd = (n: number) => new Date(Date.now() + 7 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
  const missed = ymd(-14)
  const weekday = new Date(`${missed}T00:00:00Z`).getUTCDay() || 7
  const slot = await (await t.request.post('/api/teacher/timetable', { data: { classId: cls.id, weekday, start: '05:00', end: '08:00', validFrom: missed, validTo: missed } })).json()
  await t.request.put(`/api/teacher/timetable/${slot.id}/periods`, { data: { periods: 3 } })
  const closure = await (await t.request.post('/api/teacher/closures', { data: { schoolId: school.schoolId, from: missed, to: missed, reason: 'leave', note: 'ไม่สบาย (ตัวอย่าง)' } })).json()
  const ids: string[] = []
  try {
    const left = ((await (await t.request.get('/api/teacher/makeup-report/missed')).json()) as { closureId: string; classId: string; closed: number }[]).find((m) => m.closureId === closure.id && m.classId === cls.id)!.closed

    await teacherNav(t, 'สรุปสอนชดเชย')
    await t.getByRole('button', { name: '+ เพิ่มคาบสอนชดเชย' }).click()
    const f = t.getByTestId('makeup-form')
    await f.getByLabel('โรงเรียนของคาบชดเชย').selectOption(school.schoolId)
    await f.getByLabel('ชดของวันที่ขาดสอน').selectOption(`${closure.id}|${missed}`)
    await expect(f).toContainText(`เหลือ ${left} คาบ`)
    if (!(await f.getByLabel(`ห้องชดเชย ${cls.name}`).isChecked())) await f.getByLabel(`ห้องชดเชย ${cls.name}`).check()
    await f.getByRole('radio', { name: 'ออนไลน์ (Google Meet)' }).click()
    await f.getByLabel('วันที่สอนชดเชย').fill(ymd(-1))
    await f.getByLabel('เวลาเริ่มสอนชดเชย').fill('10:00')
    await f.getByLabel('เวลาจบสอนชดเชย').fill('23:30')
    await expect(f.getByRole('alert')).toContainText(`ขาดอยู่ ${left} คาบ`)
    await expect(f.getByRole('button', { name: 'บันทึกคาบชดเชย' })).toBeDisabled()
    if (shot) await f.screenshot({ path: `${shot}-form.png` })
    await f.getByLabel('เวลาเริ่มสอนชดเชย').fill('20:30')
    await f.getByLabel('เวลาจบสอนชดเชย').fill('22:30')
    await f.getByRole('button', { name: 'บันทึกคาบชดเชย' }).click()
    await expect(t.getByText(/^บันทึกสอนชดเชยออนไลน์/)).toBeVisible()

    // เช็กชื่อ: ลา 1 คน
    const day = (await (await t.request.post(`/api/teacher/classes/${cls.id}/attendance`, { data: { date: ymd(-1) } })).json()) as { day: { id: string }; records: { studentId: string }[] }
    await t.request.put(`/api/teacher/attendance/${day.day.id}/records/${day.records[0].studentId}`, { data: { status: 'leave' } })
    await t.goto(`/teacher/makeups?month=${ymd(-1).slice(0, 7)}`)
    const item = t.getByTestId('makeup-item').filter({ hasText: 'ไม่สบาย (ตัวอย่าง)' })
    await expect(item).toContainText('หลักฐาน 0/4')
    await expect(item.getByTestId('makeup-attendance')).toContainText(`ลา 1 · ขาด 0 จาก ${day.records.length} คน`)
    if (shot) await t.screenshot({ path: `${shot}-list.png` })
    await item.getByRole('link', { name: /^หลักฐาน/ }).click()

    // แนบหลักฐาน 4 อย่าง
    const url = new URL(t.url()).pathname
    ids.push(url.split('/').pop()!)
    const ev = t.getByTestId('evidence')
    const add = ev.getByRole('button', { name: 'เพิ่ม', exact: true })
    await expect(ev).toContainText('ราว 20:40 น.')
    await expect(ev).toContainText('ราว 22:20 น.')
    if (shot) await t.screenshot({ path: `${shot}-empty.png`, fullPage: true })
    await ev.getByLabel('ลิงก์ Google Meet').fill('https://meet.google.com/abc-defg-hij')
    await add.click()
    await expect(t.getByTestId('evidence-count')).toHaveText('1/4')
    // เพิ่มลิงก์ที่ 2 ได้ (นับเป็นหลักฐานอย่างเดียวเหมือนเดิม)
    await ev.getByLabel('ลิงก์ Google Meet').fill('https://meet.google.com/xyz-uvwx-rst')
    await add.click()
    await expect(ev.getByTestId('links').getByRole('listitem')).toHaveCount(2)
    await expect(t.getByTestId('evidence-count')).toHaveText('1/4')
    for (const [kind, text, w, h] of [['start', 'ตัวอย่าง: แคปหน้าจอ 1', 1200, 750], ['end', 'ตัวอย่าง: แคปหน้าจอ 2', 1200, 750], ['chat', 'ตัวอย่าง: แชตส่งลิงก์', 1200, 900]] as const) {
      const box = t.getByTestId(`evidence-${kind}`)
      await box.locator('input[type=file]').setInputFiles({ name: `${kind}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(await photo(t, text, w, h), 'base64') })
      await expect(box.getByRole('img')).toBeVisible()
    }
    await expect(t.getByTestId('evidence-count')).toHaveText('✓ ครบ')
    if (shot) await t.screenshot({ path: `${shot}-done.png`, fullPage: true })

    // PDF ของคาบนี้: 1 หน้า A4 · มีรูปหน้าเอกสาร + หลักฐาน 3 รูปฝังในไฟล์ · ลิงก์ Meet กดได้
    const images = async (path: string) => {
      const pdf = await PDFDocument.load(readFileSync(path))
      const n = pdf.context.enumerateIndirectObjects().filter(([, o]) => /\/Subtype \/Image/.test(String((o as { dict?: unknown }).dict ?? ''))).length
      return { pages: pdf.getPageCount(), images: n, raw: readFileSync(path).toString('latin1') }
    }
    const make = async (name: string | RegExp, path: string) => {
      await t.getByRole('button', { name }).click()
      const link = t.getByRole('link', { name: 'ดาวน์โหลด PDF' })
      await expect(link).toBeVisible({ timeout: 30_000 })
      // ชื่อไฟล์ไทย: ตรวจที่ลิงก์ (เบราว์เซอร์ในเครื่องที่ไม่มี locale UTF-8 จะตั้งชื่อเป็น download)
      const fileName = await link.getAttribute('download')
      const [d] = await Promise.all([t.waitForEvent('download'), link.click()])
      await d.saveAs(path)
      return { name: fileName, ...(await images(path)) }
    }
    const one = await make('สร้าง PDF', `${shot ?? test.info().outputPath('x')}-one.pdf`)
    expect(one.name).toContain('สอนชดเชย-โรงเรียนทดสอบ ชั้น 1-')
    expect([one.pages, one.images]).toEqual([1, 4])
    expect(one.raw).toContain('https://meet.google.com/abc-defg-hij')
    expect(one.raw).toContain('https://meet.google.com/xyz-uvwx-rst')

    // รายสัปดาห์ (ส.–ศ.) ที่หน้าภาระสอน: ตารางรวมหน้าแรก + คาบละหน้า · เลือกโรงเรียนได้
    await t.getByRole('link', { name: '← สรุปสอนชดเชย' }).click()
    await expect(item).toContainText('✓ หลักฐานครบ')
    await expect(t.getByRole('button', { name: /PDF/ })).toHaveCount(0)
    await t.getByRole('link', { name: /^PDF สรุปรายสัปดาห์/ }).click()
    const box = t.getByTestId('weekly-makeup-pdf')
    // วันอาทิตย์หน้านี้เปิดสัปดาห์ที่เพิ่งจบ แต่เมื่อวาน (เสาร์) อยู่สัปดาห์ใหม่
    if (new Date(`${ymd(0)}T00:00:00Z`).getUTCDay() === 0) await t.getByRole('button', { name: 'สัปดาห์ถัดไป' }).click()
    await expect(box).toContainText('รวม')
    const count = Number(/สอนชด (\d+) ครั้ง/.exec((await box.textContent()) ?? '')![1])
    if (shot) await box.locator('..').screenshot({ path: `${shot}-week.png` })
    const all = await make('PDF สรุปสอนชดเชย', `${shot ?? test.info().outputPath('x')}-week.pdf`)
    expect(all.name).toMatch(/^สรุปสอนชดเชย-\d{4}-\d\d-\d\d-ถึง-\d{4}-\d\d-\d\d\.pdf$/)
    expect(all.pages).toBe(count + 1)
    // เปลี่ยนสัปดาห์ → ไฟล์เดิมใช้ไม่ได้
    await t.getByRole('button', { name: 'สัปดาห์ถัดไป' }).click()
    await expect(t.getByRole('link', { name: 'ดาวน์โหลด PDF' })).toHaveCount(0)

    // ออนไซต์: แนบลิงก์คลิป YouTube ที่สอนวันนั้น → อยู่ใน PDF (กดได้)
    const on = await (await t.request.post('/api/teacher/makeups', { data: { closureId: closure.id, classIds: [cls.id], date: ymd(-1), start: '08:00', end: '09:00', periods: 1, mode: 'onsite', forDate: missed } })).json()
    await t.goto(`/teacher/makeups/${on.ids[0]}`)
    await expect(t.getByTestId('evidence-count')).toHaveText('0/3')
    const clip = ev.getByLabel('ลิงก์ YouTube คลิปที่สอนวันนั้น')
    await clip.fill('https://drive.google.com/x')
    await expect(ev.getByRole('alert')).toContainText('คลิป YouTube')
    await expect(add).toBeDisabled()
    // หลายคลิป: เพิ่มแล้วช่องว่างพร้อมวางลิงก์ถัดไป · คลิปซ้ำเพิ่มไม่ได้ · ลบทีละคลิปได้
    const clips = ev.getByTestId('links').getByRole('listitem')
    for (const [i, url] of ['https://www.youtube.com/live/dQw4w9WgXcQ?si=abc', 'https://youtube.com/shorts/bbbbbbbbbbb', 'https://youtu.be/ccccccccccc?si=x'].entries()) {
      await clip.fill(url)
      await add.click()
      await expect(clips).toHaveCount(i + 1)
      await expect(clip).toHaveValue('')
    }
    await expect(t.getByTestId('evidence-count')).toHaveText('1/3')
    await clip.fill('https://youtu.be/dQw4w9WgXcQ')
    await expect(ev.getByRole('alert')).toContainText('เพิ่มคลิปนี้ไว้แล้ว')
    await expect(add).toBeDisabled()
    await clip.fill('')
    if (shot) await t.screenshot({ path: `${shot}-onsite.png`, fullPage: true })
    t.once('dialog', (d) => void d.accept())
    await ev.getByRole('button', { name: 'ลบคลิป 2' }).click()
    await expect(clips).toHaveCount(2)
    await expect(clips.first().getByRole('link')).toHaveAttribute('href', 'https://youtu.be/dQw4w9WgXcQ')
    // รูปที่โรงเรียน: แปะเวลา + พิกัดลงในรูป (ดักข้อความที่วาดลงรูป)
    const drawn = () => t.evaluate(() => (window as unknown as { drawn: string[] }).drawn.splice(0))
    await t.evaluate(() => {
      const w = window as unknown as { drawn: string[] }
      w.drawn = []
      const fill = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (...a) {
        w.drawn.push(a[0])
        return fill.apply(this, a)
      }
    })
    const startBox = t.getByTestId('evidence-start')
    const endBox = t.getByTestId('evidence-end')
    const snap = async () => {
      const b64 = await photo(t, 'ตัวอย่าง: ในห้องเรียน', 1600, 1200)
      await drawn()
      return { name: 'IMG.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') }
    }
    // ไม่อนุญาตตำแหน่ง → รูปยังแนบได้ มีเวลา และบอกว่าทำไมไม่มีพิกัด
    await t.context().clearPermissions()
    await startBox.getByLabel(/^ถ่าย /).setInputFiles(await snap())
    await expect(startBox.getByRole('alert')).toContainText('ยังไม่ได้อนุญาต')
    await expect(startBox.getByRole('img')).toBeVisible()
    expect(await drawn()).toEqual([expect.stringMatching(/^ถ่ายเมื่อ \d+ .+ 25\d\d \d\d:\d\d น\.$/)])
    // อนุญาตแล้วถ่ายใหม่ → มีพิกัดของเครื่อง
    await t.context().grantPermissions(['geolocation'])
    await t.context().setGeolocation({ latitude: 6.541234, longitude: 101.280123, accuracy: 12 })
    await startBox.getByLabel(/^ถ่าย /).setInputFiles(await snap())
    await expect(startBox.getByRole('alert')).toHaveCount(0)
    await expect(startBox.getByText('ถ่ายใหม่')).toBeVisible()
    expect(await drawn()).toEqual([expect.stringContaining('ถ่ายเมื่อ'), 'พิกัด 6.541234, 101.280123 (±12 ม.)'])
    // เลือกรูปเก่า: ใช้เวลาและพิกัดที่ติดมากับรูป ไม่ใช่ของตอนนี้ · ไม่มีติดมา = ไม่แปะตำแหน่งปัจจุบัน
    await endBox.getByLabel(/^แนบ /).setInputFiles(await snap())
    await expect(endBox.getByRole('alert')).toContainText('ไม่มีพิกัดติดมา')
    expect(await drawn()).toEqual([expect.stringContaining('เวลาของไฟล์')])
    await endBox.getByLabel(/^แนบ /).setInputFiles({ name: 'old.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big, 'base64') })
    await expect(endBox.getByRole('alert')).toHaveCount(0)
    await expect(endBox.getByRole('button', { name: /^ลบ/ })).toBeEnabled()
    expect(await drawn()).toEqual(['ถ่ายเมื่อ 4 ธ.ค. 2569 09:12 น.', 'พิกัด 6.541000, 101.280100'])
    if (shot) await t.screenshot({ path: `${shot}-stamp.png`, fullPage: true })
    const onsite = await make('สร้าง PDF', `${shot ?? test.info().outputPath('x')}-onsite.pdf`)
    expect(onsite.raw).toContain('https://youtu.be/dQw4w9WgXcQ')
    expect(onsite.raw).toContain('https://youtu.be/ccccccccccc')
    expect(onsite.raw).not.toContain('bbbbbbbbbbb')

    // แจ้งเตือน: ตั้งค่าเปิดไว้ก่อน
    await t.goto('/teacher/notifications')
    await t.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    await expect(t.getByTestId('notify-settings')).toContainText('หลักฐานสอนชดเชย')
  } finally {
    // เก็บกวาด
    const rows = (await (await t.request.get('/api/teacher/makeup-report')).json()) as { id: string; missed: { note: string } | null }[]
    for (const id of new Set([...ids, ...rows.filter((r) => r.missed?.note === 'ไม่สบาย (ตัวอย่าง)').map((r) => r.id)])) await t.request.delete(`/api/teacher/makeups/${id}`)
    await t.request.delete(`/api/teacher/closures/${closure.id}`)
    await t.request.delete(`/api/teacher/timetable/${slot.id}`)
  }
})
