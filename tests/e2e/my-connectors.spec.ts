import { expect, test } from '@playwright/test'
import { teacherNav } from './nav'

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'

test('เชื่อมต่อ Claude: ลิงก์ /mcp · หน้าขออนุญาตใช้รหัสครู · ตัดการเชื่อมต่อได้', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  const t = await ctx.newPage()
  const origin = new URL(baseURL!).origin

  // metadata ต้องมาจาก Worker ไม่ใช่หน้า SPA
  const meta = await t.request.get('/.well-known/oauth-authorization-server')
  expect(meta.headers()['content-type']).toMatch(/json/)
  expect((await meta.json()).token_endpoint).toBe(`${origin}/oauth/token`)
  expect((await t.request.post('/mcp', { data: {} })).status()).toBe(401)

  await t.goto('/teacher/login')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(t.getByRole('heading', { name: /สวัสดีครับครู/ })).toBeVisible()
  await teacherNav(t, 'เชื่อมต่อ Claude')
  await expect(t.getByRole('heading', { name: 'เชื่อมต่อ Claude' })).toBeVisible()
  await expect(t.getByLabel('ลิงก์ connector')).toHaveValue(`${origin}/mcp`)
  await t.getByRole('button', { name: 'คัดลอก' }).click()
  expect(await t.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/mcp`)
  await expect(t.getByTestId('connector-list')).toContainText('ยังไม่มี')

  // จำลอง Claude: ลงทะเบียน แล้วเปิดหน้าขออนุญาต
  const reg = await (await t.request.post('/oauth/register', { data: { redirect_uris: [REDIRECT], client_name: 'Claude', token_endpoint_auth_method: 'none' } })).json()
  const q = new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256', scope: 'read', state: 'abc' })
  let landed = ''
  // page.route ไม่ดักคำขอที่มาจาก redirect — อ่าน Location ของ 302 แทน (และไม่ให้ออกไปเว็บจริง)
  await t.route('https://claude.ai/**', (r) => r.fulfill({ status: 200, body: 'ok' }))
  t.on('response', (r) => {
    const loc = r.headers()['location'] ?? ''
    if (r.status() === 302 && loc.startsWith('https://claude.ai/')) landed = loc
  })
  await t.goto(`/oauth/authorize?${q}`)
  await expect(t.getByRole('heading', { name: 'อนุญาตให้ Claude อ่านงานครู?' })).toBeVisible()
  await expect(t.getByText('claude.ai', { exact: true })).toBeVisible()
  await t.getByLabel('รหัสผ่านครู').fill('wrong')
  await t.getByRole('button', { name: 'อนุญาต', exact: true }).click()
  await expect(t.getByRole('alert')).toHaveText('รหัสผ่านไม่ถูกต้อง')
  await t.getByLabel('รหัสผ่านครู').fill('teacher-pass')
  await t.getByRole('button', { name: 'อนุญาต', exact: true }).click()
  await expect.poll(() => landed).toContain('code=')
  expect(new URL(landed).searchParams.get('state')).toBe('abc')

  await t.goto('/teacher/connectors')
  await expect(t.getByTestId('connector-list')).toContainText('Claude')
  t.once('dialog', (d) => d.accept())
  await t.getByRole('button', { name: 'ตัดการเชื่อมต่อทั้งหมด' }).click()
  await expect(t.getByTestId('connector-list')).toContainText('ยังไม่มี')
  await ctx.close()
})
