/** ธีมของแอป (จำในเครื่องนี้เท่านั้น): 'classic' = แบบเดิม · 'glass' = Liquid Glass */
export type Theme = 'classic' | 'glass'
const KEY = 'app.theme'

export function getTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'glass' ? 'glass' : 'classic'
  } catch {
    return 'classic'
  }
}

export function applyTheme(t: Theme) {
  if (t === 'glass') document.documentElement.dataset.theme = 'glass'
  else delete document.documentElement.dataset.theme
  // แถบสถานะ iPhone/แอป: สีตามธีม
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'glass' ? '#cfe7dc' : '#1f5e46')
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t)
  } catch {
    /* โหมดส่วนตัว: ใช้ได้เฉพาะรอบนี้ */
  }
  applyTheme(t)
}
