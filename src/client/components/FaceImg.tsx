import { useEffect, useState } from 'react'
import { api } from '../api'
import { fileUrl } from '../lib/upload'
import type { ClassFaces } from '../../shared/faces'

/** รูปหน้านักเรียน (วงกลม) · ไม่มีรูป = ตัวอักษรแรกของชื่อเล่น/ชื่อ */
export function FaceImg({ k, name, size = 40, className = '' }: { k: string | null | undefined; name: string; size?: number; className?: string }) {
  const style = { width: size, height: size }
  if (!k)
    return (
      <span aria-hidden style={style} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-stone-200 text-stone-500 font-bold ${className}`}>
        {name.trim().charAt(0) || '?'}
      </span>
    )
  return <img src={fileUrl(k)} alt={`รูปหน้า ${name}`} loading="lazy" style={style} data-testid="face-thumb" className={`shrink-0 rounded-full object-cover bg-stone-100 ${className}`} />
}

/** แผนที่ studentId → key รูปหน้าที่อนุมัติแล้วของทั้งห้อง (ครู) · โหลดไม่ได้ก็แค่ไม่แสดงรูป */
export function useClassFaces(classId: string | null | undefined): Map<string, string> {
  const [map, setMap] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    if (!classId) return
    let live = true
    api<ClassFaces>(`/api/teacher/classes/${classId}/faces`)
      .then((d) => live && setMap(new Map(d.students.filter((s) => s.approvedKey).map((s) => [s.id, s.approvedKey!]))))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [classId])
  return map
}
