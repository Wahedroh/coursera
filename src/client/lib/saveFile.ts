import { isIos } from './pwa'

/**
 * บันทึกไฟล์ลงเครื่อง
 * iPhone/iPad: ลิงก์ดาวน์โหลดในแอปที่ติดตั้งไว้จะเปิดไฟล์เต็มจอทับแอป (ไม่มีปุ่มบันทึก ไม่มีปุ่มกลับ)
 *   จึงต้องใช้เมนูแชร์ของเครื่อง (บันทึกไปยังไฟล์ · พิมพ์ · GoodNotes) · เมนูเปิดได้เฉพาะตอนเพิ่งแตะ → ต้องโหลดไฟล์ไว้ก่อน
 * เครื่องอื่น: ลิงก์ดาวน์โหลดปกติ
 */
export const hasShareSheet = () => isIos() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })

export async function fetchAsFile(url: string, name: string): Promise<File> {
  const res = await fetch(url, { credentials: 'include' })
  if (!res.ok) throw new Error('โหลดไฟล์ไม่สำเร็จ')
  const blob = await res.blob()
  return new File([blob], name, { type: blob.type })
}

/** false = เปิดเมนูแชร์ไม่ได้ · กดยกเลิกเองไม่ถือว่าผิดพลาด */
export async function shareFile(file: File): Promise<boolean> {
  try {
    await navigator.share({ files: [file] })
    return true
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError'
  }
}
