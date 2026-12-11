import type { Env } from '../env'
import { passwordStamp, type TeacherProps } from './props'

const invalidToken = () =>
  Response.json({ error: 'invalid_token', error_description: 'กรุณาเชื่อมต่อใหม่' }, { status: 401, headers: { 'www-authenticate': 'Bearer error="invalid_token"' } })

export const mcpHandler = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const props = (ctx as ExecutionContext & { props?: TeacherProps }).props
    if (props?.kind !== 'teacher' || props.pw !== (await passwordStamp(env))) return invalidToken()
    const msg = (await req.json()) as { id: number }
    return Response.json({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'classroom-teacher', version: '1' } } })
  },
}
