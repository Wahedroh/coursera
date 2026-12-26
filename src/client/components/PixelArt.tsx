import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { avatarBounds, avatarPixels, DEFAULT_AVATAR, type AvatarConfig, type HandItem, type OffhandItem } from '../../shared/avatar'
import { characterById } from '../../shared/characters'
import { eggItemById, itemKey } from '../../shared/eggItems'
import { characterRows, STAGE_LABEL, type Stage } from '../../shared/evolution'
import { avatarModel, bake, itemModel, roundModel, rowsModel, YAW, type VoxelArt } from '../../shared/voxel'
import { cachedPicture, drawVoxels, FIT, loadPicture, voxelScale } from '../lib/voxelArt'

const EGG = ['...kkkk...', '..kwwwwk..', '.kwwbwwwk.', '.kwwwwbwk.', 'kwbwwwwwwk', 'kwwwwbwwwk', 'kwwbwwwwwk', 'kwwwwwwbwk', '.kwwwwwwk.', '..kkkkkk..']
const EGG_PAL: Record<string, string> = { w: '#FFF8E7', b: '#7EC8E3' }

/** ภาพบล็อก 3 มิติ · กรอบเท่าตัวละคร (size px ต่อช่อง) เท้าอยู่ขอบล่าง ส่วนเงากับมุมบล็อกล้นออกนอกกรอบเล็กน้อย */
function Blocks({ id, w, h, art, size, label }: { id: string; w: number; h: number; art: () => VoxelArt; size: number; label: string }) {
  const s = voxelScale(size)
  const key = `${s}|${id}`
  // เปลี่ยนชุด: ค้างภาพเดิมไว้จนภาพใหม่เสร็จ (ไม่กะพริบ)
  const [pic, setPic] = useState(() => cachedPicture(key))
  useEffect(() => {
    let on = true
    loadPicture(key, art, s)
      .then((p) => on && setPic(p))
      .catch(() => {})
    return () => {
      on = false
    }
    // art สร้างจาก id เดียวกันเสมอ จึงดูแค่ key
  }, [key, s])
  const u = size * FIT
  return (
    <span role="img" aria-label={label} className="relative inline-block shrink-0 align-bottom" style={{ width: w * size, height: h * size }}>
      {pic && (
        <img
          src={pic.url}
          alt=""
          aria-hidden
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{ left: (w * size) / 2 + pic.x * u, top: h * size + (pic.y - 0.6) * u, width: pic.w * u, height: pic.h * u }}
        />
      )}
    </span>
  )
}

/** stage 2–3 = ร่างวิวัฒนาการ (ภาพใหญ่ขึ้นเอง ขนาด px ต่อช่องเท่าเดิม) */
export function CharacterArt({ id, size = 5, stage = 1 }: { id: string; size?: number; stage?: Stage }) {
  const c = characterById(id)
  if (!c) return null
  const rows = characterRows(c, stage)
  return <Blocks id={`c:${id}:${stage}`} w={rows[0].length} h={rows.length} art={() => bake(rowsModel(rows, c.palette))} size={size} label={stage === 1 ? c.name : `${c.name} ${STAGE_LABEL[stage]}`} />
}

export function EggArt({ size = 6 }: { size?: number }) {
  return <Blocks id="egg" w={EGG[0].length} h={EGG.length} art={() => bake(roundModel(EGG, EGG_PAL, '#FBEFD2'))} size={size} label="ไข่" />
}

/** ตัวละครแต่งเองของนักเรียน · กรอบขยายเองเมื่อมีชุดพิเศษ/อุปกรณ์ล้นออกนอกตัว */
export function AvatarArt({ config, size = 6, label = 'ตัวละครของฉัน' }: { config: AvatarConfig; size?: number; label?: string }) {
  const { pet: _, ...look } = config
  const b = avatarBounds(avatarPixels(config))
  return <Blocks id={`a:${JSON.stringify(look)}`} w={b.w} h={b.h} art={() => bake(avatarModel(config))} size={size} label={label} />
}

/** ตัวละครที่หมุนดูรอบตัวได้: ลากซ้ายขวา หรือกดปุ่ม · children = สัตว์คู่ใจที่ยืนข้าง ๆ */
export function SpinAvatar({ config, size, label = 'ตัวละครของฉัน', children }: { config: AvatarConfig; size: number; label?: string; children?: ReactNode }) {
  const { pet: _, ...look } = config
  const id = JSON.stringify(look)
  const art = useMemo(() => bake(avatarModel(config)), [id])
  const cv = useRef<HTMLCanvasElement>(null)
  const yaw = useRef(YAW)
  const drag = useRef<{ x: number; yaw: number } | null>(null)
  const anim = useRef(0)
  const { w, h } = art.box
  // ที่ว่างรอบตัว: หมุนแล้วของในมือกวาดออกด้านข้าง
  const pad = size * 3
  const W = w * size + 2 * pad
  const H = h * size + 2 * pad
  const draw = () => {
    const el = cv.current
    if (!el) return
    const r = Math.min(3, window.devicePixelRatio || 1)
    const g = el.getContext('2d')!
    g.setTransform(r, 0, 0, r, 0, 0)
    g.clearRect(0, 0, W, H)
    drawVoxels(g, art, W / 2, H - pad - size * 0.55, size * FIT, yaw.current)
  }
  useEffect(() => {
    const el = cv.current!
    const r = Math.min(3, window.devicePixelRatio || 1)
    el.width = Math.round(W * r)
    el.height = Math.round(H * r)
    draw()
  }, [art, size])
  useEffect(() => () => cancelAnimationFrame(anim.current), [])
  function turn(by: number) {
    cancelAnimationFrame(anim.current)
    const [from, t0] = [yaw.current, performance.now()]
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 350
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms))
      yaw.current = from + by * (1 - (1 - k) ** 3)
      draw()
      if (k < 1) anim.current = requestAnimationFrame(step)
    }
    anim.current = requestAnimationFrame(step)
  }
  const btn = 'grid h-11 w-11 place-items-center rounded-full border-2 border-line bg-white text-lg font-bold'
  return (
    <div className="flex flex-col items-center">
      <div className="flex items-end gap-1">
        <div className="relative" style={{ width: w * size, height: h * size }}>
          <canvas
            ref={cv}
            role="img"
            aria-label={label}
            className="absolute max-w-none cursor-grab touch-pan-y select-none active:cursor-grabbing"
            style={{ left: -pad, top: -pad, width: W, height: H }}
            onPointerDown={(e) => {
              cancelAnimationFrame(anim.current)
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, yaw: yaw.current }
            }}
            onPointerMove={(e) => {
              if (!drag.current) return
              yaw.current = drag.current.yaw + (e.clientX - drag.current.x) / 60
              draw()
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          />
        </div>
        {children}
      </div>
      <div className="relative mt-4 flex items-center gap-2">
        <button type="button" aria-label="หมุนตัวละครไปทางซ้าย" className={btn} onClick={() => turn(-Math.PI / 4)}>
          ↺
        </button>
        <span className="text-xs text-stone-600">ลากเพื่อหมุน</span>
        <button type="button" aria-label="หมุนตัวละครไปทางขวา" className={btn} onClick={() => turn(Math.PI / 4)}>
          ↻
        </button>
      </div>
    </div>
  )
}

/** ภาพของแถมจากไข่: อุปกรณ์ (เฉพาะตัวของ) · ชุดพิเศษ (ใส่บนตัวละครเริ่มต้น) · ตัวละครลึกลับ */
export function ItemArt({ id, size = 4, stage = 1 }: { id: string; size?: number; stage?: Stage }) {
  const it = eggItemById(id)
  if (!it) return null
  const key = itemKey(id)
  if (it.kind === 'secret') return <CharacterArt id={key} size={stage === 3 ? size - 1 : size} stage={stage} />
  if (it.kind === 'outfit') return <AvatarArt config={{ ...DEFAULT_AVATAR, job: key as AvatarConfig['job'] }} size={Math.max(2, size - 2)} label={it.name} />
  const model = itemModel(key as HandItem | OffhandItem)
  const { w, h } = model.box
  return <Blocks id={`i:${id}`} w={w} h={h} art={() => bake(model)} size={Math.max(2, Math.floor((size * 10) / Math.max(w, h)))} label={it.name} />
}
