import type { Page } from '@playwright/test'

/** เมนูครู: จอใหญ่อยู่ที่เมนูข้าง · มือถือ (Pixel 7) อยู่ในแผ่นเมนูจากแถบล่าง */
export async function teacherNav(page: Page, name: string | RegExp) {
  const opts = { name, exact: typeof name === 'string' }
  const side = page.getByRole('navigation', { name: 'เมนูหลัก' })
  if (await side.isVisible()) return side.getByRole('link', opts).click()
  await page.getByRole('button', { name: /^เมนูทั้งหมด/ }).click()
  await page.getByRole('dialog', { name: 'เมนูทั้งหมด' }).getByRole('link', opts).click()
}

/** หน้าห้องเรียน: 4 งานประจำเป็นปุ่มไอคอน ที่เหลืออยู่ใน dropdown "เมนูห้องเรียน ▾" */
const QUICK = ['ตารางทวงงาน', 'คะแนนสอบ', 'เช็กชื่อ', 'ผังห้อง & แต้ม']
export async function classMenu(page: Page, name: string) {
  if (QUICK.includes(name)) return page.getByTestId('class-quick').getByRole('link', { name, exact: true }).click()
  await page.getByRole('button', { name: /^เมนูห้องเรียน/ }).click()
  await page.getByRole('menu', { name: 'เมนูห้องเรียน' }).getByRole('menuitem', { name, exact: true }).click()
}
