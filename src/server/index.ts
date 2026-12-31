import { teacherNotifyRoutes } from './teacherNotify/routes'
import { teacherWorkloadRoutes } from './workload/routes'
import { teacherTimetableRoutes } from './timetable/routes'
import { teacherCopyRoutes } from './copy/routes'
import { teacherOverviewRoutes } from './overview/routes'
import { Hono } from 'hono'
import OAuthProvider from '@cloudflare/workers-oauth-provider'
import { consentRoutes } from './mcp/consent'
import { oauthOptions } from './mcp/provider'
import { connectorRoutes } from './mcp/routes'
import { secureHeaders } from 'hono/secure-headers'
import { sessionMiddleware } from './auth/middleware'
import { studentAuthRoutes } from './auth/student-routes'
import { teacherAuthRoutes } from './auth/teacher-routes'
import { studentAssignmentRoutes } from './assignments/student-routes'
import { teacherAssignmentRoutes } from './assignments/teacher-routes'
import { studentCheckinRoutes } from './attendance/student-routes'
import { teacherAttendanceRoutes } from './attendance/teacher-routes'
import type { AppEnv } from './env'
import { studentPointsRoutes } from './points/student-routes'
import { studentPetRoutes } from './pets/routes'
import { studentFaceRoutes, teacherFaceRoutes } from './faces/routes'
import { teacherPointsRoutes } from './points/teacher-routes'
import { fileRoutes } from './files/routes'
import { studentLeaveRoutes, teacherLeaveRoutes } from './leave/routes'
import { studentRemedialRoutes, teacherRemedialRoutes } from './remedial/routes'
import { studentHomeRoutes } from './studentHome/routes'
import { teacherInsightsRoutes } from './teacherInsights/routes'
import { studentMakeupRoutes, teacherMakeupRoutes } from './makeupExam/routes'
import { teacherCompanionRoutes } from './companions/routes'
import { studentLessonRoutes, teacherLessonRoutes } from './lessons/routes'
import { teacherPrepRoutes } from './prep/routes'
import { teacherSearchRoutes } from './search/routes'
import { studentPollRoutes, teacherPollRoutes } from './poll/routes'
import { studentPracticeRoutes, teacherPracticeRoutes } from './practice/routes'
import { rosterRoutes } from './roster/routes'
import { studentScoreRoutes } from './scores/student-routes'
import { studentGradeRoutes, teacherGradeRoutes } from './grades/routes'
import { teacherStorageRoutes } from './storage/routes'
import { studentAnnouncementRoutes, teacherAnnouncementRoutes } from './announcements/routes'
import { teacherWatchlistRoutes } from './watchlist/routes'
import { teacherExportRoutes } from './export/routes'
import { studentMaterialRoutes, teacherMaterialRoutes } from './materials/routes'
import { studentVideoRoutes } from './videos/student-routes'
import { teacherVideoRoutes } from './videos/teacher-routes'
import { studentFeeRoutes } from './fees/student-routes'
import { teacherFeeRoutes } from './fees/teacher-routes'
import { teacherScoreRoutes } from './scores/teacher-routes'
import { teacherTermRoutes } from './terms/routes'
import { teacherTodayRoutes } from './today/routes'
import { studentQuestRoutes } from './quests/routes'
import { studentPushRoutes } from './push/routes'
import { teacherInsightRoutes } from './insights/routes'
import { studentCalendarRoutes, teacherCalendarRoutes } from './calendar/routes'
import { teacherWeekRoutes } from './teacherWeek/routes'
import { publicCalendarFeedRoutes, teacherCalendarFeedRoutes } from './calfeed/routes'
import { studentBattleRoutes, teacherBattleRoutes } from './battle/routes'
import { studentCardRoutes, teacherCardRoutes } from './cardgame/routes'
import { studentReportRoutes, teacherAnalysisRoutes } from './analysis/routes'
import { studentChatRoutes, teacherChatRoutes } from './chat/routes'
import { runCron } from './push/cron'
import { teacherMakeupReportRoutes } from './makeupReport/routes'
import type { Env } from './env'
import { apiError, onError } from './http'

const app = new Hono<AppEnv>()
app.onError(onError)

// ส่วนหัวความปลอดภัยของ API (หน้าเว็บ/ไฟล์ static ใช้ src/client/public/_headers)
// ไฟล์ที่ผู้ใช้อัปโหลด (/api/files) ตั้ง CSP sandbox ของตัวเองอยู่แล้ว
app.use(
  '/api/*',
  secureHeaders({
    strictTransportSecurity: 'max-age=31536000; includeSubDomains',
    xFrameOptions: 'DENY',
    referrerPolicy: 'strict-origin-when-cross-origin',
    crossOriginResourcePolicy: 'same-origin',
    crossOriginOpenerPolicy: 'same-origin',
  }),
)

app.use('/api/*', sessionMiddleware)
app.get('/api/health', (c) => c.json({ ok: true }))
app.route('/api', teacherAuthRoutes)
app.route('/api/teacher', rosterRoutes)
app.route('/api/teacher', teacherAssignmentRoutes)
app.route('/api/teacher', teacherAttendanceRoutes)
app.route('/api/teacher', teacherPointsRoutes)
app.route('/api/teacher', teacherScoreRoutes)
app.route('/api/teacher', teacherVideoRoutes)
app.route('/api/teacher', teacherMaterialRoutes)
app.route('/api/teacher', teacherAnnouncementRoutes)
app.route('/api/teacher', teacherChatRoutes)
app.route('/api/teacher', teacherWatchlistRoutes)
app.route('/api/teacher', teacherExportRoutes)
app.route('/api/teacher', teacherFeeRoutes)
app.route('/api/teacher', teacherStorageRoutes)
app.route('/api/teacher', teacherGradeRoutes)
app.route('/api/teacher', teacherTermRoutes)
app.route('/api/teacher', teacherTodayRoutes)
app.route('/api/teacher', teacherInsightRoutes)
app.route('/api/teacher', teacherCalendarRoutes)
app.route('/api/teacher', teacherWeekRoutes)
app.route('/api/teacher', teacherBattleRoutes)
app.route('/api/student/battles', studentBattleRoutes)
app.route('/api/teacher', teacherCardRoutes)
app.route('/api/teacher', teacherAnalysisRoutes)
app.route('/api/teacher', teacherOverviewRoutes)
app.route('/api/teacher', teacherTimetableRoutes)
app.route('/api/teacher', teacherCopyRoutes)
app.route('/api/teacher', teacherNotifyRoutes)
app.route('/api/teacher', teacherWorkloadRoutes)
app.route('/api/teacher', teacherLeaveRoutes)
app.route('/api/teacher', teacherRemedialRoutes)
app.route('/api/teacher', teacherInsightsRoutes)
app.route('/api/teacher', teacherMakeupRoutes)
app.route('/api/teacher', teacherLessonRoutes)
app.route('/api/teacher', teacherCompanionRoutes)
app.route('/api/teacher', teacherMakeupReportRoutes)
app.route('/api/teacher', teacherPrepRoutes)
app.route('/api/teacher', teacherSearchRoutes)
app.route('/api/teacher', teacherPollRoutes)
app.route('/api/teacher', teacherPracticeRoutes)
app.route('/api/teacher', teacherFaceRoutes)
app.route('/api/student/assignments', studentAssignmentRoutes)
app.route('/api/student/checkin', studentCheckinRoutes)
app.route('/api/student/scores', studentScoreRoutes)
app.route('/api/student/grade', studentGradeRoutes)
app.route('/api/student/videos', studentVideoRoutes)
app.route('/api/student/materials', studentMaterialRoutes)
app.route('/api/student/announcements', studentAnnouncementRoutes)
app.route('/api/student/chat', studentChatRoutes)
app.route('/api/student/fees', studentFeeRoutes)
app.route('/api/student/quests', studentQuestRoutes)
app.route('/api/student/push', studentPushRoutes)
app.route('/api/student/card-games', studentCardRoutes)
app.route('/api/student/poll', studentPollRoutes)
app.route('/api/student/practice', studentPracticeRoutes)
app.route('/api/student/calendar', studentCalendarRoutes)
app.route('/api/student/leaves', studentLeaveRoutes)
app.route('/api/student/remedials', studentRemedialRoutes)
app.route('/api/student/home-cards', studentHomeRoutes)
app.route('/api/student/lessons', studentLessonRoutes)
app.route('/api/student/makeups', studentMakeupRoutes)
app.route('/api/student/report-card', studentReportRoutes)
app.route('/api/student', studentPointsRoutes)
app.route('/api/student', studentPetRoutes)
app.route('/api/student', studentFaceRoutes)
app.route('/api/student', studentAuthRoutes)
app.route('/api/files', fileRoutes)
app.route('/api/teacher', connectorRoutes)
app.route('/api/teacher', teacherCalendarFeedRoutes)
app.route('/api/ical', publicCalendarFeedRoutes)

app.route('/oauth', consentRoutes)

app.all('/api/*', () => {
  throw apiError('not_found', 'ไม่พบหน้าที่ต้องการ', 404)
})

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

/** connector ให้ Claude อ่านงานครู (OAuth + /mcp) — ตั้งค่าใน mcp/provider.ts */
const providers = new Map<string, OAuthProvider<Env>>()
function providerFor(origin: string): OAuthProvider<Env> {
  let p = providers.get(origin)
  if (!p) providers.set(origin, (p = new OAuthProvider<Env>(oauthOptions(origin, app))))
  return p
}
const isMcpPath = (path: string) => path === '/mcp' || path.startsWith('/mcp/') || path.startsWith('/oauth/') || path.startsWith('/.well-known/')

export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => {
    const url = new URL(req.url)
    // แอปเดิมไม่ผ่าน provider (ไม่ต้องสร้าง provider สำหรับ http ในเทสต์ / ไม่แตะ KV)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (!isMcpPath(url.pathname) || (url.protocol !== 'https:' && !loopback)) return app.fetch(req, env, ctx)
    return providerFor(url.origin).fetch(req, env, ctx)
  },
  /** ทุก 30 นาที: เตือนงานใกล้ครบกำหนด + ส่งการแจ้งเตือนที่ค้าง */
  scheduled: (_e: ScheduledController, env: Env, ctx: ExecutionContext) => {
    ctx.waitUntil(runCron(env, Date.now()).then((r) => console.log('cron', JSON.stringify(r))))
  },
} satisfies ExportedHandler<Env>
