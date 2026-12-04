import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { FaceImg } from '../components/FaceImg'
import { fileUrl } from '../lib/upload'
import type { ClassFaces } from '../../shared/faces'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

type Stu = ClassFaces['students'][number]
const label = (s: Stu) => `${s.name}${s.nickname ? ` (${s.nickname})` : ''}`
const fmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** รูปหน้านักเรียนรายห้อง: อนุมัติรูปใหม่ · ดูหน้าทุกคน · ฝึกจำหน้า */
export default function TeacherFaces() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [data, setData] = useState<ClassFaces | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [practice, setPractice] = useState(false)

  const load = useCallback(() => {
    api<ClassFaces>(`/api/teacher/classes/${id}/faces`)
      .then(setData)
      .catch((e) => setError(handle(e)))
  }, [id, handle])
  useEffect(load, [load])

  async function act(s: Stu, what: 'approve' | 'reject' | 'delete') {
    if (what === 'delete' && !confirm(`ลบรูปหน้าของ ${s.name}?`)) return
    setBusy(s.id)
    setError(null)
    try {
      await api(what === 'delete' ? `/api/teacher/faces/${s.id}` : `/api/teacher/faces/${s.id}/${what}`, what === 'delete' ? { method: 'DELETE' } : { body: { key: s.pendingKey } })
      load()
    } catch (e) {
      setError(handle(e))
      load()
    } finally {
      setBusy(null)
    }
  }

  const pending = data?.students.filter((s) => s.pendingKey) ?? []
  const withFace = data?.students.filter((s) => s.approvedKey) ?? []

  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
        ← {data?.className || 'หน้าห้อง'}
      </Link>
      <div className="flex flex-wrap justify-between items-end gap-2">
        <div>
          <h1 className="text-2xl font-extrabold">📷 รูปหน้านักเรียน</h1>
          {data && (
            <p className="text-sm text-stone-500">
              มีรูปแล้ว {withFace.length}/{data.students.length} คน · นักเรียนส่งรูปได้ที่หน้า "สถิติของฉัน" · เห็นเฉพาะครู
            </p>
          )}
        </div>
        {withFace.length > 0 && !practice && <Button onClick={() => setPractice(true)}>ฝึกจำหน้า</Button>}
      </div>
      <ErrorBox message={error} />
      {!data && !error && <Loading />}
      {data && practice && <Practice students={withFace} onClose={() => setPractice(false)} />}
      {data && !practice && (
        <>
          <Card className="p-3 flex flex-col gap-2" data-testid="face-queue">
            <h2 className="font-bold">รออนุมัติ {pending.length > 0 && <span className="text-amber-700">({pending.length})</span>}</h2>
            {pending.length === 0 ? (
              <p className="text-sm text-stone-500">ไม่มีรูปรออนุมัติ</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {pending.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-xl border border-line p-2">
                    <img src={fileUrl(s.pendingKey!)} alt={`รูปใหม่ของ ${s.name}`} className="h-24 w-24 rounded-xl object-cover bg-stone-100" />
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <b className="text-sm">
                        {s.no}. {label(s)}
                      </b>
                      <span className="text-xs text-stone-500">ส่งเมื่อ {s.pendingAt ? fmt.format(s.pendingAt) : '–'}</span>
                      {s.approvedKey && (
                        <span className="flex items-center gap-1 text-xs text-stone-500">
                          รูปเดิม <FaceImg k={s.approvedKey} name={s.name} size={28} />
                        </span>
                      )}
                      <div className="flex gap-2">
                        <Button disabled={busy === s.id} onClick={() => act(s, 'approve')} aria-label={`อนุมัติรูปของ ${s.name}`}>
                          อนุมัติ
                        </Button>
                        <Button variant="danger" disabled={busy === s.id} onClick={() => act(s, 'reject')} aria-label={`ไม่อนุมัติรูปของ ${s.name}`}>
                          ไม่อนุมัติ
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="p-3 flex flex-col gap-2">
            <h2 className="font-bold">ทุกคนในห้อง</h2>
            <ul className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-3" data-testid="face-grid">
              {data.students.map((s) => (
                <li key={s.id} className="flex flex-col items-center text-center gap-1">
                  <FaceImg k={s.approvedKey} name={s.nickname || s.name} size={72} />
                  <span className="text-xs leading-tight">
                    <b>{s.no}.</b> {s.name}
                    {s.nickname && <span className="block text-amber-700">{s.nickname}</span>}
                  </span>
                  {s.approvedKey && (
                    <button type="button" disabled={busy === s.id} onClick={() => act(s, 'delete')} className="text-[11px] text-red-700" aria-label={`ลบรูปของ ${s.name}`}>
                      ลบรูป
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </TeacherLayout>
  )
}

/** ฝึกจำหน้า: สุ่มลำดับ โชว์หน้า → แตะดูชื่อ → ถัดไป */
function Practice({ students, onClose }: { students: Stu[]; onClose: () => void }) {
  const [round, setRound] = useState(0)
  const order = useMemo(() => shuffle(students), [students, round])
  const [i, setI] = useState(0)
  const [shown, setShown] = useState(false)
  const [known, setKnown] = useState(0)
  const s = order[i]
  const done = i >= order.length

  function next(knew: boolean) {
    if (knew) setKnown((k) => k + 1)
    setShown(false)
    setI((x) => x + 1)
  }

  return (
    <Card className="p-4 flex flex-col items-center gap-3 text-center" data-testid="face-quiz">
      <div className="flex w-full justify-between text-sm text-stone-500">
        <span>
          {Math.min(i + 1, order.length)}/{order.length} · จำได้ {known}
        </span>
        <button type="button" onClick={onClose} className="font-semibold">
          ปิดฝึกจำ
        </button>
      </div>
      {done ? (
        <>
          <p className="text-xl font-extrabold">
            จำได้ {known}/{order.length} คน 🎉
          </p>
          <Button onClick={() => (setRound((r) => r + 1), setI(0), setKnown(0))}>เล่นอีกรอบ (สุ่มใหม่)</Button>
        </>
      ) : (
        <>
          <img src={fileUrl(s.approvedKey!)} alt="ใครเอ่ย?" className="h-56 w-56 rounded-3xl object-cover bg-stone-100" />
          {shown ? (
            <>
              <p className="text-xl font-extrabold" data-testid="face-quiz-name">
                {s.no}. {label(s)}
              </p>
              <div className="flex gap-2">
                <Button onClick={() => next(true)}>จำได้ ✓</Button>
                <Button variant="ghost" onClick={() => next(false)}>
                  ยังจำไม่ได้
                </Button>
              </div>
            </>
          ) : (
            <Button onClick={() => setShown(true)}>ดูชื่อ</Button>
          )}
        </>
      )}
    </Card>
  )
}
