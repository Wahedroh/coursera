# Pet Evolution · Weekly Class Boss · Showcase Card — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Companion pets evolve (3 forms) from learning EXP, each class fights a weekly boss with its EXP, and students can share a story-size showcase image.

**Architecture:** Bond and boss damage are computed on read from `point_events` (no changes to EXP-awarding code). Two new tables track companion time spans and highest reached stage; one tracks boss reward claims. Pixel sprites live in `src/shared`; the showcase PNG is drawn client-side on a canvas.

**Tech Stack:** Hono + D1/Drizzle (migration 0044 via `npm run db:generate`), React 19 + Tailwind 4, vitest (cloudflare pool), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-pet-evolution-boss-showcase-design.md`

## Global Constraints

- No EXP is ever awarded by bond or boss. Never write to `point_events` from these features.
- Stage never regresses: displayed stage = `max(stageOf(bond), max_stage)`.
- `BOND_STAGES = [0, 120, 360]`, duplicate egg bonus `+50` per extra copy, boss reward `+20` bond, `BOSS_HP_PER_STUDENT = 12`.
- Boss damage counts positive deltas of all sources except `wheel`; bond counts positive deltas of all sources.
- Week = Monday 00:00 Bangkok (`weekStartBangkok` in `src/shared/quests.ts`).
- Test student ZipGrade `99999` (`TEST_ZIPGRADE_IDS`) is excluded from boss HP, damage and top-5.
- Showcase image: no real name, class, ZipGrade id, school, QR or link. Nickname fallback `NO_NICKNAME`-style placeholder "นักเรียนผู้ช่วยครู".
- D1: ≤ 100 bound params per query; batch inserts by 10.
- UI copy in Thai; commits end with the session's Co-Authored-By / Claude-Session lines.

## Review Focus

1. Teacher marks a student absent after they opened the app → bond drops by that EXP but the shown stage stays. (Task 3 test `teacher correction lowers bond, not stage`.)
2. `pet` unset and student opens a new egg → companion becomes the new pet; EXP earned before goes to the old one. (Task 3 test `egg open switches companion span`.)
3. Student with no pets / `pet: 'none'` → `companion: null`, no crash, EXP in that span credited to nobody. (Task 3 test `no companion`.)
4. Claiming twice, claiming without contributing, claiming a boss that was not defeated, claiming a week older than last week → 409/403/400. (Task 5 tests.)
5. Class whose students are all inactive or only the test student → no boss (`null`), no division by zero. (Task 5 test `no boss without real students`.)

---

### Task 1: Evolution sprites and stage math

**Files:**
- Create: `src/shared/evolution.ts`
- Modify: `src/shared/characters.ts` (export `Shape` type = `keyof typeof SHAPES`)
- Modify: `src/client/components/PixelArt.tsx` (`CharacterArt` gets `stage?: 1|2|3`, default 1)
- Test: `tests/evolution.test.ts`

**Interfaces — Produces:**
- `export const BOND_STAGES = [0, 120, 360] as const`
- `export type Stage = 1 | 2 | 3`
- `export const STAGE_LABEL: Record<Stage, string> = { 1: 'ร่างแรกเกิด', 2: 'ร่างเติบโต', 3: 'ร่างสมบูรณ์' }`
- `export function stageOf(bond: number): Stage`
- `export function nextStageAt(bond: number): number | null` (null at stage 3)
- `export function characterRows(c: Character, stage: Stage): readonly string[]` (stage 1 = existing `shapeRows`)
- `EVOLVED: Record<Shape, [readonly string[], readonly string[]]>` — sprites from the approved preview (`scratchpad/evo/sprites.py`, stages 2 and 3)

- [ ] Step 1: tests — `stageOf(0)=1, stageOf(119)=1, stageOf(120)=2, stageOf(359)=2, stageOf(360)=3`; `nextStageAt(50)=120, nextStageAt(200)=360, nextStageAt(400)=null`; for every shape and stage 2/3: rows rectangular, only chars from `.kbwycp`, stage 3 height > stage 2 height > stage 1 height.
- [ ] Step 2: run `npx vitest run tests/evolution.test.ts` → FAIL (module missing).
- [ ] Step 3: implement; port the sprite strings verbatim.
- [ ] Step 4: run → PASS. Commit.

### Task 2: Schema + migration 0044

**Files:** Modify `src/server/db/schema.ts`; Create `migrations/0044_*.sql` via `npm run db:generate`; Test: `tests/schema.test.ts` (existing pattern) or rely on Task 3.

**Produces tables:**
- `petSpans` `pet_spans(id text pk, student_id → students, character_id text null, from_at int not null, to_at int null)` index on student_id
- `petStages` `pet_stages(student_id → students, character_id text, max_stage int not null default 1, seen_stage int not null default 1, updated_at int)` unique(student_id, character_id)
- `bossClaims` `boss_claims(id text pk, student_id → students, class_id text, week_start int, character_id text null, claimed_at int)` unique(student_id, week_start)

- [ ] Step 1: add tables; `npm run db:generate`; inspect SQL (CREATE only, no drops).
- [ ] Step 2: `npx vitest run tests/schema.test.ts` → PASS. Also check `src/server/roster/delete.ts` deletes per-student rows from other tables; add the three new tables there (student deletion must not hit FK errors). Commit.

### Task 3: Pet bond service + routes

**Files:**
- Create: `src/server/pets/service.ts`, `src/server/pets/routes.ts` (mount at `/api/student` in `src/server/index.ts`)
- Create: `src/shared/pets.ts` (response types)
- Modify: `src/server/points/service.ts` — call `syncCompanion` at end of `openEgg` and `saveAvatar`
- Modify: `src/server/studentProfile/service.ts` + `src/shared/studentProfile.ts` — add `petStage: Stage`, `petBond: number`, `bossWins: number`
- Test: `tests/pets.test.ts`

**Interfaces — Produces:**
- `syncCompanion(db, studentId, t): Promise<void>` — resolve companion via `getAvatar` + `shownPet`; if no span exists open the first at `termWindow().start` (or `t` if earlier); if open span's character ≠ resolved, close at `t` and open new.
- `petState(db, studentId, t): Promise<PetState>` — calls `syncCompanion`, computes bond for every owned pet, updates `pet_stages.max_stage` when `stageOf(bond)` is higher.
- `markStageSeen(db, studentId, characterId): Promise<void>` sets `seen_stage = max_stage`.
- `type PetState = { companion: { characterId: string; bond: number; stage: Stage; nextAt: number | null; seenStage: Stage } | null; stages: Record<string, Stage>; bossWins: number; isTest: boolean }`
- Routes: `GET /api/student/pet` → `PetState`; `POST /api/student/pet/seen` body `{ characterId }` → `{ ok: true }`.
- Bond SQL: one query `sum(max(delta,0))` from `point_events` join `pet_spans` on student and `created_at >= from_at and created_at < coalesce(to_at, ∞)`, grouped by character_id; plus `boss_claims` count×20 grouped by character_id; plus `(eggCount - 1) × 50` per character.

- [ ] Step 1: tests (use `seedClass/seedStudent`, insert `point_events` and `eggs` directly):
  - `first sync counts EXP since term start`: student with pet owl-green, events +100 attendance +30 assignment → bond 130, stage 2.
  - `switching companion keeps old bond`: save avatar pet cat-gray, add +50 → owl 130, cat 50.
  - `teacher correction lowers bond, not stage`: delete the +30 event → owl bond 100, `stages['owl-green']` still 2.
  - `egg open switches companion span` (pet unset): open new egg, add +10 → new pet gets 10, old unchanged.
  - `no companion`: pet `'none'` → `companion: null`; event added during that span counts for nobody after switching back.
  - `negative and wheel`: −5 manual not subtracted; +7 wheel counted for bond.
  - `duplicates`: two opened eggs same character → +50.
  - `seen`: new stage 2 → `seenStage 1`; POST seen → `seenStage 2`.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS plus `npx vitest run tests/egg-bonus.test.ts tests/avatar.test.ts tests/student-profile.test.ts`. Commit.

### Task 4: Boss roster and sprites

**Files:** Create `src/shared/boss.ts`; Test `tests/boss.test.ts` (pure part)

**Produces:**
- `BOSSES: { id: string; name: string; rows: readonly string[]; palette: Record<string,string> }[]` — 6 bosses: `slime` สไลม์ขี้เกียจ, `forget` ปีศาจลืมส่งงาน, `bat` ค้างคาวง่วงนอน, `robot` หุ่นยนต์โดดเรียน, `ghost` ผีดองงาน, `phone` ราชามือถือ; ~16×16 pixel sprites drawn in the same style (preview them with the Pillow script before committing).
- `BOSS_HP_PER_STUDENT = 12`, `BOSS_BOND_REWARD = 20`
- `bossOf(classId: string, weekStart: number): Boss` — deterministic (FNV-1a hash of `${classId}:${weekStart}` mod 6).
- `type ClassBoss = { week: number; endsAt: number; boss: { id; name }; hp: number; damage: number; defeated: boolean; helpers: number; notHelped: number; top: { nickname: string; damage: number; mine: boolean }[]; mine: { damage: number; claimed: boolean; canClaim: boolean } | null }`

- [ ] Steps: test `bossOf` stable for same input and covers ≥ 4 different bosses over 20 weeks; all sprites rectangular. Implement. PASS. Commit.

### Task 5: Boss service + routes

**Files:** Create `src/server/boss/service.ts`, `src/server/boss/routes.ts` (student routes under `/api/student`, teacher `GET /api/teacher/classes/:id/boss`); Test `tests/boss.test.ts`

**Produces:**
- `classBoss(db, classId, weekStart, viewerId: string | null): Promise<ClassBoss | null>` — real active students (excluding test IDs); `hp = n × 12`; damage per student = sum positive non-wheel deltas in `[weekStart, weekStart+7d)`; top 5 by damage (> 0) with nickname or `NO_NICKNAME`; `mine` only for a student viewer.
- `studentBosses(db, studentId, classId, t): Promise<{ current: ClassBoss | null; previous: ClassBoss | null }>` — previous included only if defeated and viewer can still claim.
- `claimBoss(db, studentId, classId, weekStart, t)` — allowed for current or previous week only (else 400 `boss_week_closed`); not defeated → 409 `boss_alive`; viewer damage 0 → 403 `boss_no_help`; duplicate → 409 `boss_claimed`. Inserts `boss_claims` with current companion (call `syncCompanion` first).
- Routes: `GET /api/student/boss`, `POST /api/student/boss/claim` `{ week }`, `GET /api/teacher/classes/:id/boss` (current week, `viewerId` null).

- [ ] Step 1: tests:
  - `hp and damage`: 3 students → hp 36; +5 attendance each + +7 wheel → damage 15; not defeated.
  - `defeat and claim`: +25 assignment to two students → defeated; helper claims → 200, companion bond +20 (via `petState`), second claim 409; student with 0 damage → 403.
  - `previous week claim`: defeat last week, claim this week → 200; two weeks ago → 400.
  - `alive boss claim` → 409.
  - `no boss without real students`: only test 99999 → `null`.
  - `teacher view` has no `mine`, counts `notHelped`.
- [ ] Step 2–4: FAIL → implement → PASS. Commit.

### Task 6: Pet UI

**Files:** Create `src/client/components/PetCard.tsx` (companion + bond bar + evolution modal + test stage switcher); Modify `src/client/pages/StudentHome.tsx` (replace companion render), `StudentAvatar.tsx` (preview + pet list with stage), `StudentProgress.tsx` (album uses `stages[id]`), `TeacherStudent.tsx` (`petStage`).

- [ ] `PetCard` loads `/api/student/pet`; shows `CharacterArt stage`, label, "อีก N ความผูกพันจะวิวัฒนาการ" or "ร่างสมบูรณ์แล้ว"; when `stage > seenStage` opens modal (`role="dialog"`, aria-label "วิวัฒนาการ") showing old → new form, button "เย้!" posts seen. Test account: buttons "ร่าง 1/2/3" (aria-label `ดูร่าง N`) override display only, plus "ดูฉลอง".
- [ ] `npm run typecheck`. Commit.

### Task 7: Boss UI

**Files:** Create `src/client/components/BossCard.tsx` (`variant: 'student' | 'teacher'`); Modify `StudentHome.tsx`, `TeacherClass.tsx`; reuse a `BossArt` in `PixelArt.tsx`.

- [ ] Student card (`data-testid="boss-card"`): sprite (grey + "ล้มแล้ว!" when defeated), HP bar `role="progressbar"` aria-label "เลือดบอส", days left, "ฉันช่วยตีไป X", top 5 nicknames, claim button "รับรางวัล (+20 ความผูกพัน)" when `canClaim`; previous-week claim banner.
- [ ] Teacher card: same art large, HP, helpers / notHelped counts, no names.
- [ ] typecheck. Commit.

### Task 8: Showcase card

**Files:** Create `src/client/showcase.ts` — `drawShowcase(data: ShowcaseData): Promise<Blob>` (1080×1920 canvas, waits `document.fonts.ready`, pixel art drawn with `fillRect`), `shareShowcase(blob)` (Web Share with `File` when `navigator.canShare({files})`, else download `my-character.png`). Modify `StudentAvatar.tsx`: button "แชร์การ์ด" + preview image dialog.
- `ShowcaseData = { nickname; avatar: AvatarConfig; pet: { characterId; stage } | null; level; badges: { icon; title }[]; bossWins; collected: number }`
- Background gradient by companion rarity (common teal, rare blue, epic purple, legendary gold).
- [ ] Unit-test-free (canvas); covered by e2e. typecheck. Commit.

### Task 9: E2E + verification

**Files:** Create `tests/e2e/my-pet-boss.spec.ts`
- [ ] Student home shows pet card with stage label and boss card with HP bar; test account switches `ดูร่าง 3` and sees label "ร่างสมบูรณ์"; teacher class page shows boss card; avatar page "แชร์การ์ด" opens preview `img` with alt "การ์ดโชว์ตัวละคร".
- [ ] Run full `npx vitest run` and full `npx playwright test --trace off`; `npm run typecheck`. Screenshots via temporary `tests/e2e/mzz-shot.spec.ts` (delete after). Commit, push.
