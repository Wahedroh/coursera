import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, ApiClientError } from '../api'
import type { PaperRow, StudentPaper as Paper } from '../../shared/scanScore'
import { fileUrl } from '../lib/upload'
import { PART_NAME } from '../components/PartsFields'
import { Card, ErrorBox, Loading } from '../ui'

type Mark = 'right' | 'part' | 'wrong' | 'skip'
const markOf = (r: PaperRow): Mark => (r.got === null ? 'skip' : r.got >= r.full ? 'right' : r.got > 0 ? 'part' : 'wrong')
const LOOK: Record<Mark, { icon: string; word: string; box: string; dot: string }> = {
  right: { icon: '✓', word: 'ถูก', box: 'border-line bg-white', dot: 'bg-ok text-white' },
  part: { icon: '½', word: 'ได้บางส่วน', box: 'border-amber-300 bg-amber-50', dot: 'bg-amber-500 text-white' },
  wrong: { icon: '✕', word: 'ผิด', box: 'border-red-200 bg-red-50', dot: 'bg-red-600 text-white' },
  skip: { icon: '–', word: 'ไม่นับคะแนน', box: 'border-line bg-stone-50', dot: 'bg-stone-400 text-white' },
}

/** นักเรียนดูผลรายข้อจากกระดาษคำตอบของตัวเอง (ครูเป็นคนเปิดให้ดู) */
export default function StudentPaper() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState<Paper | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [onlyWrong, setOnlyWrong] = useState(false)

  useEffect(() => {
    api<Paper>(`/api/student/scores/${id}/paper`)
      .then(setData)
      .catch((e) => (e instanceof ApiClientError && e.status === 401 ? navigate('/', { replace: true }) : setError(e.message)))
  }, [id, navigate])

  const counted = data?.rows.filter((r) => r.got !== null && r.kind !== 'work') ?? []
  const right = counted.filter((r) => markOf(r) === 'right').length
  const missed = data?.rows.filter((r) => ['part', 'wrong'].includes(markOf(r))).length ?? 0
  const row = (r: PaperRow) => {
    const m = LOOK[markOf(r)]
    return (
      <li key={r.q} className={`flex min-h-12 items-center gap-2 rounded-xl border px-2.5 py-1.5 ${m.box}`} data-testid={`paper-${r.q}`}>
        <span role="img" aria-label={m.word} className={`flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${m.dot}`}>
          {m.icon}
        </span>
        <span className="min-w-0 flex-1 leading-tight text-stone-900">
          <span className="text-xs text-stone-600">ข้อ {r.q}</span>
          {r.kind === 'work' ? (
            <b className="block tabular-nums">
              {r.got ?? '–'}
              <span className="text-xs font-semibold text-stone-600">/{r.full} คะแนน</span>
            </b>
          ) : (
            <b className="block break-words">{r.mine ? r.mine.replace('-', '−') : <span className="text-sm font-semibold text-stone-600">ไม่ได้ตอบ</span>}</b>
          )}
          {r.key && markOf(r) !== 'right' && (
            <span className="block text-sm text-stone-700">
              เฉลย <b>{r.key}</b>
            </span>
          )}
          {markOf(r) === 'skip' && <span className="block text-xs text-stone-600">ไม่นับคะแนน</span>}
        </span>
      </li>
    )
  }

  return (
    <main className="min-h-screen max-w-md mx-auto pb-8">
      <header className="bg-board text-white px-5 pt-5 pb-6 rounded-b-3xl">
        <Link to="/me/scores" className="text-sm opacity-85">
          ← คะแนนสอบ
        </Link>
        <h1 className="text-xl font-extrabold mt-2 break-words">{data?.title ?? 'ผลรายข้อ'}</h1>
        {data?.set && <p className="text-sm opacity-85">ข้อสอบชุด {data.set}</p>}
      </header>
      <section className="p-5 flex flex-col gap-4">
        <ErrorBox message={error} />
        {!data && !error && <Loading />}
        {data && (
          <>
            <Card className="p-4">
              <p className="text-sm text-stone-600">คะแนนในกระดาษ</p>
              <p className="text-3xl font-extrabold text-board tabular-nums" data-testid="paper-raw">
                {data.raw}
                <span className="text-base font-semibold text-stone-500">/{data.total}</span>
              </p>
              {counted.length > 0 && (
                <p className="text-sm">
                  ตอบถูก {right} จาก {counted.length} ข้อ
                </p>
              )}
            </Card>
            {missed > 0 && (
              <label className="flex min-h-11 items-center gap-2 font-semibold">
                <input type="checkbox" className="size-5" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} />
                ดูเฉพาะข้อที่เสียคะแนน ({missed} ข้อ)
              </label>
            )}
            {(['mc', 'num', 'work'] as const).map((kind) => {
              const rows = data.rows.filter((r) => r.kind === kind && (!onlyWrong || ['part', 'wrong'].includes(markOf(r))))
              return (
                rows.length > 0 && (
                  <section key={kind} className="flex flex-col gap-2" aria-label={PART_NAME[kind]}>
                    <h2 className="font-bold">{PART_NAME[kind]}</h2>
                    <ul className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">{rows.map(row)}</ul>
                  </section>
                )
              )
            })}
            {data.photo && (
              <details className="rounded-xl border border-line bg-white p-3">
                <summary className="min-h-8 cursor-pointer font-bold">ดูรูปกระดาษของฉัน</summary>
                <img src={fileUrl(data.photo)} alt="กระดาษคำตอบของฉัน" loading="lazy" className="mt-2 w-full rounded-lg border border-line" />
              </details>
            )}
            <p className="text-xs text-stone-600">ถ้าเห็นว่าอ่านผิด ให้แจ้งครู พร้อมบอกเลขข้อ</p>
          </>
        )}
      </section>
    </main>
  )
}
