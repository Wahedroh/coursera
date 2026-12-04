/** รูปหน้าของนักเรียนเอง */
export type MyFace = { approvedKey: string | null; pendingKey: string | null; rejectedAt: number | null }
/** รูปหน้าทั้งห้อง (ครู) — approvedKey = ใช้อยู่ · pendingKey = รอครูอนุมัติ */
export type ClassFaces = {
  className: string
  students: { id: string; no: number; zipgradeId: string; name: string; nickname: string; approvedKey: string | null; pendingKey: string | null; pendingAt: number | null }[]
}
/** ขนาดรูปหน้าที่ย่อฝั่งเครื่องก่อนอัปโหลด (สี่เหลี่ยมจัตุรัส) */
export const FACE_SIDE = 320
export const isFaceKeyOf = (studentId: string, key: string) => key.startsWith(`face/${studentId}/`) && !key.includes('..')
