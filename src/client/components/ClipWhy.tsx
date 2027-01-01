import { thaiDay, todayBangkok } from '../../shared/attendance'
import { VIDEO_WATCH_RATIO } from '../../shared/points'
import type { StudentVideo } from '../../shared/videos'
import Icon from './Icon'

/** ทำไมต้องดูคลิปนี้: วันที่ไม่ได้มาเรียน · ดูภายในวันไหน (ดูครบแล้วไม่ต้องเตือน) */
export default function ClipWhy({ video: v, className = '' }: { video: Pick<StudentVideo, 'taughtOn' | 'missed' | 'dueOn' | 'percent' | 'rewarded'>; className?: string }) {
  const done = v.rewarded || v.percent >= Math.round(VIDEO_WATCH_RATIO * 100)
  const late = !!v.dueOn && v.dueOn < todayBangkok()
  const due = v.dueOn && !done
  if (!v.taughtOn && !due) return null
  return (
    <div className={`flex flex-wrap gap-1.5 text-xs font-bold ${className}`}>
      {v.taughtOn &&
        (v.missed ? (
          <span className={`rounded-full px-2 py-0.5 ${done ? 'bg-stone-100 text-stone-600' : 'bg-red-100 text-red-800'}`}>วันที่ไม่ได้มาเรียน {thaiDay(v.taughtOn)}</span>
        ) : (
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">เรียนวันที่ {thaiDay(v.taughtOn)}</span>
        ))}
      {due && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
          <Icon n="alarm" /> {late ? `เลยวันที่ครูกำหนด (${thaiDay(v.dueOn!)}) ยังดูได้` : `ดูภายใน ${v.dueOn === todayBangkok() ? 'วันนี้' : thaiDay(v.dueOn!)}`}
        </span>
      )}
    </div>
  )
}
