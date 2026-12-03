# EXP ตามความตั้งใจ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native, chosen). Steps use checkbox (`- [ ]`) syntax.

**Goal:** ทำให้ EXP (และไข่) ขึ้นกับคุณภาพ: คลิปต้องดู 90% · งานได้ EXP ตามคะแนน · สอบได้ EXP ตามคะแนน

**Architecture:** สูตรล้วนอยู่ใน `src/shared/points.ts` (ใช้ทั้ง server/client) · EXP สอบคำนวณใหม่ทั้งรายการด้วย `syncExamExp(db, itemId)` ที่เรียกท้ายทุกเส้นทางที่แก้คะแนน/รายการ · backfill คะแนนสอบที่เปิดอยู่แล้วด้วย migration ข้อมูล

**Tech Stack:** Hono + D1/Drizzle · React · vitest (cloudflare pool) · Playwright

**Spec:** `docs/superpowers/specs/2026-12-03-effort-based-exp-design.md`

## Global Constraints
- `VIDEO_WATCH_RATIO = 0.9`
- งาน: `round(reward × max(0.2, score/max) × (late ? 0.5 : 1))`; max ≤ 0 → ratio 1
- สอบ: quiz ≥80% 10 · ≥50% 5 · else 0 — midterm/final ≥80% 20 · ≥50% 10 · else 0 — `other` = 0
- point event สอบ: `source: 'exam'`, `refId: exam:<itemId>:<studentId>`, `reason: สอบ: <title>`
- D1: ≤100 params/คำสั่ง · ≤50 คำสั่ง/batch

## Review Focus
1. ครูแก้คะแนนงานที่ตรวจแล้ว → EXP ต้องเปลี่ยน (เดิม onConflictDoNothing) — test ใน Task 2
2. ปิดการเผยแพร่ / ลบรายการ / เปลี่ยนหมวดเป็น other → EXP สอบหาย — test ใน Task 3
3. สอบย้อนหลัง (`saveScore` จาก makeupExam) และโบนัสพัฒนาการ → EXP ตามคะแนนนับ — test ใน Task 3
4. EXP สอบไม่ซ้ำเมื่อ sync ซ้ำ ๆ (unique source+refId) — test ใน Task 3
5. backfill ไม่แตะรายการของเทอมก่อน / หมวด other / ที่ยังไม่เผยแพร่ — test ใน Task 4

---

### Task 1: สูตรใน shared + คลิป 90%
**Files:** Modify `src/shared/points.ts`, `src/client/components/VideoQuestionsEditor.tsx` (hint ใช้ค่าคงที่) · Test `tests/exp-rules.test.ts`

**Produces:** `assignmentExp(reward: number, score: number, max: number, late: boolean): number` · `examExp(category: 'quiz'|'midterm'|'final'|'other', score: number | null, max: number): number` · `EXP_SOURCES` เพิ่ม `'exam'` (label `สอบ`, icon `📝`) · `VIDEO_WATCH_RATIO = 0.9`

- [ ] เขียน test: `assignmentExp(25,10,10,false)=25`, `(25,6,10,false)=15`, `(25,0,10,false)=5`, `(25,10,10,true)=13`, `(25,0,10,true)=3`; `examExp('quiz',8,10)=10`, `('quiz',7.9,10)=5`, `('quiz',4.9,10)=0`, `('final',16,20)=20`, `('midterm',10,20)=10`, `('other',10,10)=0`, `('quiz',null,10)=0`
- [ ] รัน `npx vitest run tests/exp-rules.test.ts` → FAIL
- [ ] implement + เพิ่ม `'exam'` ใน enum `pointEvents.source` (schema.ts, ไม่มี migration โครงสร้าง) + อัปเดต comment งบ EXP
- [ ] รัน test ผ่าน · ปรับ tests/videos ที่อิง 70% · commit

### Task 2: งานได้ EXP ตามคะแนน
**Files:** Modify `src/server/assignments/service.ts` (`gradeSubmission`, `setOnTime`, `recordPaper`), `src/client/pages/TeacherAssignmentForm.tsx:169`, `src/client/pages/TeacherGrade.tsx:235` · Test `tests/assignments-teacher.test.ts`, `tests/exp-rules.test.ts`

- [ ] test: ตรวจ 6/10 รางวัล 25 → +15; ตรวจใหม่เป็น 10 → รวม 25 (ไม่ซ้ำ); สลับเป็นสาย→ 13; paper 0 คะแนน → 5 · แก้ test เดิม 8/10 รางวัล 30 → 24 ต่องาน
- [ ] FAIL → implement: ใช้ `assignmentExp` และ `onConflictDoUpdate({ target: [source, refId], set: { delta } })` ทั้งตรวจและ paper; `setOnTime` ใช้ `s.score ?? a.maxScore`
- [ ] ข้อความหน้าครู: "EXP ตามสัดส่วนคะแนน (ส่งแล้วได้อย่างน้อย 20%) · ส่งสายได้ครึ่ง" และหน้าตรวจแสดง `+N EXP` ของคะแนนที่กรอก
- [ ] PASS · commit

### Task 3: EXP สอบ
**Files:** Create `src/server/scores/examExp.ts` · Modify `src/server/scores/service.ts` (`updateScoreItem`, `setPublished`, `saveScore`, `importScores`, `setImprovementBonus`, `deleteScoreItem`, `recomputeBonus`) · Test `tests/exam-exp.test.ts`

**Produces:** `syncExamExp(db: Db, itemId: string, t?: number): Promise<void>` — อ่านรายการ+คะแนนทั้งรายการ; ถ้าไม่ published/ไม่พบ/หมวด other → ลบ event `exam:<itemId>:%`; ไม่งั้น upsert delta>0 (คง createdAt เดิม) และลบที่ delta=0 · batch ทีละ ≤40

- [ ] test (ผ่าน API ครู): quiz เต็ม 10 ยังไม่เผยแพร่ → 0 EXP; เผยแพร่ → 8 คะแนน +10, 6 คะแนน +5; แก้เป็น 4 → 0; ปิดเผยแพร่ → หาย; เปิดใหม่+ลบรายการ → หาย; เปลี่ยนหมวดเป็น midterm → +20; หมวด other → 0; เรียก sync 2 ครั้ง EXP ไม่ซ้ำ; makeup `saveScore` ได้ EXP; source label `สอบ` ใน `/api/student/exp` bySource
- [ ] FAIL → implement + เรียกท้ายทุกเส้นทาง (`saveScore` sync รายการนั้นและรายการถัดไปที่ recomputeBonus)
- [ ] PASS · commit

### Task 4: backfill
**Files:** Create migration ด้วย `npx drizzle-kit generate --custom --name exam_exp_backfill` → `migrations/0045_exam_exp_backfill.sql` · Test `tests/exam-exp.test.ts` (import `?raw` แล้ว `env.DB.exec`/prepare รันกับข้อมูล seed)

- [ ] SQL: `INSERT OR IGNORE INTO point_events` จาก `scores JOIN score_items` ที่ `published=1 AND category<>'other' AND score IS NOT NULL AND absent=0 AND created_at >= coalesce((SELECT max(started_at) FROM terms),0)` ใช้ CASE ตามสูตร, `id = lower(hex(randomblob(16)))`, `created_at = CAST(strftime('%s','now') AS INTEGER)*1000`, เฉพาะ delta>0
- [ ] test: seed published quiz 9/10 (+10), unpublished, other, item ก่อนเทอม → เฉพาะตัวแรกได้ · รันซ้ำไม่ซ้ำ
- [ ] PASS · commit

### Task 5: ตรวจทั้งระบบ
- [ ] `npm run typecheck` (หรือ `npx tsc -b`), `npx vitest run`, e2e ทั้งชุด `npx playwright test --trace off` (แก้ spec ที่อิง EXP/70%)
- [ ] push branch · รีวิวทั้ง branch
