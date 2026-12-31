# กระดาษคำตอบรายคน เลือกส่วนได้ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** ครูพิมพ์กระดาษคำตอบแยกรายคน โดยเลือกจำนวนข้อปรนัย/อัตนัย/แสดงวิธีทำเอง และตัวอ่านรู้รูปแบบจาก QR

**Architecture:** `layoutOf(parts)` เป็นแหล่งพิกัดเดียว ใช้ทั้งพิมพ์ (svg) อ่าน (measure/classify/items) และตัดภาพ · QR บอก parts · หน้าพิมพ์ใช้ API `/classes/:id/cards` เดิม ไม่แตะเซิร์ฟเวอร์

**Tech Stack:** React 19, TypeScript, vitest, Playwright, qrcode-generator

**Spec:** docs/superpowers/specs/2026-12-31-student-answer-sheet-design.md

## Global Constraints
- สูงสุด: ปรนัย 100 · อัตนัย 15 · วิธีทำ 8 · เกิน 1 หน้า = พิมพ์ไม่ได้
- มุมดำ จุดดำ และ QR_BOX คงเดิม · ตัวเลือก A–E · คะแนนวิธีทำ 0–5
- QR ไม่มีชื่อนักเรียน · ไม่แก้ฐานข้อมูล/เซิร์ฟเวอร์ · ไม่ลงคะแนนจริง
- branch แยก ห้าม push เข้า main

## Review Focus
1. ช่องจำนวนข้อว่าง ทศนิยม ติดลบ หรือเกิน → ไม่พัง ปุ่มพิมพ์ปิด (Task 3)
2. เลือก 0 ทุกส่วน → บอกให้เลือกอย่างน้อย 1 ส่วน (Task 3)
3. ข้อน้อยมาก เช่น วิธีทำ 1 ข้อ หรืออัตนัย 1 ข้อ → ตัวอ่านยังแยกฝน/ไม่ฝนได้ (Task 1)
4. สแกนกระดาษทดลองรุ่นเก่า หรือกระดาษนักเรียนในหน้าทดลอง → บอกเหตุผลชัด (Task 2)
5. รหัสที่ใส่ QR ไม่ได้ ห้องว่าง ชื่อยาว (Task 3)

### Task 1: พิกัดตาม parts, QR และตัวอ่าน
**Files:** `src/shared/omr/{layout,svg,read}.ts`, `tests/omr.test.ts`
**Produces:**
- `type Parts = { mc: number; num: number; work: number }`, `MAX_PARTS`, `layoutOf(p): SheetLayout | null`, `roomFor(p, kind): number | null`
- `studentQr(id, p)`, `trialQr(sheet, p)`, `parseSheetQr(text): SheetCode | null`, `canPrintId(id)`
- `measure(img, map, groups)`, `classify(dark, groups)`, `items(read, groups)`
- [ ] เทสต์: ทุก parts ที่พิมพ์ได้ วงไม่ซ้อน ไม่ล้น ไม่ทับจุดดำ · ขีดจำกัด 100/15/8/70 · QR ไปกลับ · อ่านกลับได้ 4 แบบ
- [ ] ทำให้ผ่าน แล้ว commit

### Task 2: ชุดทดลองแบบใหม่
**Files:** `src/shared/omr/trial.ts`, `src/client/lib/{sheetScanner,scanTrial,sheetQr}.ts`, `src/client/components/SheetCrop.tsx`, `src/client/pages/TeacherScanLab*.tsx`, `tests/omr-sim/browser.ts`, e2e
**Produces:** `trialParts(sheet): Parts` (1–4 = 40/5/2 · 5–6 = 100/0/0 · 7–8 = 0/15/0 · 9 = 0/0/4 · 10 = 0/0/8)
- [ ] จำลองภาพถ่าย: อ่านผิดโดยไม่เตือน = 0 ทุกแบบ · commit

### Task 3: หน้าพิมพ์รายคน
**Files:** Create `src/client/pages/TeacherAnswerSheets.tsx`, `tests/e2e/my-zz-answer-sheets.spec.ts` · Modify `App.tsx`, `ClassMenu.tsx`, `src/shared/overview.ts`
- [ ] e2e: จำนวนหน้า PDF = จำนวนนักเรียน · เปลี่ยนส่วน · เกินหน้า/ว่าง/0 · รายคน · commit

### Task 4: ตรวจทั้งหมด
- [ ] typecheck, vitest, e2e ที่เกี่ยวข้อง, ดูภาพหน้าจริง
