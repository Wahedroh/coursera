import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ApiError } from '../shared/errors'

export function apiError(code: string, message: string, status: ContentfulStatusCode): HTTPException {
  const body: ApiError = { error: { code, message } }
  return new HTTPException(status, { res: Response.json(body, { status }) })
}

/** โควตาฟรีรายวันของ D1 หมด (รีเซ็ตเที่ยงคืน UTC = 07:00 น. ไทย) — drizzle ห่อ error จริงไว้ใน cause */
export function isDbQuotaError(err: unknown): boolean {
  for (let e = err, i = 0; e instanceof Error && i < 5; e = e.cause, i++) if (/exceeded D1's free tier daily/i.test(e.message)) return true
  return false
}

export function onError(err: Error, c: Context): Response {
  if (err instanceof HTTPException) return err.getResponse()
  console.error(err)
  if (isDbQuotaError(err)) {
    const body: ApiError = { error: { code: 'db_quota', message: 'วันนี้ระบบใช้ฐานข้อมูลครบโควตาแล้ว · ข้อมูลไม่หาย กลับมาใช้ได้เวลา 07:00 น.' } }
    return c.json(body, 503)
  }
  const body: ApiError = { error: { code: 'internal_error', message: 'เกิดข้อผิดพลาด กรุณาลองใหม่' } }
  return c.json(body, 500)
}

export function getClientIp(c: Context): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown'
}

export async function parseBody<T>(c: Context, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }): Promise<T> {
  let json: unknown
  try {
    json = await c.req.json()
  } catch {
    throw apiError('invalid_request', 'ข้อมูลไม่ถูกต้อง', 400)
  }
  const r = schema.safeParse(json)
  if (!r.success) throw apiError('invalid_request', 'ข้อมูลไม่ถูกต้อง', 400)
  return r.data
}
