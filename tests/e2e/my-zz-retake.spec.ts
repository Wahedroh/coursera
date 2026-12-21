import { expect, test } from '@playwright/test'

const SHOT = process.env.RETAKE_SHOT
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)

test('สอบย้อนหลัง: ครูให้สอบใหม่หลังให้คะแนนแล้ว (แก้เวลาทำ/เพดานได้) → รหัสใหม่ · มีประวัติทุกครั้ง', async ({ browser }) => {
  const t = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('button', { name: /^เมนูห้องเรียน/ })).toBeVisible()

  // รายการสอบที่มานีขาดสอบ → ครูให้สิทธิ์ออนไลน์ → ให้คะแนน (เช่น สอบแล้วได้น้อย/มีปัญหา)
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  const { ids } = await (await t.request.post('/api/teacher/score-items', { data: { title: 'สอบย่อยให้สอบใหม่', category: 'quiz', maxScore: 10, takenOn: today(), makeupDays: 14, classIds: [cls.id] } })).json()
  const sheet = await (await t.request.get(`/api/teacher/score-items/${ids[0]}`)).json()
  const manee = sheet.students.find((r: { zipgradeId: string }) => r.zipgradeId === '3')
  await t.request.put(`/api/teacher/score-items/${ids[0]}/scores/${manee.id}`, { data: { score: null, absent: true, note: '' } })
  const set = await (await t.request.post('/api/teacher/exam-sets', { data: { kind: 'typed', title: 'ชุดให้สอบใหม่', questions: [{ q: 'หนึ่งบวกหนึ่ง', choices: ['สอง', 'สาม'], answer: 0 }] } })).json()
  const now = Date.now()
  const g = await (await t.request.post('/api/teacher/makeup-exams', { data: { scoreItemId: ids[0], studentId: manee.id, mode: 'online', opensAt: now - 60_000, closesAt: now + 3600_000, durationMin: 30, capPct: 100, examSetId: set.id, shuffle: false } })).json()
  expect((await t.request.put(`/api/teacher/makeup-exams/${g.id}/grade`, { data: { score: 2, note: 'เน็ตหลุดกลางคัน' } })).ok()).toBe(true)

  await t.goto(`/teacher/makeup-exams/${g.id}`)
  await expect(t.getByRole('heading', { name: /สอบย่อยให้สอบใหม่/ })).toBeVisible()
  await t.getByRole('button', { name: '🔁 ให้สอบใหม่' }).click()
  const f = t.getByTestId('retake-form')
  await expect(f).toContainText('ครั้งเดิมเก็บไว้เป็นประวัติ')
  await expect(f.getByLabel('ชุดข้อสอบ')).toHaveValue(set.id)
  await f.getByLabel('เวลาทำ (นาที)').fill('45')
  await f.getByLabel('เพดานคะแนน').selectOption('80')
  if (SHOT) await t.screenshot({ path: `${SHOT}-retake-form.png`, fullPage: true })
  await f.getByRole('button', { name: 'ยืนยันให้สอบใหม่' }).click()

  await expect(t.getByRole('status')).toContainText(/ให้สอบใหม่แล้ว · รหัสเริ่มสอบใหม่ \d{6}/)
  const code = (await t.getByRole('status').textContent())!.match(/\d{6}/)![0]
  await expect(t.getByTestId('detail-code')).toContainText(code)
  const newId = new URL(t.url()).pathname.split('/').pop()!
  await expect(t).not.toHaveURL(new RegExp(g.id))
  const hist = t.getByTestId('attempts')
  await expect(hist).toContainText('2 ครั้ง')
  await expect(hist).toContainText('2/10')
  await expect(hist).toContainText('อนุมัติแล้ว')
  await expect(t.getByText(/ออนไลน์ · ชุดให้สอบใหม่ · เพดาน 80%/)).toBeVisible()
  // ครั้งใหม่ยังไม่ได้สอบ → แก้นัดได้ ไม่มีปุ่มให้สอบใหม่ซ้ำ
  await expect(t.getByRole('button', { name: '✏️ แก้ไขนัดสอบ' })).toBeVisible()
  await expect(t.getByRole('button', { name: '🔁 ให้สอบใหม่' })).toHaveCount(0)
  if (SHOT) await t.screenshot({ path: `${SHOT}-retake-done.png`, fullPage: true })

  // หน้าครั้งเดิม: ไม่มีปุ่มให้สอบใหม่ซ้ำ (มีครั้งใหม่แล้ว)
  await hist.getByRole('link').first().click()
  await expect(t.getByTestId('attempts')).toContainText('(หน้านี้)')
  await expect(t.getByRole('button', { name: '🔁 ให้สอบใหม่' })).toHaveCount(0)

  // หน้ารวม: ครั้งใหม่อยู่ใน "อนุมัติแล้ว" พร้อมรหัส
  await t.goto('/teacher/makeup-exams')
  await expect(t.getByRole('region', { name: /อนุมัติแล้ว \/ กำลังสอบ/ }).getByText('สอบย่อยให้สอบใหม่')).toBeVisible()

  // เก็บกวาด: ไม่ให้นัดค้างไปชนกับสเปกอื่นของนักเรียนคนเดียวกัน
  expect((await t.request.put(`/api/teacher/makeup-exams/${newId}/reject`, { data: { note: 'ทดสอบเสร็จ' } })).ok()).toBe(true)
})
