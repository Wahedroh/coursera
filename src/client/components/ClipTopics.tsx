import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { groupTopics, topicName, type ClassProgress } from '../../shared/lessons'
import { MAX_VIDEO_TOPICS } from '../../shared/videos'
import { lessonDateLabel } from '../lib/materials'

/** แผนการสอนของทุกห้อง (พร้อมวันที่ติ๊กว่าสอนแล้ว) · null = กำลังโหลด */
export function useLessonPlans(onError: (e: unknown) => void): ClassProgress[] | null {
  const [plans, setPlans] = useState<ClassProgress[] | null>(null)
  useEffect(() => {
    api<ClassProgress[]>('/api/teacher/lesson-progress').then(setPlans).catch(onError)
  }, [onError])
  return plans
}

/** คลิปนี้สอนหัวข้อไหนในแผนการสอน (เลือกได้หลายหัวข้อ) */
export default function ClipTopics({ plans, classId, value, onChange, otherClasses = [] }: { plans: ClassProgress[] | null; classId: string; value: string[]; onChange: (ids: string[], picked?: string) => void; otherClasses?: { id: string; name: string }[] }) {
  if (!plans) return null
  const plan = plans.find((p) => p.classId === classId)
  if (!plan?.topics.length)
    return (
      <p className="text-sm text-stone-600" data-testid="clip-topics">
        ห้องนี้ยังไม่มีแผนการสอน{' '}
        <Link to="/teacher/lessons" className="font-semibold underline">
          ใส่แผนการสอน
        </Link>{' '}
        แล้วเลือกได้ว่าคลิปนี้เรื่องอะไร
      </p>
    )
  const picked = plan.topics.filter((t) => value.includes(t.id))
  const others = otherClasses.filter((c) => c.id !== classId && plans.find((p) => p.classId === c.id)?.planId !== plan.planId)
  return (
    <div className="flex flex-col gap-1.5" data-testid="clip-topics">
      <label className="text-sm font-semibold">
        เรื่องในแผนการสอน (ไม่บังคับ)
        <select
          className="mt-1 w-full rounded-xl border-2 border-line bg-white px-3 py-2 font-normal"
          value=""
          disabled={picked.length >= MAX_VIDEO_TOPICS}
          onChange={(e) => {
            const t = plan.topics.find((x) => x.id === e.target.value)
            if (t) onChange([...picked.map((x) => x.id), t.id], topicName(t))
          }}
        >
          <option value="">{picked.length ? '+ เพิ่มอีกหัวข้อ' : 'เลือกหัวข้อที่สอนในคลิปนี้'}</option>
          {groupTopics(plan.topics).map((g, gi) => {
            const options = g.topics.map((t, i) => (
              <option key={t.id} value={t.id} disabled={value.includes(t.id)}>
                {gi + 1}.{g.chapter === null ? '' : i + 1} {t.title}
                {t.doneOn ? ` (สอนแล้ว ${lessonDateLabel(t.doneOn)})` : ''}
              </option>
            ))
            return g.chapter === null ? (
              options
            ) : (
              <optgroup key={g.topics[0].id} label={`${gi + 1}. ${g.chapter}`}>
                {options}
              </optgroup>
            )
          })}
        </select>
      </label>
      {picked.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {picked.map((t) => (
            <li key={t.id} className="flex items-center gap-1 rounded-xl bg-board-soft pl-3 text-sm font-semibold">
              {topicName(t)}
              <button type="button" aria-label={`เอาหัวข้อ ${topicName(t)} ออก`} className="min-h-10 min-w-10" onClick={() => onChange(picked.filter((x) => x.id !== t.id).map((x) => x.id))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked.length > 0 && others.length > 0 && <p className="text-xs text-amber-800">{others.map((c) => c.name).join(', ')} ไม่ได้ใช้แผนนี้ คลิปในห้องนั้นจะยังไม่ผูกหัวข้อ</p>}
    </div>
  )
}
