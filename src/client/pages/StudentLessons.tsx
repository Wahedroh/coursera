import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, ApiClientError } from '../api'
import { groupTopics, type LessonClip, type StudentLessonPage as Data } from '../../shared/lessons'
import Icon from '../components/Icon'
import LessonBar from '../components/LessonBar'
import { lessonDateLabel } from '../lib/materials'
import { Card, ErrorBox, Loading } from '../ui'

/** คลิปย้อนหลังของหัวข้อ: กดไปดูได้เลย */
function ClipLinks({ clips }: { clips: LessonClip[] }) {
  return (
    <div className="flex flex-col gap-1.5 pb-2 pl-11 pr-2">
      {clips.map((c) => (
        <Link key={c.id} to={`/me/videos/${c.id}?from=lessons`} className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-line bg-white px-3 py-1.5">
          <Icon n="video" className="shrink-0" />
          <span className="min-w-0 flex-1 break-words text-sm font-semibold">{clips.length > 1 ? c.title : 'ดูคลิปย้อนหลัง'}</span>
          {(c.done || c.percent > 0) && <span className={`shrink-0 text-xs font-bold ${c.done ? 'text-ok' : 'text-amber-800'}`}>{c.done ? '✓ ดูแล้ว' : `ดูแล้ว ${c.percent}%`}</span>}
        </Link>
      ))}
    </div>
  )
}

/** นักเรียนดูว่าห้องของเราเรียนถึงไหนแล้ว (ดูอย่างเดียว ครูเป็นคนติ๊ก) */
export default function StudentLessons() {
  const navigate = useNavigate()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  // ค่าเริ่มต้นเปิดเฉพาะเรื่องที่กำลังเรียน
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  useEffect(() => {
    api<Data>('/api/student/lessons')
      .then(setData)
      .catch((e) => (e instanceof ApiClientError && e.status === 401 ? navigate('/', { replace: true }) : setError(e.message)))
  }, [navigate])

  const clipsOf = (topics: { id: string }[]) => data?.clips.filter((c) => topics.some((t) => c.topicIds.includes(t.id))) ?? []
  const row = (t: Data['topics'][number], no: string) => {
    const next = t.id === data?.nextId
    const clips = clipsOf([t])
    return (
      <li key={t.id} className={`rounded-xl ${next ? 'bg-board-soft' : ''}`}>
        <div className="flex min-h-12 items-center gap-3 px-2 py-2">
          <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${t.doneOn ? 'bg-ok text-white' : next ? 'border-2 border-board' : 'border-2 border-stone-300'}`}>
            {t.doneOn && '✓'}
          </span>
          <span className="min-w-0 flex-1 break-words">
            <span className={t.doneOn || next ? 'font-semibold' : 'text-stone-600'}>
              {no} {t.title}
            </span>
            {t.doneOn && <span className="block text-xs text-stone-500">เรียนแล้ว {lessonDateLabel(t.doneOn)}</span>}
          </span>
          {next && <span className="shrink-0 text-xs font-bold text-board">ต่อไป</span>}
        </div>
        {clips.length > 0 && <ClipLinks clips={clips} />}
      </li>
    )
  }

  return (
    <main className="min-h-screen max-w-md mx-auto pb-8">
      <header className="bg-board text-white px-5 pt-5 pb-6 rounded-b-3xl">
        <Link to="/me" className="text-sm opacity-85">
          ← หน้าแรก
        </Link>
        <h1 className="text-xl font-extrabold mt-2">เนื้อหาที่เรียน</h1>
      </header>
      <section className="p-5 flex flex-col gap-4">
        <ErrorBox message={error} />
        {!data && !error && <Loading />}
        {data && !data.total && <p className="py-6 text-center text-sm text-stone-500">ครูยังไม่ได้ใส่เนื้อหาของห้องนี้</p>}
        {data && data.total > 0 && (
          <>
            <Card className="p-4 flex flex-col gap-2">
              <b className="text-lg">
                {data.nextId ? `ห้องเราเรียนแล้ว ${data.done} จาก ${data.total} หัวข้อ` : `เรียนครบทั้ง ${data.total} หัวข้อแล้ว 🎉`}
              </b>
              <LessonBar done={data.done} total={data.total} />
            </Card>
            <Card className="p-2">
              <ul data-testid="student-lessons">
                {groupTopics(data.topics).map((g, gi) => {
                  if (g.chapter === null) return row(g.topics[0], `${gi + 1}.`)
                  const done = g.topics.filter((t) => t.doneOn).length
                  const all = done === g.topics.length
                  const id = g.topics[0].id
                  const open = toggled[id] ?? g.topics.some((t) => t.id === data.nextId)
                  return (
                    <li key={id}>
                      <button type="button" aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 rounded-xl px-2 py-2 text-left" onClick={() => setToggled((x) => ({ ...x, [id]: !open }))}>
                        <span className="min-w-0 flex-1 break-words font-extrabold">
                          {gi + 1}. {g.chapter}
                          {!open && clipsOf(g.topics).length > 0 && <span className="block text-xs font-semibold text-stone-600">มีคลิปย้อนหลัง {clipsOf(g.topics).length} คลิป</span>}
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${all ? 'bg-ok-soft text-ok' : 'bg-stone-100 text-stone-600'}`}>{all ? '✓ เรียนจบแล้ว' : `${done}/${g.topics.length}`}</span>
                        <span aria-hidden className="shrink-0 text-stone-500">
                          {open ? '▴' : '▾'}
                        </span>
                      </button>
                      {open && <ul className="ml-3 border-l-2 border-line pl-1">{g.topics.map((t, i) => row(t, `${gi + 1}.${i + 1}`))}</ul>}
                    </li>
                  )
                })}
              </ul>
            </Card>
          </>
        )}
      </section>
    </main>
  )
}
