/** ธีมของแอป (จำในเครื่องนี้เท่านั้น): 'classic' = แบบเดิม · 'glass' = Liquid Glass · 'glass-dark' = Liquid Glass มืด */
export const THEMES = ['classic', 'glass', 'glass-dark'] as const
export type Theme = (typeof THEMES)[number]
const KEY = 'app.theme'

export function getTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return (THEMES as readonly string[]).includes(v ?? '') ? (v as Theme) : 'classic'
  } catch {
    return 'classic'
  }
}

export function applyTheme(t: Theme) {
  if (t === 'classic') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t)
  } catch {
    /* โหมดส่วนตัว: ใช้ได้เฉพาะรอบนี้ */
  }
  applyTheme(t)
}

/** สีหลักของแอป (จำในเครื่องนี้) · เฉดของแต่ละสีอยู่ที่ index.css `:root[data-color=…]` — hex ที่นี่ต้องตรงกับ --color-board */
export const COLORS = [
  { v: 'green', label: 'เขียว', hex: '#1f5e46' },
  { v: 'teal', label: 'ฟ้าทะเล', hex: '#155e75' },
  { v: 'blue', label: 'น้ำเงิน', hex: '#1e4b8f' },
  { v: 'purple', label: 'ม่วง', hex: '#553c9a' },
  { v: 'pink', label: 'ชมพู', hex: '#9d2b63' },
  { v: 'orange', label: 'ส้มอิฐ', hex: '#9a3f12' },
] as const
export type ThemeColor = (typeof COLORS)[number]['v']
const COLOR_KEY = 'app.color'

export function getColor(): ThemeColor {
  try {
    const v = localStorage.getItem(COLOR_KEY)
    return COLORS.find((c) => c.v === v)?.v ?? 'green'
  } catch {
    return 'green'
  }
}

export function applyColor(c: ThemeColor) {
  if (c === 'green') delete document.documentElement.dataset.color
  else document.documentElement.dataset.color = c
  // แถบสถานะของมือถือ
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORS.find((x) => x.v === c)!.hex)
}

export function setColor(c: ThemeColor) {
  try {
    localStorage.setItem(COLOR_KEY, c)
  } catch {
    /* โหมดส่วนตัว: ใช้ได้เฉพาะรอบนี้ */
  }
  applyColor(c)
}
