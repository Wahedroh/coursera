import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { ALL_DOTS, CORNER_SIZE, CORNERS, DOT_SIZE, SHEET_H, SHEET_W } from '../../src/shared/omr/layout'

/** กดสร้าง + ดาวน์โหลด PDF แล้วแปลงทุกหน้าเป็นภาพขาวดำ 96 จุดต่อนิ้ว (พิกัดเดียวกับแบบกระดาษ) */
export async function sheetPdfPages(page: Page) {
  await page.getByRole('button', { name: /^สร้าง PDF เพื่อพิมพ์/ }).click()
  const got = page.waitForEvent('download')
  const link = page.getByRole('link', { name: 'ดาวน์โหลด PDF' })
  await expect(link).toBeVisible({ timeout: 60_000 })
  // ชื่อไฟล์ภาษาไทยอ่านจากลิงก์ (Chromium ในเครื่องทดสอบแปลงชื่อเป็น download)
  const name = (await link.getAttribute('download'))!
  await link.click()
  const file = await got
  const dir = mkdtempSync(join(tmpdir(), 'sheet-'))
  const pdf = join(dir, 'a.pdf')
  await file.saveAs(pdf)
  if (process.env.SHOT) copyFileSync(pdf, `${process.env.SHOT}-${name.replace(/\s/g, '_')}`)
  execFileSync('pdftoppm', ['-r', '96', '-gray', pdf, join(dir, 'p')])
  const pages = readdirSync(dir).filter((f) => f.endsWith('.pgm')).sort().map((f) => {
    const b = readFileSync(join(dir, f))
    const [head, w, h] = /^P5\s+(\d+)\s+(\d+)\s+\d+\s/.exec(b.subarray(0, 40).toString('latin1'))!
    const at = (x: number, y: number) => b[head.length + Math.round(y) * Number(w) + Math.round(x)]
    return { w: Number(w), h: Number(h), at }
  })
  return { name, pages, bytes: readFileSync(pdf).length }
}

/** A4 พอดี: มุมดำและจุดดำครบทุกจุด ตรงพิกัดในแบบ (คลาดไม่เกิน 3 จุด) */
export function expectExactA4(p: { w: number; h: number; at: (x: number, y: number) => number }) {
  expect(Math.abs(p.w - SHEET_W)).toBeLessThanOrEqual(1)
  expect(Math.abs(p.h - SHEET_H)).toBeLessThanOrEqual(1)
  for (const [list, size] of [[CORNERS, CORNER_SIZE], [ALL_DOTS, DOT_SIZE]] as const)
    for (const c of list)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        expect(p.at(c.x + dx * (size / 2 - 3), c.y + dy * (size / 2 - 3)), `ดำที่ ${c.x},${c.y}`).toBeLessThan(80)
        expect(p.at(c.x + dx * (size / 2 + 3), c.y + dy * (size / 2 + 3)), `ขาวรอบ ${c.x},${c.y}`).toBeGreaterThan(200)
      }
}
