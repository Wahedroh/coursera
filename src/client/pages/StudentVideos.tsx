import { EXP_RULES, VIDEO_WATCH_RATIO } from '../../shared/points'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, ApiClientError } from '../api'
import type { StudentVideo } from '../../shared/videos'
import ClipWhy from '../components/ClipWhy'
import { todayBangkok } from '../../shared/attendance'
import { Card, ErrorBox, Loading } from '../ui'

const GOAL = Math.round(VIDEO_WATCH_RATIO * 100)

export default function StudentVideos() {
  const navigate = useNavigate()
  const [items, setItems] = useState<StudentVideo[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<StudentVideo[]>('/api/student/videos')
      .then(setItems)
      .catch((e) => (e instanceof ApiClientError && e.status === 401 ? navigate('/', { replace: true }) : setError(e.message)))
  }, [navigate])

  // คลิปที่ต้องดู (ไม่ได้มาเรียน/มีกำหนด) และยังไม่ดูครบ ขึ้นก่อน
  const shown = useMemo(() => {
    const today = todayBangkok()
    const rank = (v: StudentVideo) => (v.rewarded || v.percent >= GOAL ? 2 : v.missed || (v.dueOn && v.dueOn >= today) ? 0 : 1)
    return items && [...items].sort((a, b) => Number(rank(a) > 0) - Number(rank(b) > 0))
  }, [items])

  return (
    <main className="min-h-screen max-w-md mx-auto pb-8">
      <header className="bg-board text-white px-5 pt-5 pb-6 rounded-b-3xl">
        <Link to="/me" className="text-sm opacity-85">
          ← งานของฉัน
        </Link>
        <h1 className="text-xl font-extrabold mt-2">คลิปย้อนหลัง</h1>
      </header>
      <section className="p-5 flex flex-col gap-3">
        <ErrorBox message={error} />
        {!items && !error && <Loading />}
        {items?.length === 0 && <p className="text-sm text-stone-500 text-center py-6">ยังไม่มีคลิป</p>}
        {shown?.map((v) => (
          <Link key={v.id} to={`/me/videos/${v.id}`} className="block">
            <Card className="overflow-hidden">
              <div className="relative">
                <img src={`https://i.ytimg.com/vi/${v.youtubeId}/mqdefault.jpg`} alt="" className="w-full aspect-video object-cover bg-stone-200" />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="w-12 h-12 rounded-full bg-black/60 text-white text-xl flex items-center justify-center pl-1">▶</span>
                </span>
                {/* ดูไปแล้วกี่ % (สะสม) */}
                {v.percent > 0 && (
                  <span className="absolute inset-x-0 bottom-0 h-1.5 bg-black/50">
                    <span className={`block h-full ${v.percent >= GOAL ? 'bg-green-500' : 'bg-amber-400'}`} style={{ width: `${v.percent}%` }} />
                  </span>
                )}
              </div>
              <div className="p-3 flex flex-col gap-1">
                <div className="flex justify-between items-start gap-2">
                  <h3 className="font-bold">{v.title}</h3>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${v.rewarded ? 'bg-board-soft text-board' : 'bg-amber-100 text-amber-800'}`}>
                    {v.rewarded ? '✓ ได้ EXP แล้ว' : `+${EXP_RULES.video} EXP`}
                  </span>
                </div>
                {v.topics.length > 0 && <p className="text-sm text-stone-600">เรื่อง: {v.topics.join(', ')}</p>}
                <ClipWhy video={v} />
                {v.percent > 0 && v.percent < GOAL && !v.rewarded && <p className="text-sm font-semibold text-amber-800">ดูแล้ว {v.percent}% · แตะเพื่อดูต่อ</p>}
                {v.description && <p className="text-sm text-stone-500 line-clamp-2">{v.description}</p>}
              </div>
            </Card>
          </Link>
        ))}
      </section>
    </main>
  )
}
