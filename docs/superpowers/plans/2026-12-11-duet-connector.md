# Duet Connector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A read-only MCP connector at `/mcp` so Claude Duet (and any Claude surface) can read the teacher's workload as aggregate numbers, behind OAuth signed in with the teacher password.

**Architecture:** Wrap the Worker's default export in `OAuthProvider` from `@cloudflare/workers-oauth-provider` (one Worker = auth server + resource). `/mcp` goes to a hand-written, stateless MCP JSON-RPC handler (Streamable HTTP, JSON responses only, no SDK). Every tool result is built by `src/server/mcp/tools.ts` from explicitly listed fields (allowlist), never by passing service objects through. The consent page `/oauth/authorize` is server-rendered HTML that asks for the teacher password.

**Tech Stack:** Cloudflare Workers + Hono + D1 (Drizzle), `@cloudflare/workers-oauth-provider@1.4.2` (already installed, uncommitted in package.json), KV binding `OAUTH_KV`, vitest cloudflare pool, React 19 for the settings page.

**Spec:** `docs/superpowers/specs/2026-12-11-duet-connector-design.md`

## Global Constraints

- Read-only: no tool writes, updates or deletes anything.
- Student data = aggregate numbers only: no first/last name, nickname, zipgrade id, title, score per student, chat text, photo, notification title/body.
- Teacher-authored text may pass: class name, school name, assignment title, calendar/score-item title, todo title.
- Current term, Bangkok time (`todayBangkok`), same as the app.
- Changing the teacher password invalidates existing connector tokens.
- D1: ≤ 100 bound params per statement; `db.run(sql…)` not inside `db.batch`.
- Commits end with the session's Co-Authored-By / Claude-Session lines; no model ids.

## Review Focus

1. A makeup-exam item in the week view carries `first_name || ' ' || last_name` in its title (`teacherWeek/service.ts:31`) — `week_schedule` must emit `สอบย้อนหลัง <exam title> (N คน)` grouped by exam+class+date. Pinned in Task 3's leak test.
2. `teacherToday().absent[].names` — must become a count. Pinned in Task 3's leak test.
3. Non-`/api` paths are served from static assets before the Worker (`run_worker_first: ["/api/*"]`, SPA fallback) — `/mcp`, `/oauth/*`, `/.well-known/*` would silently return `index.html`. Task 1 adds them to `run_worker_first`; the e2e smoke in Task 4 checks `/.well-known/oauth-authorization-server` returns JSON.
4. Wrong password on the consent page must be rate-limited the same as `/api/teacher/login` (10 / 15 min per IP, 300 / h global) — test in Task 2.
5. `scheduled` (cron) must keep working after the default export is wrapped — Task 1 keeps `scheduled` on the exported object; existing cron tests stay green.

---

### Task 1: OAuth wiring + consent page

**Files:**
- Modify: `wrangler.jsonc` (add `kv_namespaces: [{ binding: "OAUTH_KV", id: "<created id>" }]`, `run_worker_first: ["/api/*", "/mcp", "/oauth/*", "/.well-known/*"]`)
- Modify: `src/server/env.ts` (`OAUTH_KV: KVNamespace`, `OAUTH_PROVIDER?: OAuthHelpers`)
- Modify: `src/server/index.ts` (default export)
- Create: `src/server/mcp/consent.ts`
- Test: `tests/mcp-oauth.test.ts`

**Interfaces:**
- Produces: `type TeacherProps = { kind: 'teacher'; pw: string }` in `src/server/mcp/props.ts`, where `pw = (await sha256Hex(env.TEACHER_PASSWORD_HASH)).slice(0, 16)`; `passwordStamp(env): Promise<string>` computing that value.
- Produces: OAuth endpoints `/oauth/authorize` (GET/POST, ours), `/oauth/token`, `/oauth/register` (DCR on), metadata under `/.well-known/*` (library).

Provider config: `apiRoute: '/mcp'`, `authorizeEndpoint: '/oauth/authorize'`, `tokenEndpoint: '/oauth/token'`, `clientRegistrationEndpoint: '/oauth/register'`, `scopesSupported: ['read']`, `accessTokenTTL: 3600`, `refreshTokenTTL: 30 * 86400`, `clientIdMetadataDocumentEnabled: false`. `userId` passed to `completeAuthorization` = `'teacher'`. Export `{ fetch: provider.fetch.bind(provider), scheduled }`.

Consent page (Thai, escaped, no framing via `beginConsent()` headers): shows client name ("ยังไม่ยืนยันชื่อ" note), redirect hostname, localhost warning, a read-only explanation ("อ่านอย่างเดียว · เห็นเฉพาะตัวเลขรวม ไม่เห็นชื่อนักเรียน"), a password field, Allow / Deny. POST: rate-limit with the same keys and limits as `teacherAuthRoutes` login (`teacher-login:ip:<ip>`, `teacher-login`), wrong password → re-render with error (handle stays valid? no: call `beginConsent` again with the stored request; simplest is to verify the password **before** `approveConsent`, and on failure re-render the page with the same handle). Errors per the library's consent-page table.

- [ ] **Step 1: Create the KV namespace** with the Cloudflare tool `kv_namespace_create` (title `classroom-oauth`), put its id in `wrangler.jsonc`.
- [ ] **Step 2: Write failing tests** in `tests/mcp-oauth.test.ts`:
  - `full flow: register → authorize (password) → token → /mcp initialize` — POST `/oauth/register` with `{ redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], client_name: 'Claude', token_endpoint_auth_method: 'none' }`; GET `/oauth/authorize?response_type=code&client_id=…&redirect_uri=…&code_challenge=<S256>&code_challenge_method=S256&scope=read&state=s1` → 200 HTML containing `Claude` and `claude.ai`; POST form (`handle`, `password=teacher-pass`, `decision=approve`, carrying Set-Cookie from GET) → 302 to redirect_uri with `code` and `state=s1`; POST `/oauth/token` → `access_token`; POST `/mcp` `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}` with Bearer → `result.serverInfo.name === 'classroom-teacher'`.
  - `wrong password: no code, page shows รหัสผ่านไม่ถูกต้อง; 11th attempt from same IP → 429 text`.
  - `deny → 302 with error=access_denied`.
  - `/mcp without token → 401 with WWW-Authenticate`.
  - `token stops working after TEACHER_PASSWORD_HASH changes` — mint token, then call `/mcp` through the handler with a different `TEACHER_PASSWORD_HASH` in env (unit-call `mcpHandler.fetch(req, { ...env, TEACHER_PASSWORD_HASH: 'x' }, ctxWithProps)`) → 401 `invalid_token`.
- [ ] **Step 3: Run** `npx vitest run tests/mcp-oauth.test.ts` → FAIL.
- [ ] **Step 4: Implement** Task 1 files; `/mcp` handler may be a stub answering `initialize` only (Task 2 fills it).
- [ ] **Step 5: Run** the test file and the whole suite `npx vitest run` → all PASS (cron tests included); `npx tsc --noEmit` clean.
- [ ] **Step 6: Commit** `connector: OAuth + หน้าขออนุญาตด้วยรหัสผ่านครู`.

### Task 2: MCP JSON-RPC handler

**Files:**
- Create: `src/server/mcp/handler.ts`
- Test: `tests/mcp-protocol.test.ts`

**Interfaces:**
- Consumes: `TeacherProps`, `passwordStamp` (Task 1); `TOOLS` (Task 3).
- Produces: `mcpHandler: ExportedHandler<Env>` (`fetch(req, env, ctx)` with `ctx.props: TeacherProps`); `type McpTool = { name: string; description: string; inputSchema: object; run(db: Db, args: unknown, t: number): Promise<unknown> }`.

Behaviour: POST only (GET/DELETE → 405 with `Allow: POST`). Body may be one message or a batch array. Methods: `initialize` (echo client `protocolVersion` if in `['2025-06-18','2025-03-26','2024-11-05']`, else `'2025-06-18'`; `capabilities: { tools: { listChanged: false } }`; `serverInfo: { name: 'classroom-teacher', version: '1' }`; `instructions` in Thai+English: read-only, aggregate numbers), `ping`, `tools/list`, `tools/call` (unknown tool → JSON-RPC error -32602; a tool that throws → `result.isError: true` with the Thai message), notifications (no `id`) → 202 empty. Unknown method → -32601. Malformed JSON → -32700. Tool results: `{ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out }`. Stale `pw` → 401 `{"error":"invalid_token"}` with `WWW-Authenticate: Bearer error="invalid_token"`. Rate limit: `hitRateLimit(db, 'mcp', 120, 60_000)` → JSON-RPC error -32000 "เรียกถี่เกินไป".

- [ ] **Step 1: Failing tests** (call `mcpHandler.fetch` directly with `ctx.props = { kind:'teacher', pw: await passwordStamp(env) }`): `tools/list returns the 7 tool names`; `notification → 202`; `GET → 405`; `unknown method → -32601`; `bad JSON → -32700`; `batch of [ping, tools/list] → array of 2 results`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `connector: โปรโตคอล MCP (อ่านอย่างเดียว)`.

### Task 3: The seven tools (allowlist output)

**Files:**
- Create: `src/server/mcp/tools.ts`
- Test: `tests/mcp-tools.test.ts`

**Interfaces:**
- Consumes: `teacherToday`, `dayPlan`, `workloadRange`, `teacherItems`, `weeklySummaryText`, `summaryWeek`, `pendingMakeupCount`, `pendingLeaveCount`, `listForClass`, `todayBangkok`, `termWindow`.
- Produces: `TOOLS: McpTool[]` with names exactly:

| name | input | output (only these fields) |
|---|---|---|
| `list_classes` | `{}` | `{ schools: [{ name, classes: [{ id, name, students: number }] }] }` |
| `today` | `{}` | `{ date, schedule: [{ start, end, place, kind: 'school'\|'appointment'\|'makeup', classes: string[], periods, closed: boolean }], toGrade: [{ title, className, waiting }], dueSoon: [{ title, className, dueAt: 'YYYY-MM-DD HH:mm', missing }], absent: [{ className, count }] }` |
| `week_schedule` | `{ days?: 1–14 (default 7) }` | `{ from, to, days: [{ date, periods, schedule: (same item shape as today), events: [{ kind, title, time, className }] }] }` — makeup events grouped: `title: 'สอบย้อนหลัง <exam title>'`, plus `count` |
| `assignments_status` | `{ classId?: string }` | `{ classes: [{ className, assignments: [{ title, dueAt, published, submitted, late, graded, returned, missing }] }] }` |
| `pending_requests` | `{}` | `{ makeupRequests, leaveRequests, chatReports7d, resubmitted, byClass: [{ className, chatReports7d, resubmitted }] }` |
| `notifications_summary` | `{ days?: 1–14 (default 1) }` | `{ since, unread, byKind: [{ kind, label, count }] }` (labels Thai; titles/bodies never read) |
| `weekly_summary` | `{ weekOffset?: -4..0 (default 0) }` | `{ from, to, text }` from `weeklySummaryText(days, '')` |

`chatReports7d` = reports on non-deleted messages created in the last 7 days. `resubmitted` = submissions with status `submitted` whose previous status was returned — use the existing `to-grade`/resubmit logic if present, else count `submissions.excused_from IS NOT NULL AND status='submitted'`; pick whichever the code already uses for the "ส่งแก้แล้ว" notification and note it in the commit.

- [ ] **Step 1: Failing tests:**
  - `every tool's output contains no student identifiers` — seed 2 classes in 2 schools with students named `ลับมากหนึ่ง/นามสกุลลับ`, zipgrade `987654`, nickname `ชื่อเล่นลับ`; an approved makeup exam for one of them opening tomorrow; an absent attendance today; a chat message + report; a teacher notification titled `ลับมากหนึ่ง ส่งงานแก้แล้ว`. Call all 7 tools; `JSON.stringify(output)` must not contain any of `ลับมากหนึ่ง`, `นามสกุลลับ`, `987654`, `ชื่อเล่นลับ`.
  - `today counts` — `toGrade[0].waiting === 2`, `absent[0].count === 1`.
  - `week_schedule groups makeup exams` — event `{ kind: 'makeup', title: 'สอบย้อนหลัง สอบย่อย 1', count: 1 }`.
  - `assignments_status counts` — one assignment, 3 students, 1 graded, 1 submitted → `{ graded: 1, submitted: 1, missing: 1 }`.
  - `pending_requests` — 1 pending makeup, 1 pending leave, 1 chat report → those counts.
  - `notifications_summary` — 2 `to-grade` + 1 `chat-report` in the last day → `byKind` has `{ kind:'to-grade', count:2 }`.
  - `bad input → isError` — `week_schedule { days: 99 }` → `isError: true`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (zod for inputs; output objects built field by field). **Step 4: Run** → PASS; full `npx vitest run` PASS.
- [ ] **Step 5: Commit** `connector: 7 เครื่องมือ (ตัวเลขรวม ไม่มีข้อมูลระบุตัวนักเรียน)`.

### Task 4: Teacher page "เชื่อมต่อ Claude" + revoke

**Files:**
- Create: `src/server/mcp/routes.ts` (`GET /api/teacher/connectors` → `{ url, clients: [{ id, clientName, createdAt }] }` via `env.OAUTH_PROVIDER.listUserGrants('teacher')`; `DELETE /api/teacher/connectors` → revoke all grants)
- Create: `src/client/pages/TeacherConnectors.tsx` (route `/teacher/connectors`): steps to add the connector in Claude (Settings → Connectors → Add custom connector), the URL with a copy button, what Duet can/can't see (from the spec), connected list, button "ตัดการเชื่อมต่อทั้งหมด" with confirm.
- Modify: `src/client/App.tsx`, teacher menu (`TeacherLayout.tsx` nav list) — item "เชื่อมต่อ Claude".
- Test: `tests/mcp-oauth.test.ts` (add), `tests/e2e/my-connectors.spec.ts`

- [ ] **Step 1: Failing tests:** `revoke all → old access token gets 401`; e2e: teacher opens "เชื่อมต่อ Claude", sees URL ending `/mcp`, copy works; `GET /.well-known/oauth-authorization-server` returns JSON with `token_endpoint` ending `/oauth/token` (Review Focus 3).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** vitest + full e2e (`npx playwright test --trace off`) → PASS.
- [ ] **Step 5: Commit** `connector: หน้าเชื่อมต่อ Claude + ตัดการเชื่อมต่อ`.

### Task 5: Ship

- [ ] Typecheck, full vitest, full e2e, phone screenshot of the page and the consent page; send to the user in Thai.
- [ ] Ask "merge เข้า main ได้เลย / ยังก่อน"; on yes run the standard merge procedure; after deploy, `curl https://classroom.wahedroh.workers.dev/.well-known/oauth-authorization-server` must be JSON and `curl -X POST …/mcp` must be 401.
