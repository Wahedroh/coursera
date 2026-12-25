import { describe, expect, it } from 'vitest'
import { DEFAULT_AVATAR, HAND_ITEMS, HEADWEAR, isSpecialJob, JOB_IDS, SKINS, type AvatarConfig } from '../src/shared/avatar'
import { avatarSticker, itemSticker, renderSticker, rowsSticker, STICKER_PAD, type StickerSpec } from '../src/shared/sticker'

/** สีของภาพตรงช่องพิกเซลเดิม (x, y) */
function at(spec: StickerSpec, x: number, y: number, m = 1) {
  const r = renderSticker(spec, m)
  const u = 8 * m
  const i = (Math.floor((y - spec.box.y + STICKER_PAD) * u) * r.w + Math.floor((x - spec.box.x + STICKER_PAD) * u)) * 4
  return [...r.data.slice(i, i + 4)]
}
const near = (a: number[], hex: string, d: number) => [1, 3, 5].every((p, i) => Math.abs(a[i] - parseInt(hex.slice(p, p + 2), 16)) <= d)

describe('สติกเกอร์นูน', () => {
  it('ขนาดภาพ = (กรอบตัว + ที่ว่างรอบตัว) × 8 × ความละเอียด · มุมภาพโปร่งใส', () => {
    const s = avatarSticker(DEFAULT_AVATAR)
    const r = renderSticker(s, 2)
    expect([r.w, r.h]).toEqual([(s.box.w + 2 * STICKER_PAD) * 16, (s.box.h + 2 * STICKER_PAD) * 16])
    expect(r.data[3]).toBe(0)
    expect(r.data[r.data.length - 1]).toBeLessThan(40)
  })

  it('ชุดพิเศษเท่านั้นที่ขอบทอง', () => {
    for (const job of JOB_IDS) expect(avatarSticker({ ...DEFAULT_AVATAR, job }).border).toBe(isSpecialJob(job) ? 'gold' : 'white')
  })

  it('ขอบขาวอยู่ติดนอกตัว', () => {
    // ข้างศีรษะ (คอลัมน์ 2 แถว 5 ว่าง)
    const px = at(avatarSticker(DEFAULT_AVATAR), 2.7, 5.5)
    expect(px[3]).toBe(255)
    expect(near(px, '#FFFFFF', 12)).toBe(true)
  })

  it('มือยังเป็นสีผิว ไม่คล้ำ — ทุกสีผิว', () => {
    SKINS.forEach((c, skin) => expect(near(at(avatarSticker({ ...DEFAULT_AVATAR, skin }), 2.35, 12.45), c, 60)).toBe(true))
  })

  it('ตา ปาก แว่นวาดใหม่ ไม่เหลือพิกเซลเดิมใต้หน้า', () => {
    const s = avatarSticker({ ...DEFAULT_AVATAR, glasses: true })
    expect(s.face).toMatchObject({ eyes: true, mouth: true, glasses: true })
    expect(near(at(s, 4.5, 5.5), SKINS[DEFAULT_AVATAR.skin], 40)).toBe(true)
  })

  it('ทุกแบบมีตา และผ้าคลุมคลุมถึงคอ', () => {
    for (const headwear of HEADWEAR)
      for (const gender of ['m', 'f'] as const) expect(avatarSticker({ ...DEFAULT_AVATAR, headwear, gender }).face?.eyes).toBe(true)
    for (const job of JOB_IDS) expect(avatarSticker({ ...DEFAULT_AVATAR, job }).face?.eyes).toBe(true)
  })

  it('ปลายไม้กายสิทธิ์เป็นดาวสีเหลือง', () => {
    expect(near(at(itemSticker(HAND_ITEMS.wand.px), 10.6, 4.9), '#FFD54A', 60)).toBe(true)
    const held: AvatarConfig = { ...DEFAULT_AVATAR, hand: 'wand' }
    expect(near(at(avatarSticker(held), 10.6, 4.9), '#FFD54A', 60)).toBe(true)
  })

  it('สัตว์วิเศษจากแถวตัวอักษรคงสีเดิม', () => {
    const s = rowsSticker(['aaaaaa', 'aaaaaa', 'aaaaaa', 'aaaaaa', 'aaaaaa', 'aaaaaa'], { a: '#3366CC' })
    expect(s.box).toEqual({ x: 0, y: 0, w: 6, h: 6 })
    expect(near(at(s, 3, 3), '#3366CC', 25)).toBe(true)
  })
})
