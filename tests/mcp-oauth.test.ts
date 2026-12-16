import { env, SELF } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { del, getJson, json, loginTeacher, resetDb } from './helpers'

beforeEach(resetDb)

const BASE = 'https://x'
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

async function register(): Promise<string> {
  const r = await SELF.fetch(`${BASE}/oauth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ redirect_uris: [REDIRECT], client_name: 'Claude <b>', token_endpoint_auth_method: 'none' }),
  })
  expect(r.status).toBe(201)
  return ((await r.json()) as { client_id: string }).client_id
}

/** เปิดหน้าขออนุญาต: คืน url ของฟอร์ม, handle, cookie ผูกเบราว์เซอร์, html, verifier */
async function openConsent(clientId: string) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', scope: 'read', state: 's1' })
  const url = `${BASE}/oauth/authorize?${q}`
  const r = await SELF.fetch(url)
  const html = await r.text()
  const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1] ?? ''
  const cookie = (r.headers.getSetCookie?.() ?? [r.headers.get('set-cookie') ?? '']).map((c) => c.split(';')[0]).join('; ')
  return { status: r.status, html, url, handle, cookie, verifier, headers: r.headers }
}

async function submit(c: { url: string; handle: string; cookie: string }, password: string, decision = 'approve', ip = '1.2.3.4') {
  return SELF.fetch(c.url, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: c.cookie, 'cf-connecting-ip': ip },
    body: new URLSearchParams({ handle: c.handle, password, decision }),
  })
}

/** ขั้นตอนเต็ม: ลงทะเบียน → อนุญาตด้วยรหัสครู → แลก token */
async function mintToken(): Promise<string> {
  const clientId = await register()
  const c = await openConsent(clientId)
  const r = await submit(c, 'teacher-pass')
  const code = new URL(r.headers.get('location')!).searchParams.get('code')!
  const t = await SELF.fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: c.verifier }),
  })
  expect(t.status).toBe(200)
  return ((await t.json()) as { access_token: string }).access_token
}

const rpc = (token: string | null, body: unknown) =>
  SELF.fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })

const INIT = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }

it('ขั้นตอนเต็ม: register → หน้าขออนุญาต (รหัสครู) → token → /mcp initialize', async () => {
  const clientId = await register()
  const c = await openConsent(clientId)
  expect(c.status).toBe(200)
  expect(c.html).toContain('Claude &lt;b&gt;')
  expect(c.html).not.toContain('Claude <b>')
  expect(c.html).toContain('claude.ai')
  expect(c.html).toContain('อ่านอย่างเดียว')
  expect(c.handle).not.toBe('')
  const r = await submit(c, 'teacher-pass')
  expect(r.status).toBe(302)
  const loc = new URL(r.headers.get('location')!)
  expect(`${loc.origin}${loc.pathname}`).toBe(REDIRECT)
  expect(loc.searchParams.get('state')).toBe('s1')
  expect(loc.searchParams.get('code')).toBeTruthy()

  const token = await mintToken()
  const m = await rpc(token, INIT)
  expect(m.status).toBe(200)
  const body = (await m.json()) as { result: { serverInfo: { name: string }; protocolVersion: string } }
  expect(body.result.serverInfo.name).toBe('classroom-teacher')
  expect(body.result.protocolVersion).toBe('2025-06-18')
})

it('รหัสผิด: ไม่ได้ code หน้าบอกรหัสผิด · ผิดครบ 10 ครั้ง ครั้งที่ 11 ถูกล็อก', async () => {
  const c = await openConsent(await register())
  const r = await submit(c, 'wrong', 'approve', '9.9.9.9')
  expect(r.status).toBe(401)
  expect(r.headers.get('location')).toBeNull()
  expect(await r.text()).toContain('รหัสผ่านไม่ถูกต้อง')
  for (let i = 0; i < 9; i++) expect((await submit(c, 'wrong', 'approve', '9.9.9.9')).status).toBe(401)
  const locked = await submit(c, 'teacher-pass', 'approve', '9.9.9.9')
  expect(locked.status).toBe(429)
  expect(await locked.text()).toContain('ลองหลายครั้งเกินไป')
})

it('ปฏิเสธ → กลับไปที่ client พร้อม error=access_denied', async () => {
  const c = await openConsent(await register())
  const r = await submit(c, '', 'deny')
  expect(r.status).toBe(302)
  const loc = new URL(r.headers.get('location')!)
  expect(loc.searchParams.get('error')).toBe('access_denied')
  expect(loc.searchParams.get('state')).toBe('s1')
})

it('/mcp ไม่มี token → 401 พร้อม WWW-Authenticate', async () => {
  const r = await rpc(null, INIT)
  expect(r.status).toBe(401)
  expect(r.headers.get('www-authenticate')).toMatch(/Bearer/)
})

it('เปลี่ยนรหัสครูแล้ว token เดิมใช้ไม่ได้', async () => {
  const { mcpHandler } = await import('../src/server/mcp/handler')
  const { passwordStamp } = await import('../src/server/mcp/props')
  const req = () => new Request(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(INIT) })
  const ctx = (pw: string) => ({ props: { kind: 'teacher', pw }, waitUntil() {}, passThroughOnException() {} }) as unknown as ExecutionContext
  const pw = await passwordStamp(env)
  expect((await mcpHandler.fetch(req(), env, ctx(pw))).status).toBe(200)
  const r = await mcpHandler.fetch(req(), { ...env, TEACHER_PASSWORD_HASH: 'pbkdf2-sha256$1$x$y' }, ctx(pw))
  expect(r.status).toBe(401)
  expect(r.headers.get('www-authenticate')).toMatch(/invalid_token/)
})

it('metadata ของ OAuth ตอบเป็น JSON', async () => {
  const r = await SELF.fetch(`${BASE}/.well-known/oauth-authorization-server`)
  expect(r.status).toBe(200)
  const m = (await r.json()) as { token_endpoint: string; registration_endpoint: string }
  expect(m.token_endpoint).toBe(`${BASE}/oauth/token`)
  expect(m.registration_endpoint).toBe(`${BASE}/oauth/register`)
})

it('หน้าตั้งค่าครู: เห็นรายการที่เชื่อมต่อ · ตัดการเชื่อมต่อแล้ว token เดิมใช้ไม่ได้', async () => {
  const token = await mintToken()
  expect((await rpc(token, INIT)).status).toBe(200)
  expect((await getJson('/api/teacher/connectors')).status).toBe(401)
  const cookie = await loginTeacher()
  const list = await json(await getJson('/api/teacher/connectors', cookie))
  expect(list.url).toBe('http://x/mcp')
  expect(list.clients).toHaveLength(1)
  expect(list.clients[0].clientName).toBe('Claude <b>')
  expect(list.clients[0].createdAt).toBeGreaterThan(Date.now() - 60_000)
  expect(await json(await del('/api/teacher/connectors', cookie))).toEqual({ revoked: 1 })
  expect((await rpc(token, INIT)).status).toBe(401)
  expect((await json(await getJson('/api/teacher/connectors', cookie))).clients).toEqual([])
})

it('ต่ออายุด้วย refresh_token ได้ token ใหม่ที่ใช้ /mcp ได้ · access token อยู่ 24 ชม.', async () => {
  const clientId = await register()
  const c = await openConsent(clientId)
  const code = new URL((await submit(c, 'teacher-pass')).headers.get('location')!).searchParams.get('code')!
  const tok = async (body: Record<string, string>) =>
    SELF.fetch(`${BASE}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
  const first = (await (await tok({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: c.verifier })).json()) as { access_token: string; refresh_token: string; expires_in: number }
  expect(first.refresh_token).toBeTruthy()
  expect(first.expires_in).toBe(24 * 3600)
  const r = await tok({ grant_type: 'refresh_token', refresh_token: first.refresh_token, client_id: clientId })
  expect(r.status).toBe(200)
  const next = (await r.json()) as { access_token: string; refresh_token: string }
  expect(next.access_token).not.toBe(first.access_token)
  expect((await rpc(next.access_token, INIT)).status).toBe(200)
  const call = await rpc(next.access_token, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pending_requests', arguments: {} } })
  expect(call.status).toBe(200)
  expect(JSON.stringify(await call.json())).toContain('makeupRequests')
})
