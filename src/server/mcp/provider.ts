import type { OAuthProviderOptions } from '@cloudflare/workers-oauth-provider'
import type { Env } from '../env'
import { MCP_SCOPES } from './consent'
import { mcpHandler } from './handler'

/** ตั้งค่า OAuth ของ connector · resource = URL เต็มของ /mcp ตามโดเมนที่เรียกเข้ามา */
export function oauthOptions(origin: string, defaultHandler: ExportedHandler<Env>): OAuthProviderOptions<Env> {
  return {
    apiRoute: '/mcp',
    apiHandler: mcpHandler,
    defaultHandler,
    authorizeEndpoint: '/oauth/authorize',
    tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register',
    scopesSupported: MCP_SCOPES,
    resourceMetadata: { resource: `${origin}/mcp`, resource_name: 'ผู้ช่วยครู' },
    // 24 ชม. (แชท Claude / วิดเจ็ตที่เปิดนานต่ออายุเองไม่ได้ทุกที่) · เปลี่ยนรหัสครู หรือกดตัดการเชื่อมต่อ = ใช้ไม่ได้ทันที
    accessTokenTTL: 24 * 3600,
    refreshTokenTTL: 30 * 86400,
  }
}
