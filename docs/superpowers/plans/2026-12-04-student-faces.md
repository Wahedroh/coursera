# รูปหน้านักเรียน Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (Native). Steps use `- [ ]`.

**Goal:** นักเรียนอัปโหลดรูปหน้า → ครูอนุมัติ → ครูเห็นหน้าในเช็กชื่อ/ผังห้อง/โปรไฟล์/ตรวจงาน + ฝึกจำหน้า
**Architecture:** ตาราง `student_faces` (1 แถว/คน: approved/pending) · ไฟล์ R2 `face/<sid>/…` ผ่าน `/api/files?kind=face` · หน้าครูดึงแผนที่หน้าทั้งห้องจาก endpoint เดียวแล้วแสดงด้วย `<FaceImg>`
**Spec:** `docs/superpowers/specs/2026-12-04-student-faces-design.md`

## Global Constraints
- ไฟล์หน้าอ่านได้เฉพาะครู + เจ้าของ · ไฟล์เก่า (pending ที่ถูกแทน/ไม่อนุมัติ/approved ที่ถูกแทน/ลบ) ลบออกจาก R2 ทันที
- นักเรียนตั้ง pending ได้เฉพาะ key ที่ขึ้นต้น `face/<ตัวเอง>/`
- endpoint หน้าทั้งห้อง คืนเฉพาะรูปที่อนุมัติแล้ว (pending ดูได้ที่หน้าอนุมัติเท่านั้น)

## Review Focus
1. นักเรียนคนอื่นเปิดไฟล์หน้าเพื่อน → 404 — Task 1
2. นักเรียนส่ง key ของคนอื่น/ไม่ใช่ face → 400 — Task 1
3. ส่งรูปใหม่ระหว่างรอ → ไฟล์ pending เก่าถูกลบ — Task 1
4. ลบนักเรียน → แถวและไฟล์หน้าหาย — Task 1
5. ครูอนุมัติตอนไม่มี pending → 409 ไม่พัง — Task 1

---
### Task 1: Server
Files: schema + migration 0046 · `src/server/faces/{service,routes}.ts` · `src/shared/faces.ts` · files routes/service (`kind=face`, canRead) · storage breakdown `face` · roster delete · index mount · Test `tests/faces.test.ts`
API:
- `GET /api/student/face` → `MyFace { approvedKey, pendingKey, rejectedAt }`
- `PUT /api/student/face {key}` → pending (+แจ้งครู รวมต่อห้องต่อวัน) · `DELETE /api/student/face`
- `GET /api/teacher/classes/:id/faces` → `ClassFaces { students: { id, no, zipgradeId, name, nickname, approvedKey, pendingKey, pendingAt }[] }`
- `POST /api/teacher/faces/:studentId/approve|reject` · `DELETE /api/teacher/faces/:studentId`
- [ ] tests RED → implement → GREEN → commit

### Task 2: Client
- `lib/image.ts` `cropSquare(file, side=320): Promise<Blob>` · `components/FaceImg.tsx` (`FaceImg`, `useClassFaces(classId)`)
- StudentStats: การ์ดรูปหน้าของฉัน · TeacherFaces (`/teacher/classes/:id/faces`): รออนุมัติ · ทุกคน · ฝึกจำหน้า · ClassMenu เพิ่ม "รูปหน้า & ฝึกจำ"
- หน้าเช็กชื่อ · ผังห้อง · โปรไฟล์ · ตรวจงาน แสดงหน้า
- e2e `tests/e2e/my-faces.spec.ts`: นักเรียนอัปโหลด → ครูอนุมัติ → เห็นในเช็กชื่อ · ฝึกจำหน้า
- [ ] typecheck · e2e RED→GREEN · commit

### Task 3: Verify
- [ ] full vitest + full e2e · final review (fresh reviewer)
