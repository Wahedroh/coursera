import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { StudentAnnouncement } from '../../shared/announcements'
import { Card } from '../ui'
import Icon from './Icon'

/** ประกาศของครู: ที่ยังไม่อ่านอยู่ใน "วันนี้ต้องทำ" กด "รับทราบ" แล้วย้ายไปรายการที่อ่านแล้ว · items = null ระหว่างโหลด */
export function useAnnouncements() {
  const [items, setItems] = useState<StudentAnnouncement[] | null>(null)
  // กดรับทราบแล้ว: ผลโหลดที่มาช้ากว่า (เน็ตช้า/โหลดซ้ำ) ต้องไม่ทำให้ปุ่มกลับมา
  const acked = useRef(new Set<string>())
  useEffect(() => {
    let live = true
    api<StudentAnnouncement[]>('/api/student/announcements')
      .then((xs) => live && setItems(xs.map((x) => (acked.current.has(x.id) ? { ...x, read: true } : x))))
      .catch(() => live && setItems((xs) => xs ?? []))
    return () => {
      live = false
    }
  }, [])
  const ack = useCallback(async (id: string) => {
    const mark = (read: boolean) => setItems((xs) => xs && xs.map((x) => (x.id === id ? { ...x, read } : x)))
    acked.current.add(id)
    mark(true)
    await api(`/api/student/announcements/${id}/read`, { body: {} }).catch(() => {
      acked.current.delete(id)
      mark(false)
    })
  }, [])
  return { items, ack }
}

/** ประกาศที่อ่านแล้ว: เห็นหัวข้อ แตะเพื่อเปิดอ่านซ้ำ */
export default function ReadAnnouncements({ items }: { items: StudentAnnouncement[] }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!items.length) return null
  return (
    <section className="flex flex-col gap-2" aria-label="ประกาศที่อ่านแล้ว">
      {items.map((a) => (
        <button key={a.id} type="button" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)} className="text-left">
          <Card className="px-3 py-2 text-sm">
            <span className="text-stone-500">
              <Icon n="megaphone" /> {a.pinned && <><Icon n="pin" />{' '}</>}
            </span>
            <b>{a.title}</b>
            {open === a.id && a.body && <p className="mt-1 whitespace-pre-line text-stone-600">{a.body}</p>}
          </Card>
        </button>
      ))}
    </section>
  )
}
