import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import type { ScanBook, ScanSheet, SheetInput, SheetSaved } from '../../shared/scanScore'
import { fileUrl } from './upload'

export type SaveInput = Omit<SheetInput, 'overwrite' | 'scanned'> & { overwrite?: boolean; scanned?: boolean }

/** ภาพกระดาษที่เพิ่งสแกนในแท็บนี้ (ใช้ทันทีโดยไม่ต้องรออัปโหลด) */
const images = new Map<string, string>()
export const sheetImage = (itemId: string, studentId: string) => images.get(`${itemId}:${studentId}`)
/** ภาพที่เพิ่งสแกน หรือรูปที่เก็บไว้ในระบบ (หมดอายุแล้ว = ไม่มี) */
export const imageOf = (itemId: string, s: ScanSheet) => sheetImage(itemId, s.studentId) ?? (s.photo ? fileUrl(s.photo) : undefined)
export const keepImage = (itemId: string, studentId: string, url: string) => void images.set(`${itemId}:${studentId}`, url)

/** data:image/jpeg;base64,… → ไฟล์ */
function jpegOf(url: string): Blob {
  const bin = atob(url.slice(url.indexOf(',') + 1))
  return new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: 'image/jpeg' })
}

/** เฉลย รายชื่อ และกระดาษที่สแกนแล้วของรายการคะแนน + บันทึกทีละแผ่น */
export function useScanBook(itemId: string, handle: (e: unknown) => string | null) {
  const [book, setBook] = useState<ScanBook | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** รูปที่อัปโหลดไม่สำเร็จ (คะแนนลงแล้ว) */
  const [photoFailed, setPhotoFailed] = useState<string[]>([])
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
    async (studentId: string, input: SaveInput): Promise<SheetSaved> => {
      const r = await api<SheetSaved>(`/api/teacher/score-items/${itemId}/scan/sheets/${studentId}`, { method: 'PUT', body: input })
      setBook((b) => b && { ...b, sheets: [...b.sheets.filter((s) => s.studentId !== studentId), r.sheet], students: b.students.map((s) => (s.id === studentId ? { ...s, ...r.student } : s)) })
      return r
    },
    [itemId],
  )
  /** เก็บรูปกระดาษหลังลงคะแนนแล้ว · พลาดก็ไม่กระทบคะแนน กดส่งใหม่ได้ */
  const savePhoto = useCallback(
    async (studentId: string) => {
      const image = sheetImage(itemId, studentId)
      if (!image) return
      try {
        const res = await fetch(`/api/teacher/score-items/${itemId}/scan/sheets/${studentId}/photo`, { method: 'PUT', credentials: 'include', headers: { 'content-type': 'image/jpeg' }, body: jpegOf(image) })
        if (!res.ok) throw new Error(String(res.status))
        const { photo } = (await res.json()) as { photo: string }
        setPhotoFailed((l) => l.filter((x) => x !== studentId))
        setBook((b) => b && { ...b, sheets: b.sheets.map((s) => (s.studentId === studentId ? { ...s, photo } : s)) })
      } catch {
        setPhotoFailed((l) => [...l.filter((x) => x !== studentId), studentId])
      }
    },
    [itemId],
  )
  const remove = useCallback(
    async (studentId: string) => {
      const student = await api<SheetSaved['student']>(`/api/teacher/score-items/${itemId}/scan/sheets/${studentId}`, { method: 'DELETE' })
      images.delete(`${itemId}:${studentId}`)
      setPhotoFailed((l) => l.filter((x) => x !== studentId))
      setBook((b) => b && { ...b, sheets: b.sheets.filter((s) => s.studentId !== studentId), students: b.students.map((s) => (s.id === studentId ? { ...s, ...student } : s)) })
    },
    [itemId],
  )
  return { book, error, load, save, savePhoto, photoFailed, remove }
}
