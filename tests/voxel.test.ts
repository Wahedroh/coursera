import { describe, expect, it } from 'vitest'
import { avatarBounds, avatarPixels, DEFAULT_AVATAR, HAIR_STYLES, HAND_IDS, HEADWEAR, JOB_IDS, OFFHAND_IDS, SKINS, type AvatarConfig } from '../src/shared/avatar'
import { CHARACTERS, SECRET_CHARACTERS } from '../src/shared/characters'
import { characterRows } from '../src/shared/evolution'
import { avatarModel, bake, extent, itemModel, lit, quads, rowsModel, YAW } from '../src/shared/voxel'

const A = DEFAULT_AVATAR
const cell = (c: AvatarConfig, x: number, y: number, z: number) => avatarModel(c).cells.get(`${x},${y},${z}`)
const eyes = (c: AvatarConfig) => avatarModel(c).decals.filter((d) => d.color === '#231A33').length

describe('ตัวละครบล็อก 3 มิติ', () => {
  it('ทุกชุด × เพศ × ทรงผม/หมวก มีตาครบสองข้าง และตาอยู่บนผิวหน้าสุดของหัว', () => {
    for (const job of JOB_IDS)
      for (const gender of ['m', 'f'] as const) {
        const c = { ...A, job, gender }
        expect(eyes(c)).toBe(2)
        // ไม่มีบล็อกบังหน้าตา
        for (const x of [4, 7]) expect(cell(c, x, 5, 3)).toBeUndefined()
      }
    for (const hair of HAIR_STYLES) for (const headwear of HEADWEAR) expect(eyes({ ...A, hair, headwear })).toBe(2)
  })

  it('พิกเซลหน้าเดิมถูกลบ (ไม่เหลือแว่นเป็นแถบดำหรือปากเป็นหนวด)', () => {
    const c = { ...A, glasses: true }
    for (const [x, y] of [[4, 5], [5, 5], [6, 5], [7, 5], [5, 7], [6, 7]]) expect(cell(c, x, y, 2)).toBe(SKINS[0])
    expect(avatarModel(c).decals.some((d) => d.side === 'right')).toBe(true)
  })

  it('ด้านหลังศีรษะเป็นผม ผ้าคลุมคลุมรอบหัว', () => {
    expect(cell({ ...A, hairColor: 2 }, 5, 5, -3)).toBe('#A8743A')
    const h: AvatarConfig = { ...A, gender: 'f', headwear: 'hijab_long', headwearColor: 7 }
    for (const y of [3, 5, 7, 9]) expect(cell(h, 5, y, -3)).toBe('#2E7D5B')
    expect(cell(h, 5, 5, 2)).toBe(SKINS[0])
  })

  it('ผมชี้/มวยผมไม่ทะลุหมวก', () => {
    for (const hair of ['spiky', 'bun'] as const)
      for (const c of [{ ...A, hair, job: 'engineer' as const }, { ...A, hair, headwear: 'kopiah' as const }]) {
        const top = [...avatarModel(c).cells].filter(([k]) => Number(k.split(',')[1]) <= 1)
        expect(top.some(([, col]) => col === '#4E3524')).toBe(false)
      }
  })

  it('ถืออุปกรณ์แล้วตัวละครยังครบ มือยื่นมาข้างหน้า', () => {
    const bare = avatarModel(A).cells
    for (const hand of HAND_IDS) {
      const held = avatarModel({ ...A, hand }).cells
      expect(held.size).toBeGreaterThan(bare.size)
      expect(held.get('9,12,1')).toBe(SKINS[0])
    }
    for (const offhand of OFFHAND_IDS) expect(avatarModel({ ...A, offhand }).cells.get('2,12,1')).toBe(SKINS[0])
  })

  it('หมุนครบรอบ: ด้านหน้าเห็นตา ด้านหลังไม่เห็น', () => {
    const art = bake(avatarModel(A))
    const marks = (yaw: number) => quads(art, yaw).filter((q) => !q.block).length
    expect(marks(YAW)).toBeGreaterThan(4)
    expect(marks(Math.PI)).toBe(0)
    // หน้าตรง/หลังตรงเห็นครบทุกช่องของตัว · มุมเฉียงเห็นมากกว่านั้น (มีด้านข้างด้วย)
    const blocks = (yaw: number) => quads(art, yaw).filter((q) => q.block).length
    const body = avatarPixels(A).length
    for (const yaw of [0, Math.PI]) expect(blocks(yaw)).toBeGreaterThanOrEqual(body)
    for (const yaw of [0.5, 1, 2, 2.6, 3.7, 4.3, 5.2, 5.8]) expect(blocks(yaw)).toBeGreaterThan(blocks(0))
  })

  it('ลำดับวาดถูก: บล็อกหน้าวาดทีหลังบล็อกหลังในแนวเดียวกัน', () => {
    // เสา 2 ต้นหน้า-หลัง
    const art = bake({ cells: new Map([['0,0,0', '#111111'], ['0,0,3', '#EEEEEE']]), decals: [], box: { x: 0, y: 0, w: 1, h: 1 }, shadow: null })
    const last = (yaw: number) => quads(art, yaw).at(-1)!.color
    const dark = (c: string) => Number(c.match(/\d+/)![0]) < 120
    expect(dark(last(0.1))).toBe(false)
    expect(dark(last(Math.PI + 0.1))).toBe(true)
  })

  it('ภาพพอดีกรอบเดิม (ล้นไม่เกิน 2 ช่องครึ่งต่อข้าง)', () => {
    for (const job of JOB_IDS) {
      const c = { ...A, job }
      const b = avatarBounds(avatarPixels(c))
      const e = extent(bake(avatarModel(c)), YAW)
      expect(-e.y0 * 0.92).toBeLessThan(b.h + 2)
      expect(Math.max(-e.x0, e.x1) * 0.92).toBeLessThan(b.w / 2 + 2.5)
    }
  })

  it('สัตว์ทุกตัวทุกร่างและอุปกรณ์ทุกชิ้นวาดได้', () => {
    for (const c of [...CHARACTERS, ...SECRET_CHARACTERS]) for (const s of [1, 2, 3] as const) expect(quads(bake(rowsModel(characterRows(c, s), c.palette)), YAW).length).toBeGreaterThan(50)
    for (const id of [...HAND_IDS, ...OFFHAND_IDS]) expect(itemModel(id).cells.size).toBeGreaterThan(5)
  })

  it('แสง: สว่างเข้าหาขาว มืดเข้าหาน้ำเงินเข้ม', () => {
    expect(lit('#808080', 1)).toBe('rgb(128,128,128)')
    expect(lit('#808080', 2)).toBe('rgb(255,255,255)')
    expect(lit('#808080', 0)).toBe('rgb(30,22,66)')
  })
})
