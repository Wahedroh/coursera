import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import type { ScanBook, SheetInput, SheetSaved } from '../../shared/scanScore'

/** ภาพกระดาษที่เพิ่งสแกน: อยู่ในหน่วยความจำของแท็บนี้เท่านั้น ไม่ส่งขึ้นระบบ (ปิดแอปแล้วหาย) */
const images = new Map<string, string>()
export const sheetImage = (itemId: string, studentId: string) => images.get(`${itemId}:${studentId}`)
export const keepImage = (itemId: string, studentId: string, url: string) => void images.set(`${itemId}:${studentId}`, url)

/** เฉลย รายชื่อ และกระดาษที่สแกนแล้วของรายการคะแนน + บันทึกทีละแผ่น */
export function useScanBook(itemId: string, handle: (e: unknown) => string | null) {
  const [book, setBook] = useState<ScanBook | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(
    () =>
      api<ScanBook>(`/api/teacher/score-items/${itemId}/scan`)
        .then((b) => {
          setBook(b)
          setError(null)
        })
        .catch((e) => setError(handle(e))),
    [itemId, handle],
  )
  useEffect(() => void load(), [load])
  const save = useCallback(
    async (studentId: string, input: Omit<SheetInput, 'overwrite'> & { overwrite?: boolean }): Promise<SheetSaved> => {
      const r = await api<SheetSaved>(`/api/teacher/score-items/${itemId}/scan/sheets/${studentId}`, { method: 'PUT', body: input })
      setBook((b) => b && { ...b, sheets: [...b.sheets.filter((s) => s.studentId !== studentId), r.sheet], students: b.students.map((s) => (s.id === studentId ? { ...s, ...r.student } : s)) })
      return r
    },
    [itemId],
  )
  return { book, error, load, save }
}
