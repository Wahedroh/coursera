import { AuthorizationError, type AuthRequest, type ConsentDescription } from '@cloudflare/workers-oauth-provider'
import { Hono, type Context } from 'hono'
import { verifySecret } from '../auth/crypto'
import { hitRateLimit, refundRateLimit } from '../auth/rate-limit'
import { TEACHER_LOGIN_LIMITS } from '../auth/teacher-routes'
import { getDb } from '../db/client'
import type { AppEnv } from '../env'
import { getClientIp } from '../http'
import { passwordStamp, type TeacherProps } from './props'

/** ผู้ใช้เดียวของระบบ — grant ทุกอันเป็นของครู */
export const TEACHER_USER_ID = 'teacher'
export const MCP_SCOPES = ['read']

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
}

function shell(body: string): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>เชื่อมต่อ Claude · ผู้ช่วยครู</title><style>
body{margin:0;font-family:system-ui,-apple-system,'Noto Sans Thai',sans-serif;background:#f6f7fb;color:#1f2937}
main{max-width:420px;margin:0 auto;padding:24px 16px}
.card{background:#fff;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
h1{font-size:20px;margin:0 0 12px}p{line-height:1.6;margin:8px 0}
.who{font-weight:700}.host{font-family:ui-monospace,monospace;background:#eef2ff;padding:2px 6px;border-radius:6px}
ul{padding-left:20px;line-height:1.7;margin:8px 0}.ok{color:#047857}.no{color:#b91c1c}
.warn{background:#fef3c7;border-radius:10px;padding:10px;margin:10px 0}
.err{background:#fee2e2;color:#991b1b;border-radius:10px;padding:10px;margin:10px 0}
label{display:block;margin:14px 0 6px;font-weight:600}
input[type=password]{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border:1px solid #cbd5e1;border-radius:10px}
.row{display:flex;gap:10px;margin-top:16px}button{flex:1;font-size:16px;padding:12px;border-radius:10px;border:0;cursor:pointer}
.yes{background:#4f46e5;color:#fff}.deny{background:#e5e7eb;color:#111827}
</style></head><body><main><div class="card">${body}</div></main></body></html>`
}

function consentPage(d: ConsentDescription, handle: string, error?: string): string {
  return shell(`<h1>อนุญาตให้ Claude อ่านงานครู?</h1>
<p><span class="who">${esc(d.clientName)}</span> ขอเชื่อมต่อกับแอปผู้ช่วยครู
<br><small>ชื่อนี้แอปที่ขอเป็นผู้ตั้งเอง — ตรวจว่าปลายทางเป็นที่ที่ครูรู้จัก</small></p>
<p>ปลายทาง: <span class="host">${esc(d.redirectHost)}</span></p>
${d.redirectIsLoopback ? '<p class="warn">ปลายทางเป็นโปรแกรมในเครื่องนี้ อนุญาตเฉพาะเมื่อครูเพิ่งสั่งเชื่อมต่อเอง</p>' : ''}
<p><b>อ่านอย่างเดียว · เห็นเฉพาะตัวเลขรวม</b></p>
<ul><li class="ok">ตารางสอน คาบ งานที่สั่ง จำนวนคนส่ง/ยังไม่ส่ง คำขอที่รออนุมัติ</li>
<li class="no">ไม่เห็นชื่อนักเรียน คะแนนรายคน ข้อความแชท หรือรูปภาพ</li>
<li class="no">แก้ไขหรือลบอะไรในระบบไม่ได้</li></ul>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
<form method="post">
<input type="hidden" name="handle" value="${esc(handle)}">
<label for="pw">รหัสผ่านครู</label>
<input id="pw" type="password" name="password" autocomplete="current-password" autofocus>
<div class="row"><button class="deny" name="decision" value="deny">ไม่อนุญาต</button>
<button class="yes" name="decision" value="approve">อนุญาต</button></div>
</form>`)
}

const errorPage = (c: Context, msg: string, status: 400 | 500) => c.html(shell(`<h1>เชื่อมต่อไม่ได้</h1><p>${esc(msg)}</p><p>กลับไปที่ Claude แล้วลองเชื่อมต่อใหม่</p>`), status, PAGE_HEADERS)

export const consentRoutes = new Hono<AppEnv>()

// เรียกตรงโดยไม่ผ่าน provider (เช่น http ที่ไม่ใช่เครื่องตัวเอง) — ไม่มีอะไรให้ทำ
consentRoutes.use('*', async (c, next) => {
  if (!c.env.OAUTH_PROVIDER) return errorPage(c, 'ต้องเปิดผ่าน https', 400)
  await next()
})

consentRoutes.get('/authorize', async (c) => {
  const oauth = c.env.OAUTH_PROVIDER!
  let req: AuthRequest
  try {
    req = await oauth.parseAuthRequest(c.req.raw)
  } catch {
    return errorPage(c, 'คำขอเชื่อมต่อไม่ถูกต้อง', 400)
  }
  const d = await oauth.describeConsent(req)
  const t = await oauth.beginConsent(req)
  const res = c.html(consentPage(d, t.handle), 200, PAGE_HEADERS)
  t.headers.forEach((v, k) => res.headers.append(k, v))
  return res
})

consentRoutes.post('/authorize', async (c) => {
  const oauth = c.env.OAUTH_PROVIDER!
  const form = await c.req.parseBody()
  const handle = typeof form.handle === 'string' ? form.handle : ''
  const password = typeof form.password === 'string' ? form.password : ''
  try {
    if (form.decision !== 'approve') {
      const denied = await oauth.denyConsent(c.req.raw, handle)
      return new Response(null, { status: 302, headers: denied.headers })
    }
    // ตรวจรหัสก่อน approveConsent (handle ใช้ได้ครั้งเดียว — รหัสผิดยังลองใหม่ด้วย handle เดิมได้)
    const again = async (msg: string, status: 401 | 429) => {
      const d = await oauth.describeConsent(await oauth.parseAuthRequest(c.req.raw))
      return c.html(consentPage(d, handle, msg), status, PAGE_HEADERS)
    }
    const db = getDb(c.env)
    const ipKey = `teacher-login:ip:${getClientIp(c)}`
    const { ip, global } = TEACHER_LOGIN_LIMITS
    const ipOver = await hitRateLimit(db, ipKey, ip.limit, ip.windowMs)
    const globalOver = await hitRateLimit(db, 'teacher-login', global.limit, global.windowMs)
    if (ipOver || globalOver) return again('ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่', 429)
    if (!(await verifySecret(password, c.env.TEACHER_PASSWORD_HASH))) return again('รหัสผ่านไม่ถูกต้อง', 401)
    await refundRateLimit(db, ipKey)
    await refundRateLimit(db, 'teacher-login')

    const { request, headers } = await oauth.approveConsent(c.req.raw, handle, { scope: MCP_SCOPES })
    const client = await oauth.lookupClient(request.clientId)
    const props: TeacherProps = { kind: 'teacher', pw: await passwordStamp(c.env) }
    const { redirectTo } = await oauth.completeAuthorization({
      request,
      userId: TEACHER_USER_ID,
      metadata: { clientName: client?.clientName ?? request.clientId, createdAt: Date.now() },
      scope: MCP_SCOPES,
      props,
    })
    headers.set('location', redirectTo)
    return new Response(null, { status: 302, headers })
  } catch (e) {
    if (e instanceof AuthorizationError) return errorPage(c, 'หน้านี้หมดอายุหรือถูกใช้ไปแล้ว', 400)
    console.error('oauth consent', e)
    return errorPage(c, 'เกิดข้อผิดพลาด', 500)
  }
})
