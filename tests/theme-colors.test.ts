import { describe, expect, it } from 'vitest'
import css from '../src/client/index.css?raw'
import { COLORS } from '../src/client/theme'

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
  it('มี 6 สี ไม่ซ้ำ', () => {
    expect(new Set(COLORS.map((c) => c.hex)).size).toBe(6)
  })
  it.each(COLORS.map((c) => [c.label, c] as const))('%s: ค่าใน CSS ตรงกับปุ่ม และตัวหนังสืออ่านออก (≥ 4.5)', (_, c) => {
    expect(value(c.v, 'board')).toBe(c.hex)
    expect(contrast('#ffffff', c.hex)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', value(c.v, 'board-2'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(c.hex, value(c.v, 'board-soft'))).toBeGreaterThanOrEqual(4.5)
  })
})
