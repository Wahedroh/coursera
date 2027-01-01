import { useEffect, useId, useState } from 'react'
import { api } from '../api'
import { STATUS_LABEL, thaiDay, todayBangkok } from '../../shared/attendance'
import type { MissedRoster, VideoAudience } from '../../shared/videos'

export type ClipPlan = { taughtOn: string; audience: VideoAudience; dueOn: string }
export const NO_PLAN: ClipPlan = { taughtOn: '', audience: 'all', dueOn: '' }
export const planBody = (p: ClipPlan) => ({ taughtOn: p.taughtOn || null, audience: p.taughtOn ? p.audience : ('all' as const), dueOn: p.dueOn || null })

const input = 'border-2 border-line rounded-xl px-3 py-2 bg-white'

/** คลิปของวันไหน · ใครต้องดู (ดูจากการเช็กชื่อ) · ดูภายในวันไหน */
export default function ClipPlanFields({ classId, value, onChange, manyClasses = false }: { classId: string; value: ClipPlan; onChange: (v: ClipPlan) => void; manyClasses?: boolean }) {
  const uid = useId()
  const { taughtOn } = value
  const [roster, setRoster] = useState<(MissedRoster & { date: string }) | null>(null)
  useEffect(() => {
    if (!taughtOn) return
    let live = true
    api<MissedRoster>(`/api/teacher/classes/${classId}/missed?date=${taughtOn}`)
      .then((r) => live && setRoster({ ...r, date: taughtOn }))
      .catch(() => live && setRoster(null))
    return () => {
      live = false
    }
  }, [classId, taughtOn])
  const r = roster && roster.date === taughtOn ? roster : null

  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-3" data-testid="clip-plan">
      <legend className="px-1 text-sm font-semibold">ใครต้องดู และดูภายในเมื่อไหร่ (ไม่บังคับ)</legend>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm font-semibold">
          <span className="block">เรียนเรื่องนี้วันที่</span>
          {/* เลือกวันครั้งแรก = แจ้งเฉพาะคนที่ไม่ได้มา (เปลี่ยนเป็นทั้งห้องได้) */}
          <input type="date" className={input} value={taughtOn} onChange={(e) => onChange({ ...value, taughtOn: e.target.value, audience: !e.target.value ? 'all' : taughtOn ? value.audience : 'absent' })} />
        </label>
        <label className="text-sm font-semibold">
          <span className="block">ควรดูภายในวันที่</span>
          <input type="date" className={input} min={value.dueOn && value.dueOn < todayBangkok() ? undefined : todayBangkok()} value={value.dueOn} onChange={(e) => onChange({ ...value, dueOn: e.target.value })} />
        </label>
      </div>
      {taughtOn && (
        <div className="flex flex-col gap-1.5 text-sm">
          <div role="radiogroup" aria-label="ใครต้องดู" className="flex flex-wrap gap-2">
            {(
              [
                ['absent', 'เฉพาะคนที่ไม่ได้มาเรียนวันนั้น'],
                ['all', 'ทั้งห้อง'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className={`flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 font-semibold ${value.audience === k ? 'border-board bg-board-soft' : 'border-line bg-white'}`}>
                <input type="radio" name={`${uid}-audience`} checked={value.audience === k} onChange={() => onChange({ ...value, audience: k })} />
                {label}
              </label>
            ))}
          </div>
          {r && (
            <p className="text-stone-600" data-testid="clip-missed">
              {!r.checked ? (
                <>ห้องนี้ยังไม่ได้เช็กชื่อวันที่ {thaiDay(taughtOn)} เช็กแล้วระบบจะแจ้งคนที่ขาดให้เองภายใน 1 ชั่วโมง</>
              ) : r.students.length ? (
                <>
                  ไม่ได้มาเรียน <b>{r.students.length} คน</b>: {r.students.map((s) => `${s.nickname || s.name.split(' ')[0]} (${STATUS_LABEL[s.status]})`).join(', ')}
                </>
              ) : (
                <>วันที่ {thaiDay(taughtOn)} มาเรียนครบทุกคน</>
              )}
            </p>
          )}
          {manyClasses && <p className="text-xs text-stone-500">เลือกหลายห้อง: ใช้วันเดียวกันทุกห้อง ห้องที่เรียนคนละวันให้กด “แก้” ในหน้าคลิปของห้องนั้น</p>}
        </div>
      )}
      {value.dueOn && <p className="text-xs text-stone-500">ระบบเตือนเฉพาะคนที่ยังดูไม่ครบ เวลา 17:00 น. ของวันก่อนหน้าและวันสุดท้าย เลยวันแล้วยังดูและได้ EXP ตามปกติ</p>}
    </fieldset>
  )
}
