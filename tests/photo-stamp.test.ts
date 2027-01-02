import { describe, expect, it } from 'vitest'
import { readPhotoInfo } from '../src/client/lib/exif'
import { photoTime, stampLines } from '../src/client/lib/stamp'
import { jpegGps, jpegSouthWest, pngTime } from './fixtures/exif-photos'

const blob = (b64: string) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])
const at = (s: string) => Date.parse(`${s}+07:00`)
const NONE = { takenAt: null, lat: null, lng: null }

describe('อ่านเวลาและพิกัดจากรูป', () => {
  it('JPEG: เวลา + พิกัด · เขตเวลาอื่น ซีกใต้/ตะวันตก big-endian · PNG: เวลา', async () => {
    const a = await readPhotoInfo(blob(jpegGps))
    expect(a.takenAt).toBe(at('2027-01-02T09:12:33'))
    expect(a.lat).toBeCloseTo(6.541, 5)
    expect(a.lng).toBeCloseTo(101.280100, 5)
    expect(await readPhotoInfo(blob(jpegSouthWest))).toEqual({ takenAt: at('2027-01-02T09:12:33'), lat: -6.5, lng: -101.25 })
    expect(await readPhotoInfo(blob(pngTime))).toEqual({ takenAt: at('2027-01-02T09:50:00'), lat: null, lng: null })
  })
  it('รูปไม่มีข้อมูล ไฟล์เสีย ไฟล์ถูกตัด = ไม่มี (ไม่พัง)', async () => {
    for (const b of [new Blob([]), new Blob(['hello world']), new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xda, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])]), blob(jpegGps).slice(0, 90)]) expect(await readPhotoInfo(b)).toEqual(NONE)
  })
})

describe('เวลาที่แปะ', () => {
  const now = at('2027-01-02T09:15:00')
  const info = (takenAt: number | null) => ({ ...NONE, takenAt })
  it('กล้องฝังเวลา → ใช้เวลานั้น · รูปเก่าไม่ใช้ตำแหน่งตอนนี้', () => {
    expect(photoTime(info(now - 60_000), now, false, now)).toEqual({ at: now - 60_000, taken: true, live: true })
    expect(photoTime(info(now - 3600_000), now, true, now)).toEqual({ at: now - 3600_000, taken: true, live: false })
  })
  it('ไม่มีเวลาในรูป: ปุ่มถ่ายรูป = เพิ่งถ่าย · เลือกรูป = รู้แค่เวลาของไฟล์', () => {
    expect(photoTime(info(null), now - 2000, true, now)).toEqual({ at: now - 2000, taken: true, live: true })
    // คอมไม่มีกล้อง ปุ่มถ่ายรูปเปิดตัวเลือกไฟล์ → ไฟล์เก่า
    expect(photoTime(info(null), now - 86400_000, true, now)).toMatchObject({ taken: false, live: false })
    expect(photoTime(info(null), now, false, now)).toMatchObject({ taken: false, live: false })
  })
  it('ข้อความ', () => {
    expect(stampLines({ at: now, taken: true }, 'ถ่ายเมื่อ', { lat: 6.541, lng: 101.2801, accuracy: 12.4 })).toEqual(['ถ่ายเมื่อ 2 ม.ค. 2570 09:15 น.', 'พิกัด 6.541000, 101.280100 (±12 ม.)'])
    expect(stampLines({ at: now, taken: false }, 'แคปเมื่อ', null)).toEqual(['เวลาของไฟล์ 2 ม.ค. 2570 09:15 น.'])
  })
})
