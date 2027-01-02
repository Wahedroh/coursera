export type PhotoInfo = { takenAt: number | null; lat: number | null; lng: number | null }
const NONE: PhotoInfo = { takenAt: null, lat: null, lng: null }

/** เวลาถ่ายและพิกัดที่กล้องฝังไว้ในรูป (JPEG / PNG) — ไม่มีหรืออ่านไม่ได้ = null */
export async function readPhotoInfo(file: Blob): Promise<PhotoInfo> {
  try {
    const v = new DataView(await file.arrayBuffer())
    const at = tiffStart(v)
    return at === null ? NONE : parseTiff(v, at)
  } catch {
    return NONE
  }
}

function tiffStart(v: DataView): number | null {
  if (v.getUint16(0) === 0xffd8) {
    for (let p = 2; p + 10 < v.byteLength && v.getUint8(p) === 0xff; p += 2 + v.getUint16(p + 2)) {
      const marker = v.getUint8(p + 1)
      if (marker === 0xda) return null
      if (marker === 0xe1 && v.getUint32(p + 4) === 0x45786966) return p + 10 // "Exif\0\0"
    }
  } else if (v.getUint32(0) === 0x89504e47) {
    for (let p = 8; p + 12 <= v.byteLength; p += 12 + v.getUint32(p)) if (v.getUint32(p + 4) === 0x65584966) return p + 8 // eXIf
  }
  return null
}

function parseTiff(v: DataView, base: number): PhotoInfo {
  const le = v.getUint16(base) === 0x4949
  const u16 = (p: number) => v.getUint16(p, le)
  const u32 = (p: number) => v.getUint32(p, le)
  /** ตำแหน่งข้อมูลของแต่ละแท็ก */
  const ifd = (offset: number) => {
    const out = new Map<number, { at: number; n: number }>()
    const p = base + offset
    for (let i = 0, count = u16(p); i < count; i++) {
      const e = p + 2 + i * 12
      const n = u32(e + 4)
      const size = n * ([0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][u16(e + 2)] ?? 1)
      out.set(u16(e), { at: size > 4 ? base + u32(e + 8) : e + 8, n })
    }
    return out
  }
  const root = ifd(u32(base + 4))
  const sub = (tag: number) => (root.has(tag) ? ifd(u32(root.get(tag)!.at)) : new Map<number, { at: number; n: number }>())
  const text = (t?: { at: number; n: number }) => (t ? String.fromCharCode(...Array.from({ length: t.n }, (_, i) => v.getUint8(t.at + i))).replace(/\0.*$/s, '').trim() : '')

  const exif = sub(0x8769)
  // DateTimeOriginal "2027:01:02 09:10:33" · OffsetTimeOriginal "+07:00" (ไม่มี = เวลาไทย)
  const d = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)$/.exec(text(exif.get(0x9003)))
  const zone = text(exif.get(0x9011))
  const ms = d ? Date.parse(`${d[1]}-${d[2]}-${d[3]}T${d[4]}${/^[+-]\d\d:\d\d$/.test(zone) ? zone : '+07:00'}`) : NaN

  const gps = sub(0x8825)
  const degrees = (value: number, ref: number, negative: string) => {
    const t = gps.get(value)
    if (!t || t.n !== 3) return NaN
    const [deg, min, sec] = [0, 1, 2].map((i) => {
      const [a, b] = [u32(t.at + i * 8), u32(t.at + i * 8 + 4)]
      return a === 0 ? 0 : a / b
    })
    return (deg + min / 60 + sec / 3600) * (text(gps.get(ref)) === negative ? -1 : 1)
  }
  const lat = degrees(2, 1, 'S')
  const lng = degrees(4, 3, 'W')
  const ok = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
  return { takenAt: Number.isFinite(ms) ? ms : null, lat: ok ? lat : null, lng: ok ? lng : null }
}
