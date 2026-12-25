import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import type { PracticeSet } from '../../shared/practice'
import Icon from './Icon'

/** หน้าแรกนักเรียน: ครูเปิดข้อสอบจำลองให้ลองทำ (ไม่มีชุดที่เปิด = ไม่แสดง) */
export default function StudentPracticeCard() {
  const [sets, setSets] = useState<PracticeSet[]>([])
  useEffect(() => {
    api<PracticeSet[]>('/api/student/practice')
      .then(setSets)
      .catch(() => {})
  }, [])
  if (!sets.length) return null
  const fresh = sets.filter((s) => !s.tries && !s.unfinished).length
  const doing = sets.some((s) => s.unfinished)
  return (
    <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-col gap-2" data-testid="practice-card">
      <b className="text-lg">
        <Icon n="target" /> สนามลองทำ
        {fresh > 0 && <span className="ml-2 rounded-full bg-board-soft px-2.5 py-0.5 text-xs font-bold text-board">ใหม่ {fresh} ชุด</span>}
      </b>
      <p className="text-sm text-stone-600">ครูเปิดให้ลอง {sets.length} ชุด · ยังไม่เรียนก็ลองได้ ไม่เก็บคะแนน</p>
      <Link to="/me/practice" className="rounded-2xl bg-board px-4 py-3 text-center font-bold text-white shadow-[0_3px_0_var(--board-deep)]">
        {doing ? 'ทำต่อ' : 'ลองทำข้อสอบ'}
      </Link>
    </section>
  )
}
