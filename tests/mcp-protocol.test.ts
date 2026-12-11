import { env } from 'cloudflare:test'
import { beforeEach, expect, it } from 'vitest'
import { mcpHandler } from '../src/server/mcp/handler'
import { passwordStamp } from '../src/server/mcp/props'
import { resetDb } from './helpers'

beforeEach(resetDb)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

async function call(body: unknown, method = 'POST'): Promise<Response> {
  const ctx = { props: { kind: 'teacher', pw: await passwordStamp(env) }, waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext
  const init: RequestInit = { method, headers: { 'content-type': 'application/json' } }
  if (method === 'POST') init.body = typeof body === 'string' ? body : JSON.stringify(body)
  return mcpHandler.fetch(new Request('https://x/mcp', init), env, ctx)
}

it('tools/list มีเครื่องมือครบ 7 ตัว พร้อม inputSchema และบอกว่าอ่านอย่างเดียว', async () => {
  const r = (await (await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()) as Any
  expect(r.result.tools.map((t: Any) => t.name).sort()).toEqual(
    ['assignments_status', 'list_classes', 'notifications_summary', 'pending_requests', 'today', 'week_schedule', 'weekly_summary'].sort(),
  )
  for (const t of r.result.tools) {
    expect(t.inputSchema.type).toBe('object')
    expect(t.annotations.readOnlyHint).toBe(true)
  }
})

it('initialize ตอบ protocolVersion ที่รองรับ · รุ่นที่ไม่รู้จักได้รุ่นล่าสุด', async () => {
  const init = (v: string) => call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: v, capabilities: {}, clientInfo: { name: 't', version: '1' } } })
  const a = (await (await init('2025-03-26')).json()) as Any
  expect(a.result.protocolVersion).toBe('2025-03-26')
  expect(a.result.capabilities.tools).toBeDefined()
  expect(a.result.instructions).toMatch(/อ่านอย่างเดียว/)
  expect(((await (await init('1999-01-01')).json()) as Any).result.protocolVersion).toBe('2025-06-18')
})

it('notification (ไม่มี id) → 202 ไม่มีเนื้อหา', async () => {
  const r = await call({ jsonrpc: '2.0', method: 'notifications/initialized' })
  expect(r.status).toBe(202)
  expect(await r.text()).toBe('')
})

it('GET → 405', async () => {
  const r = await call(null, 'GET')
  expect(r.status).toBe(405)
  expect(r.headers.get('allow')).toBe('POST')
})

it('method ที่ไม่รู้จัก → -32601 · JSON เสีย → -32700 · ping → {}', async () => {
  expect(((await (await call({ jsonrpc: '2.0', id: 3, method: 'resources/write' })).json()) as Any).error.code).toBe(-32601)
  const bad = await call('{nope')
  expect(bad.status).toBe(400)
  expect(((await bad.json()) as Any).error.code).toBe(-32700)
  expect(((await (await call({ jsonrpc: '2.0', id: 4, method: 'ping' })).json()) as Any).result).toEqual({})
})

it('batch [ping, tools/list] → ได้คำตอบ 2 อันตาม id', async () => {
  const r = (await (await call([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', id: 'b', method: 'tools/list' }])).json()) as Any[]
  expect(r.map((x) => x.id)).toEqual(['a', 'b'])
})

it('tools/call เครื่องมือที่ไม่มี → -32602 · input ผิด → isError', async () => {
  const none = (await (await call({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'delete_all', arguments: {} } })).json()) as Any
  expect(none.error.code).toBe(-32602)
  const bad = (await (await call({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'week_schedule', arguments: { days: 99 } } })).json()) as Any
  expect(bad.result.isError).toBe(true)
  const ok = (await (await call({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'list_classes', arguments: {} } })).json()) as Any
  expect(ok.result.isError).toBeFalsy()
  expect(JSON.parse(ok.result.content[0].text)).toEqual(ok.result.structuredContent)
})
