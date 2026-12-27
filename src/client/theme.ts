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

/** สีหลักของแอป · เฉดของแต่ละสีอยู่ที่ index.css `:root[data-color=…]` — hex ต้องตรงกับ --color-board
 *  surface = สีพื้นที่ตาเห็น เมื่อไม่ใช่สีเดียวกับ hex (เหลือง: พื้นเหลืองสด ตัวหนังสือสีเข้ม · hex ใช้เป็นสีตัวหนังสือบนพื้นขาว) */
export const COLORS: readonly { v: ThemeColor; label: string; hex: string; surface?: string }[] = [
  { v: 'red', label: 'แดง', hex: '#a3161f' },
  { v: 'yellow', label: 'เหลือง', hex: '#755600', surface: '#f7c927' },
  { v: 'pink', label: 'ชมพู', hex: '#9d2b63' },
  { v: 'green', label: 'เขียว', hex: '#1f5e46' },
  { v: 'orange', label: 'ส้ม', hex: '#b0440a' },
  { v: 'sky', label: 'ฟ้า', hex: '#0a6aa1' },
  { v: 'purple', label: 'ม่วง', hex: '#553c9a' },
  { v: 'teal', label: 'ฟ้าทะเล', hex: '#155e75' },
  { v: 'blue', label: 'น้ำเงิน', hex: '#1e4b8f' },
]
export type ThemeColor = 'red' | 'yellow' | 'pink' | 'green' | 'orange' | 'sky' | 'purple' | 'teal' | 'blue'
export const swatch = (c: ThemeColor) => {
  const x = COLORS.find((y) => y.v === c)!
  return x.surface ?? x.hex
}

/** สีประจำวัน (0 = อาทิตย์ … 6 = เสาร์) */
export const DAYS: readonly { day: string; color: ThemeColor }[] = [
  { day: 'อาทิตย์', color: 'red' },
  { day: 'จันทร์', color: 'yellow' },
  { day: 'อังคาร', color: 'pink' },
  { day: 'พุธ', color: 'green' },
  { day: 'พฤหัสบดี', color: 'orange' },
  { day: 'ศุกร์', color: 'sky' },
  { day: 'เสาร์', color: 'purple' },
]
const THAI = 7 * 3600_000
const DAY = 86400_000
/** วันตามเวลาไทย ไม่ว่าเครื่องตั้งเขตเวลาไหน */
export const dayColor = (now = Date.now()) => DAYS[new Date(now + THAI).getUTCDay()]
export const msToThaiMidnight = (now = Date.now()) => DAY - ((now + THAI) % DAY)

/** ที่ผู้ใช้เลือก (จำในเครื่องนี้): 'auto' = เปลี่ยนตามสีประจำวัน และเป็นค่าเริ่มต้นของคนที่ยังไม่เคยเลือก */
export type ColorChoice = ThemeColor | 'auto'
const COLOR_KEY = 'app.color'

export function getColor(): ColorChoice {
  try {
    const v = localStorage.getItem(COLOR_KEY)
    return COLORS.find((c) => c.v === v)?.v ?? 'auto'
  } catch {
    return 'auto'
  }
}

export function applyColor(choice: ColorChoice) {
  const c = choice === 'auto' ? dayColor().color : choice
  if (c === 'green') delete document.documentElement.dataset.color
  else document.documentElement.dataset.color = c
  // แถบสถานะของมือถือ
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', swatch(c))
}

export function setColor(c: ColorChoice) {
  try {
    localStorage.setItem(COLOR_KEY, c)
  } catch {
    /* โหมดส่วนตัว: ใช้ได้เฉพาะรอบนี้ */
  }
  applyColor(c)
}

/** เปิดแอปค้างข้ามวัน: เปลี่ยนสีตอนเที่ยงคืนไทย และตอนกลับมาที่หน้าจอ (มือถือหยุดนาฬิกาตอนพักจอ) */
export function followDay() {
  const again = () => {
    if (getColor() === 'auto') applyColor('auto')
  }
  const wait = () =>
    window.setTimeout(() => {
      again()
      wait()
    }, msToThaiMidnight() + 1000)
  wait()
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && again())
}
