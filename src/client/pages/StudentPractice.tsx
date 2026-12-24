import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, ApiClientError } from '../api'
import { PRACTICE_EXP, readiness, type PracticeSet } from '../../shared/practice'
import { Button, Card, Chip, ErrorBox, Loading } from '../ui'
import Icon from '../components/Icon'

type Mode = 'step' | 'exam'

/** สนามลองทำ: เลือกชุดและแบบ (ฝึกทีละข้อ / เหมือนสอบจริง) */
export default function StudentPractice() {
  const navigate = useNavigate()
  const [sets, setSets] = useState<PracticeSet[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('step')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<PracticeSet[]>('/api/student/practice')
      .then((s) => {
        setSets(s)
        const first = s.find((x) => x.unfinished) ?? s.find((x) => !x.tries) ?? s[0]
        setPicked(first?.id ?? null)
        setMode(first?.unfinished?.mode ?? (first?.paper ? 'exam' : 'step'))
      })
      .catch((e) => (e instanceof ApiClientError && e.status === 401 ? navigate('/', { replace: true }) : setError(e.message)))
  }, [navigate])

  function pick(s: PracticeSet) {
    setPicked(s.id)
    setMode(s.unfinished?.mode ?? (s.paper ? 'exam' : 'step'))
  }
  async function start(s: PracticeSet) {
    if (s.unfinished && s.unfinished.answered > 0 && s.unfinished.mode !== mode && !window.confirm('มีรอบที่ทำค้างไว้ เริ่มแบบใหม่แล้วรอบนั้นจะหายไป — เริ่มใหม่เลยไหม?')) return
    setBusy(true)
    setError(null)
    try {
      const { id } = await api<{ id: string }>(`/api/student/practice/sets/${s.id}/start`, { body: { mode } })
      navigate(`/me/practice/${id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เริ่มไม่สำเร็จ')
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen max-w-md mx-auto pb-8">
      <header className="bg-board text-white px-5 pt-5 pb-6 rounded-b-3xl">
        <Link to="/me" className="text-sm opacity-85">
          ← หน้าแรก
        </Link>
        <h1 className="text-xl font-extrabold mt-2">
          <Icon n="target" /> สนามลองทำ
        </h1>
        <p className="text-sm opacity-85">ลองได้ไม่จำกัด · ไม่เก็บคะแนน ไม่กระทบเกรด · ทำครบชุดครั้งแรก +{PRACTICE_EXP} EXP</p>
      </header>
      <section className="p-5 flex flex-col gap-3">
        <ErrorBox message={error} />
        {!sets && !error && <Loading />}
        {sets?.length === 0 && (
          <Card className="p-6 text-center">
            <p className="font-bold">ตอนนี้ยังไม่มีชุดให้ลองทำ</p>
            <p className="text-sm text-stone-500">ครูเปิดชุดใหม่เมื่อไร จะขึ้นที่หน้าแรก</p>
          </Card>
        )}
        {sets?.map((s) => {
          const on = picked === s.id
          return (
            <div key={s.id} className={`rounded-2xl border-2 bg-white p-4 flex flex-col gap-3 ${on ? 'border-board' : 'border-line'}`} data-testid="practice-set">
              <button type="button" onClick={() => pick(s)} aria-expanded={on} className="text-left">
                <span className="flex items-start justify-between gap-2">
                  <b className="text-lg leading-snug">{s.title}</b>
                  {s.unfinished ? <Chip tone="amber">ทำค้างอยู่</Chip> : !s.tries && <Chip tone="green">ชุดใหม่</Chip>}
                </span>
                <span className="block text-sm text-stone-500">
                  {s.count} ข้อ{s.paper && ` · ข้อสอบ ${s.paper.pages} หน้า`}
                  {s.first && s.best && ` · ครั้งแรก ${s.first.correct}/${s.first.total} · ดีที่สุด ${s.best.correct}/${s.best.total} · ทำแล้ว ${s.tries} ครั้ง`}
                </span>
                {s.first && (
                  <span className="block text-sm font-bold text-board">
                    ความพร้อมสอบจริง {readiness(s.first).pct}% · {readiness(s.first).label}
                  </span>
                )}
              </button>
              {on && (
                <>
                  {s.paper && (
                    <p className="rounded-xl bg-board-soft px-3 py-2 text-sm">
                      {s.examMinutes ? `จับเวลา ${s.examMinutes} นาที` : 'ไม่จับเวลา'} · ดูข้อสอบบนจอ แล้วกดตอบในกระดาษคำตอบ · ส่งแล้วเห็นคะแนน เฉลย และ % ความพร้อมทันที
                    </p>
                  )}
                  {!s.paper && <div role="radiogroup" aria-label="แบบที่จะทำ" className="flex flex-col gap-2">
                    {(
                      [
                        ['step', 'edit', 'ฝึกทีละข้อ', 'ตอบแล้วรู้ทันทีว่าถูกหรือผิด'],
                        ['exam', 'alarm', 'เหมือนสอบจริง', `จับเวลา ${s.examMinutes} นาที · สลับข้อ · รู้ผลตอนส่ง`],
                      ] as const
                    ).map(([m, icon, label, note]) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={mode === m}
                        onClick={() => setMode(m)}
                        className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left ${mode === m ? 'border-board bg-board-soft' : 'border-line bg-white'}`}
                      >
                        <Icon n={icon} className="text-xl" />
                        <span>
                          <b className="block">{label}</b>
                          <span className="text-sm text-stone-600">{note}</span>
                        </span>
                      </button>
                    ))}
                  </div>}
                  <Button onClick={() => void start(s)} disabled={busy}>
                    {s.unfinished?.mode === mode ? `ทำต่อ (ตอบแล้ว ${s.unfinished.answered}/${s.count})` : s.tries ? 'ทำอีกครั้ง' : 'เริ่มทำ'}
                  </Button>
                </>
              )}
            </div>
          )
        })}
      </section>
    </main>
  )
}
