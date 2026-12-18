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
