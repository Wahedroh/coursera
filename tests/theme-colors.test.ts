import { describe, expect, it } from 'vitest'
import css from '../src/client/index.css?raw'
import { COLORS, dayColor, DAYS, msToThaiMidnight } from '../src/client/theme'

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const block = (v: string) => (v === 'green' ? css.slice(css.indexOf('@theme {'), css.indexOf('body {')) : (css.match(new RegExp(`:root\\[data-color='${v}'\\] \\{([^}]*)\\}`))?.[1] ?? ''))
const value = (v: string, name: string) => block(v).match(new RegExp(`--color-${name}: (#[0-9a-f]{6})`))?.[1] ?? ''

describe('สีธีม', () => {
  it('มี 9 สี ไม่ซ้ำ', () => {
    expect(new Set(COLORS.map((c) => c.hex)).size).toBe(9)
  })
  it('สีประจำวันตามวันของไทย: เปลี่ยนตอนเที่ยงคืนไทย ไม่ใช่เที่ยงคืนสากล', () => {
    expect(DAYS.map((d) => COLORS.find((c) => c.v === d.color)!.label)).toEqual(['แดง', 'เหลือง', 'ชมพู', 'เขียว', 'ส้ม', 'ฟ้า', 'ม่วง'])
    expect(dayColor(Date.parse('2026-12-27T23:59:59+07:00'))).toEqual({ day: 'อาทิตย์', color: 'red' })
    expect(dayColor(Date.parse('2026-12-28T00:00:00+07:00'))).toEqual({ day: 'จันทร์', color: 'yellow' })
    expect(dayColor(Date.parse('2027-01-02T06:00:00+07:00')).day).toBe('เสาร์')
    expect(msToThaiMidnight(Date.parse('2026-12-27T23:59:00+07:00'))).toBe(60_000)
  })
  it('เหลือง: พื้นเหลืองสด (ตรงกับปุ่ม) ใช้ตัวหนังสือเข้ม อ่านออกทุกชั้น', () => {
    const rule = css.match(/:is\(\.bg-board, \.from-board, \.from-board-2\) \{([^}]*)\}/)![1]
    const v = (n: string) => rule.match(new RegExp(`--${n}: (#[0-9a-f]{6})`))![1]
    expect(v('color-board')).toBe(COLORS.find((c) => c.v === 'yellow')!.surface)
    for (const bg of ['color-board', 'color-board-2', 'board-hi', 'board-lo', 'board-side']) {
      expect(contrast(v('color-white'), v(bg))).toBeGreaterThanOrEqual(7)
      expect(contrast(v('color-amber-200'), v(bg))).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(v('color-amber-950'), v('color-amber-400'))).toBeGreaterThanOrEqual(7)
  })
  it.each(COLORS.map((c) => [c.label, c] as const))('%s: ค่าใน CSS ตรงกับปุ่ม และตัวหนังสืออ่านออก (≥ 4.5)', (_, c) => {
    expect(value(c.v, 'board')).toBe(c.hex)
    expect(contrast('#ffffff', c.hex)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', value(c.v, 'board-2'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(c.hex, value(c.v, 'board-soft'))).toBeGreaterThanOrEqual(4.5)
  })
})
