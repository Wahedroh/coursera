import { expect, test } from '@playwright/test'

test('ตารางทวงงาน: ให้คะแนนรวดคนส่งตรงเวลา (คนสายไม่ถูกเปลี่ยน)', async ({ browser }) => {
  const t = await (await browser.newContext()).newPage()
  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  const schools = await (await t.request.get('/api/teacher/classes')).json()
  const cls = schools.flatMap((s: { classes: { id: string; name: string }[] }) => s.classes).find((c: { name: string }) => c.name === 'โรงเรียนทดสอบ ชั้น 1')
  const { ids } = await (await t.request.post('/api/teacher/assignments', { data: { title: 'ใบงานรวดเดียว', instructions: '', attachmentKeys: [], maxScore: 5, submitMode: 'image', dueAt: Date.now() - 3600_000, classIds: [cls.id] } })).json()
  const gb = await (await t.request.get(`/api/teacher/classes/${cls.id}/gradebook`)).json()
  const [a, b, c] = gb.students
  for (const s of [a, b]) expect((await t.request.put(`/api/teacher/assignments/${ids[0]}/paper/${s.id}`, { data: { score: null, late: false, comment: '' } })).ok()).toBe(true)
  expect((await t.request.put(`/api/teacher/assignments/${ids[0]}/paper/${c.id}`, { data: { score: null, late: true, comment: '' } })).ok()).toBe(true)

  await t.goto(`/teacher/classes/${cls.id}/gradebook`)
  await t.getByRole('button', { name: 'ให้คะแนนคนส่งตรงเวลา ใบงานรวดเดียว' }).click()
  const form = t.getByTestId('bulk-grade')
  await expect(form).toContainText('รอตรวจ 2 คน')
  await expect(form.getByLabel('คะแนนให้ทุกคนที่ส่งตรงเวลา')).toHaveValue('5')
  await form.getByLabel('คะแนนให้ทุกคนที่ส่งตรงเวลา').fill('6')
  await expect(form.getByRole('button', { name: 'ให้ 2 คน' })).toBeDisabled()
  await form.getByLabel('คะแนนให้ทุกคนที่ส่งตรงเวลา').fill('4')
  await form.getByRole('button', { name: 'ให้ 2 คน' }).click()
  await expect(t.getByText('ให้ 4 คะแนน 2 คนที่ส่งตรงเวลา · ใบงานรวดเดียว')).toBeVisible()
  await expect(t.getByRole('button', { name: 'ให้คะแนนคนส่งตรงเวลา ใบงานรวดเดียว' })).toHaveCount(0)
  const after = await (await t.request.get(`/api/teacher/classes/${cls.id}/gradebook`)).json()
  const cell = (id: string) => after.students.find((s: { id: string }) => s.id === id).cells[ids[0]]
  expect(cell(a.id)).toMatchObject({ status: 'graded', score: 4 })
  expect(cell(b.id)).toMatchObject({ status: 'graded', score: 4 })
  expect(cell(c.id)).toMatchObject({ status: 'late', score: null })
})
