import type { AvatarConfig } from '../../shared/avatar'
import { characterById, RARITY_LABEL, type Rarity } from '../../shared/characters'
import { characterRows, STAGE_LABEL, type Stage } from '../../shared/evolution'
import { avatarSticker, rowsSticker, STICKER_PAD, type StickerSpec } from '../../shared/sticker'
import { stickerCanvas } from './stickerArt'

/** ข้อมูลบนการ์ดโชว์ — ห้ามมีชื่อจริง ห้อง รหัส หรือโรงเรียน (นักเรียนเป็นผู้เยาว์ · การ์ดแชร์ลงโซเชียล) */
export type ShowcaseData = {
  nickname: string
  avatar: AvatarConfig
  pet: { characterId: string; stage: Stage } | null
  level: number
  badges: { icon: string; title: string }[]
  collected: number
}

export const SHOWCASE_W = 1080
export const SHOWCASE_H = 1920
const NO_NAME = 'นักเรียนผู้ช่วยครู'
const BG: Record<Rarity, [string, string]> = {
  common: ['#1f6f54', '#7fd1b0'],
  rare: ['#1d3f8f', '#7fb0f2'],
  epic: ['#4b2a8f', '#c39bf2'],
  legendary: ['#8a5a00', '#ffd76a'],
}
const FONT = "'Noto Sans Thai', system-ui, sans-serif"

/** วางสติกเกอร์ให้เท้าอยู่ที่ floor · px = ขนาดต่อช่อง */
function drawSticker(g: CanvasRenderingContext2D, spec: StickerSpec, cx: number, floor: number, px: number) {
  const w = (spec.box.w + 2 * STICKER_PAD) * px
  const h = (spec.box.h + 2 * STICKER_PAD) * px
  g.drawImage(stickerCanvas(spec, 4), cx - w / 2, floor - h + STICKER_PAD * px, w, h)
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}

/** วาดการ์ดขนาดสตอรี่ (1080×1920) เป็น PNG */
export async function drawShowcase(d: ShowcaseData): Promise<Blob> {
  await document.fonts?.ready
  const cv = document.createElement('canvas')
  cv.width = SHOWCASE_W
  cv.height = SHOWCASE_H
  const g = cv.getContext('2d')!
  const pet = d.pet ? characterById(d.pet.characterId) : null
  const [top, bottom] = BG[pet?.rarity ?? 'common']
  const grad = g.createLinearGradient(0, 0, 0, SHOWCASE_H)
  grad.addColorStop(0, top)
  grad.addColorStop(1, bottom)
  g.fillStyle = grad
  g.fillRect(0, 0, SHOWCASE_W, SHOWCASE_H)

  // ประกายพื้นหลัง (ตำแหน่งคงที่ — รูปเดิมทุกครั้ง)
  g.fillStyle = 'rgba(255,255,255,0.35)'
  for (let i = 0; i < 40; i++) {
    const x = (i * 263) % SHOWCASE_W
    const y = (i * 397) % 1200
    g.fillRect(x, y, 8 + (i % 3) * 6, 8 + (i % 3) * 6)
  }

  g.textAlign = 'center'
  g.fillStyle = '#ffffff'
  g.font = `800 64px ${FONT}`
  g.fillText(d.nickname.trim() || NO_NAME, SHOWCASE_W / 2, 200)
  g.font = `700 44px ${FONT}`
  g.fillStyle = '#FFE08A'
  g.fillText(`เลเวล ${d.level}`, SHOWCASE_W / 2, 270)

  // เวที: เงา + ตัวละคร + คู่หู
  const floor = 1060
  g.fillStyle = 'rgba(0,0,0,0.22)'
  g.beginPath()
  g.ellipse(SHOWCASE_W / 2, floor + 10, 380, 50, 0, 0, Math.PI * 2)
  g.fill()
  drawSticker(g, avatarSticker(d.avatar), pet ? 330 : SHOWCASE_W / 2, floor, 30)
  // ขนาดช่องคงที่ → ร่างที่โตกว่าดูตัวใหญ่กว่าจริง (ร่างแรก ~260px · ร่างสมบูรณ์ ~430px)
  if (pet && d.pet) drawSticker(g, rowsSticker(characterRows(pet, d.pet.stage), pet.palette), 790, floor, 26)

  // กล่องข้อมูล
  g.fillStyle = 'rgba(255,255,255,0.92)'
  roundRect(g, 80, 1140, SHOWCASE_W - 160, d.badges.length ? 520 : 400, 48)
  g.fillStyle = '#1f2937'
  g.font = `800 50px ${FONT}`
  g.fillText(pet && d.pet ? `${pet.name} · ${STAGE_LABEL[d.pet.stage]}` : 'ยังไม่มีคู่หู', SHOWCASE_W / 2, 1240)
  if (pet) {
    g.font = `600 34px ${FONT}`
    g.fillStyle = '#6b7280'
    g.fillText(`คู่หู${RARITY_LABEL[pet.rarity]}`, SHOWCASE_W / 2, 1295)
  }
  g.font = `700 40px ${FONT}`
  g.fillStyle = '#1f2937'
  g.fillText(`🐾 สะสม ${d.collected} ตัว`, SHOWCASE_W / 2, 1390)
  const icons = d.badges.slice(0, 8).map((x) => x.icon)
  if (icons.length) {
    g.font = `400 72px ${FONT}`
    g.fillText(icons.join(' '), SHOWCASE_W / 2, 1510)
    g.font = `600 32px ${FONT}`
    g.fillStyle = '#6b7280'
    g.fillText(`เหรียญตรา ${d.badges.length} เหรียญ`, SHOWCASE_W / 2, 1585)
  } else {
    g.font = `600 32px ${FONT}`
    g.fillStyle = '#6b7280'
    g.fillText('สะสมเหรียญตราได้จากการมาเรียนและส่งงาน', SHOWCASE_W / 2, 1470)
  }

  g.fillStyle = '#ffffff'
  g.font = `800 40px ${FONT}`
  g.fillText('ผู้ช่วยครู ✦ ห้องเรียนสัตว์วิเศษ', SHOWCASE_W / 2, 1830)

  return new Promise((res, rej) => cv.toBlob((bl) => (bl ? res(bl) : rej(new Error('สร้างรูปไม่สำเร็จ'))), 'image/png'))
}

/** แชร์ด้วยเมนูแชร์ของมือถือ (แนบรูป) · เครื่องที่ไม่รองรับ = ดาวน์โหลดไฟล์ */
export async function shareShowcase(blob: Blob): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], 'my-character.png', { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'shared'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'my-character.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return 'downloaded'
}
