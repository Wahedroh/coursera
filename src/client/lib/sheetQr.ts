import qrcode from 'qrcode-generator'

/** ตาราง QR ของกระดาษคำตอบ (true = จุดดำ) */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'M')
  q.addData(text, 'Alphanumeric')
  q.make()
  const n = q.getModuleCount()
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)))
}
