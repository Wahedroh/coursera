import { sha256Hex } from '../auth/crypto'

/** สิ่งที่ฝังใน token ของ connector: รู้แค่ว่าเป็นครู + ลายนิ้วมือรหัสผ่าน (เปลี่ยนรหัส = token เดิมใช้ไม่ได้) */
export type TeacherProps = { kind: 'teacher'; pw: string }

export async function passwordStamp(env: { TEACHER_PASSWORD_HASH: string }): Promise<string> {
  return (await sha256Hex(env.TEACHER_PASSWORD_HASH)).slice(0, 16)
}
