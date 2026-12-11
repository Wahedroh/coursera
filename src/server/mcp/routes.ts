import { getOAuthApi, type GrantSummary } from '@cloudflare/workers-oauth-provider'
import { Hono, type Context } from 'hono'
import { requireTeacher } from '../auth/middleware'
import type { AppEnv } from '../env'
import { TEACHER_USER_ID } from './consent'
import { oauthOptions } from './provider'

/** หน้าตั้งค่าของครู: ดู/ตัดการเชื่อมต่อ Claude */
export const connectorRoutes = new Hono<AppEnv>()
connectorRoutes.use('/connectors', requireTeacher)

const noop: ExportedHandler = { fetch: () => new Response(null, { status: 404 }) }
const api = (c: Context<AppEnv>) => c.env.OAUTH_PROVIDER ?? getOAuthApi(oauthOptions(new URL(c.req.url).origin, noop), c.env)

async function allGrants(c: Context<AppEnv>): Promise<GrantSummary[]> {
  const out: GrantSummary[] = []
  let cursor: string | undefined
  do {
    const page = await api(c).listUserGrants(TEACHER_USER_ID, { limit: 100, cursor })
    out.push(...page.items)
    cursor = page.cursor
  } while (cursor)
  return out
}

connectorRoutes.get('/connectors', async (c) => {
  const grants = await allGrants(c)
  return c.json({
    url: `${new URL(c.req.url).origin}/mcp`,
    clients: grants
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((g) => ({ id: g.id, clientName: String(g.metadata?.clientName ?? 'Claude').slice(0, 80), createdAt: g.createdAt * (g.createdAt < 1e12 ? 1000 : 1) })),
  })
})

connectorRoutes.delete('/connectors', async (c) => {
  const grants = await allGrants(c)
  for (const g of grants) await api(c).revokeGrant(g.id, TEACHER_USER_ID)
  return c.json({ revoked: grants.length })
})
