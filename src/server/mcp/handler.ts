import { hitRateLimit } from '../auth/rate-limit'
import { getDb } from '../db/client'
import type { Env } from '../env'
import { passwordStamp, type TeacherProps } from './props'
import { TOOLS, ToolInputError } from './tools'

/**
 * MCP แบบ Streamable HTTP ไร้สถานะ (ตอบ JSON อย่างเดียว ไม่มี SSE / session)
 * อ่านอย่างเดียว: เครื่องมือทุกตัวอยู่ใน tools.ts และคืนเฉพาะฟิลด์ที่เลือกไว้
 */
const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05']
const LATEST = SUPPORTED[0]
const INSTRUCTIONS =
  'ระบบผู้ช่วยครู (อ่านอย่างเดียว): ตารางสอน งานที่สั่ง จำนวนคนส่ง/ยังไม่ส่ง คำขอที่รอ และการแจ้งเตือน — เป็นตัวเลขรวมเท่านั้น ไม่มีชื่อนักเรียน ' +
  'Read-only teacher workload (Thai, Asia/Bangkok): schedule, assignments, aggregate counts only — no student identities.'

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
type Reply = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } }

const err = (id: Reply['id'], code: number, message: string): Reply => ({ jsonrpc: '2.0', id, error: { code, message } })
const ok = (id: Reply['id'], result: unknown): Reply => ({ jsonrpc: '2.0', id, result })

const invalidToken = () =>
  Response.json({ error: 'invalid_token', error_description: 'กรุณาเชื่อมต่อใหม่' }, { status: 401, headers: { 'www-authenticate': 'Bearer error="invalid_token"' } })

async function handle(m: Msg, env: Env): Promise<Reply | null> {
  const id = m.id ?? null
  if (m?.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(id, -32600, 'Invalid Request')
  // notification ไม่ต้องตอบ
  if (m.id === undefined) return null
  switch (m.method) {
    case 'initialize': {
      const v = typeof m.params?.protocolVersion === 'string' && SUPPORTED.includes(m.params.protocolVersion) ? m.params.protocolVersion : LATEST
      return ok(id, { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'classroom-teacher', title: 'ผู้ช่วยครู', version: '1' }, instructions: INSTRUCTIONS })
    }
    case 'ping':
      return ok(id, {})
    case 'tools/list':
      return ok(id, {
        tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } })),
      })
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === m.params?.name)
      if (!tool) return err(id, -32602, `Unknown tool: ${String(m.params?.name)}`)
      const db = getDb(env)
      if (await hitRateLimit(db, 'mcp', 120, 60_000)) return err(id, -32000, 'เรียกถี่เกินไป กรุณารอสักครู่')
      try {
        const out = await tool.run(db, m.params?.arguments ?? {}, Date.now())
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out })
      } catch (e) {
        if (!(e instanceof ToolInputError)) console.error('mcp tool', tool.name, e)
        const text = e instanceof ToolInputError ? e.message : 'เกิดข้อผิดพลาดในการอ่านข้อมูล'
        return ok(id, { content: [{ type: 'text', text }], isError: true })
      }
    }
    default:
      return err(id, -32601, `Method not found: ${m.method}`)
  }
}

export const mcpHandler = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const props = (ctx as ExecutionContext & { props?: TeacherProps }).props
    if (props?.kind !== 'teacher' || props.pw !== (await passwordStamp(env))) return invalidToken()
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'POST' } })
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return Response.json(err(null, -32700, 'Parse error'), { status: 400 })
    }
    const batch = Array.isArray(body)
    const msgs = (batch ? body : [body]) as Msg[]
    if (msgs.length === 0 || msgs.length > 20) return Response.json(err(null, -32600, 'Invalid Request'), { status: 400 })
    const replies: Reply[] = []
    for (const m of msgs) {
      const r = await handle(m ?? {}, env)
      if (r) replies.push(r)
    }
    if (replies.length === 0) return new Response(null, { status: 202 })
    return Response.json(batch ? replies : replies[0])
  },
}
