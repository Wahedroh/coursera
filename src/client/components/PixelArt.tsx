import { useEffect, useState } from 'react'
import { DEFAULT_AVATAR, HAND_ITEMS, OFFHAND_ITEMS, type AvatarConfig, type HandItem, type OffhandItem } from '../../shared/avatar'
import { characterById } from '../../shared/characters'
import { eggItemById, itemKey } from '../../shared/eggItems'
import { characterRows, STAGE_LABEL, type Stage } from '../../shared/evolution'
import { avatarSticker, itemSticker, rowsSticker, STICKER_PAD, type StickerSpec } from '../../shared/sticker'
import { cachedSticker, loadSticker, stickerScale } from '../lib/stickerArt'

const EGG = ['...kkkk...', '..kwwwwk..', '.kwwbwwwk.', '.kwwwwbwk.', 'kwbwwwwwwk', 'kwwwwbwwwk', 'kwwbwwwwwk', 'kwwwwwwbwk', '.kwwwwwwk.', '..kkkkkk..']
const EGG_PAL: Record<string, string> = { k: '#8a5b00', w: '#FFF8E7', b: '#7EC8E3' }

/** สติกเกอร์นูน · กรอบเท่าตัวละคร (size px ต่อช่อง) ส่วนขอบขาวกับเงาล้นออกนอกกรอบเล็กน้อย */
function Sticker({ id, spec, size, label }: { id: string; spec: StickerSpec; size: number; label: string }) {
  const m = stickerScale(size)
  const key = `${m}|${id}`
  // เปลี่ยนชุดระหว่างแต่งตัว: ค้างภาพเดิมไว้จนภาพใหม่เสร็จ (ไม่กะพริบ)
  const [src, setSrc] = useState(() => cachedSticker(key))
  useEffect(() => {
    let on = true
    loadSticker(key, () => spec, m)
      .then((u) => on && setSrc(u))
      .catch(() => {})
    return () => {
      on = false
    }
    // spec สร้างจาก id เดียวกันเสมอ จึงดูแค่ key
  }, [key, m])
  const { w, h } = spec.box
  const pad = STICKER_PAD * size
  return (
    <span role="img" aria-label={label} data-ready={src ? '' : undefined} className="relative inline-block shrink-0 align-bottom" style={{ width: w * size, height: h * size }}>
      {src && <img src={src} alt="" aria-hidden draggable={false} className="pointer-events-none absolute max-w-none" style={{ left: -pad, top: -pad, width: w * size + 2 * pad, height: h * size + 2 * pad }} />}
    </span>
  )
}

/** stage 2–3 = ร่างวิวัฒนาการ (ภาพใหญ่ขึ้นเอง ขนาด px ต่อช่องเท่าเดิม) */
export function CharacterArt({ id, size = 5, stage = 1 }: { id: string; size?: number; stage?: Stage }) {
  const c = characterById(id)
  if (!c) return null
  return <Sticker id={`c:${id}:${stage}`} spec={rowsSticker(characterRows(c, stage), c.palette)} size={size} label={stage === 1 ? c.name : `${c.name} ${STAGE_LABEL[stage]}`} />
}

export function EggArt({ size = 6 }: { size?: number }) {
  return <Sticker id="egg" spec={rowsSticker(EGG, EGG_PAL)} size={size} label="ไข่" />
}

/** ตัวละครแต่งเองของนักเรียน · กรอบขยายเองเมื่อมีชุดพิเศษ/อุปกรณ์ล้นออกนอกตัว · ชุดพิเศษขอบทอง */
export function AvatarArt({ config, size = 6, label = 'ตัวละครของฉัน' }: { config: AvatarConfig; size?: number; label?: string }) {
  const { pet: _, ...look } = config
  return <Sticker id={`a:${JSON.stringify(look)}`} spec={avatarSticker(config)} size={size} label={label} />
}

/** ภาพของแถมจากไข่: อุปกรณ์ (เฉพาะตัวของ) · ชุดพิเศษ (ใส่บนตัวละครเริ่มต้น) · ตัวละครลึกลับ */
export function ItemArt({ id, size = 4 }: { id: string; size?: number }) {
  const it = eggItemById(id)
  if (!it) return null
  const key = itemKey(id)
  if (it.kind === 'secret') return <CharacterArt id={key} size={size} />
  if (it.kind === 'outfit') return <AvatarArt config={{ ...DEFAULT_AVATAR, job: key as AvatarConfig['job'] }} size={Math.max(2, size - 2)} label={it.name} />
  const spec = itemSticker(it.kind === 'hand' ? HAND_ITEMS[key as HandItem].px : OFFHAND_ITEMS[key as OffhandItem].px, key === 'book')
  return <Sticker id={`i:${id}`} spec={spec} size={Math.max(2, Math.floor((size * 10) / Math.max(spec.box.w, spec.box.h)))} label={it.name} />
}
