import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { todayBangkok, type AttendanceDay } from '../../shared/attendance'
import type { ClassGrades } from '../../shared/grades'
import { groupsForSize, mixedGroups } from '../../shared/grouping'
import { Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'

type P = { id: string; name: string; score: number | null }
const COLORS = ['bg-rose-100', 'bg-amber-100', 'bg-lime-100', 'bg-sky-100', 'bg-violet-100', 'bg-teal-100', 'bg-orange-100', 'bg-fuchsia-100']
const saveKey = (id: string) => `groups.last:${id}`

/** จัดกลุ่มคละความสามารถ (จากคะแนนสะสม) · เฉพาะคนที่มาวันนี้ได้ · ฉายขึ้นจอได้ (ไม่โชว์คะแนน) */
export default function TeacherGroups() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [error, setError] = useState<string | null>(null)
  const [people, setPeople] = useState<P[] | null>(null)
  const [className, setClassName] = useState('')
  const [present, setPresent] = useState<Set<string> | null>(null)
  const [onlyPresent, setOnlyPresent] = useState(true)
  const [mode, setMode] = useState<'size' | 'count'>('size')
  const [n, setN] = useState(4)
  const [groups, setGroups] = useState<string[][] | null>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(saveKey(id)) ?? 'null')
      return Array.isArray(v) ? (v as string[][]) : null
    } catch {
      return null
    }
  })
  const [show, setShow] = useState(false)

  useEffect(() => {
    api<ClassGrades>(`/api/teacher/classes/${id}/grades`)
      .then((g) =>
        setPeople(g.students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, score: g.maxTotal > 0 && (s.assignmentTotal || s.examTotal) ? s.total / g.maxTotal : null }))),
      )
      .catch((e) => setError(handle(e)))
    api<{ class: { name: string } }>(`/api/teacher/classes/${id}/students`)
      .then((d) => setClassName(d.class.name))
      .catch(() => {})
    api<AttendanceDay>(`/api/teacher/classes/${id}/attendance?date=${todayBangkok()}`)
      .then((d) => setPresent(d.day ? new Set(d.records.filter((r) => r.status === 'present' || r.status === 'late').map((r) => r.studentId)) : null))
      .catch(() => setPresent(null))
  }, [id, handle])

  const pool = people ? people.filter((p) => !onlyPresent || !present || present.has(p.id)) : []
  const count = mode === 'size' ? groupsForSize(pool.length, n) : n
  const byId = new Map((people ?? []).map((p) => [p.id, p]))
  const shown = groups?.map((g) => g.map((pid) => byId.get(pid)).filter((p): p is P => !!p)).filter((g) => g.length)

  function make() {
    const g = mixedGroups(pool, count).map((x) => x.map((p) => p.id))
    setGroups(g)
    try {
      localStorage.setItem(saveKey(id), JSON.stringify(g))
    } catch {
      // ไม่จำก็ได้
    }
  }
  async function copy() {
    if (!shown) return
    const text = [`กลุ่ม ${className}`, ...shown.map((g, i) => `กลุ่ม ${i + 1}: ${g.map((p) => p.name).join(', ')}`)].join('\n')
    await navigator.clipboard.writeText(text).catch(() => {})
  }

  if (show && shown)
    return (
      <div className="fixed inset-0 z-50 bg-white text-stone-900 p-6 overflow-auto" data-testid="groups-projector">
        <div className="flex items-center mb-4">
          <h1 className="text-3xl font-extrabold mr-auto">กลุ่ม · {className}</h1>
          <button type="button" className="rounded-xl bg-stone-100 px-4 py-2 font-bold" onClick={() => setShow(false)}>
            ปิด
          </button>
        </div>
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(4, shown.length)}, minmax(0, 1fr))` }}>
          {shown.map((g, i) => (
            <div key={i} className={`rounded-3xl p-5 ${COLORS[i % COLORS.length]}`}>
              <h2 className="text-2xl font-extrabold mb-2">กลุ่ม {i + 1}</h2>
              <ul className="text-xl leading-relaxed">
                {g.map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    )

  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
        ← {className || 'หน้าห้อง'}
      </Link>
      <h1 className="text-2xl font-extrabold">
        <Icon n="group" /> จัดกลุ่มคละความสามารถ
      </h1>
      <ErrorBox message={error} />
      {!people && !error && <Loading />}
      {people && (
        <Card className="p-4 flex flex-wrap items-end gap-3" data-testid="group-form">
          <fieldset className="flex gap-3 text-sm items-center">
            <label className="flex items-center gap-1">
              <input type="radio" name="mode" checked={mode === 'size'} onChange={() => setMode('size')} /> กลุ่มละ
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" name="mode" checked={mode === 'count'} onChange={() => setMode('count')} /> จำนวนกลุ่ม
            </label>
          </fieldset>
          <label className="text-sm">
            {mode === 'size' ? 'คนต่อกลุ่ม' : 'จำนวนกลุ่ม'}
            <input type="number" min={1} max={40} className="block w-24 rounded-lg border-2 border-line bg-white px-2 py-1" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
          </label>
          {present && (
            <label className="text-sm flex items-center gap-1">
              <input type="checkbox" checked={onlyPresent} onChange={(e) => setOnlyPresent(e.target.checked)} /> เฉพาะคนที่มาวันนี้ ({present.size} คน)
            </label>
          )}
          <span className="text-sm text-stone-500">
            {pool.length} คน → {count} กลุ่ม
          </span>
          <button type="button" onClick={make} className="rounded-xl bg-board text-white px-4 py-2 font-bold ml-auto">
            {groups ? 'สุ่มใหม่' : 'จัดกลุ่ม'}
          </button>
        </Card>
      )}
      <p className="text-xs text-stone-500">
        เรียงจากคะแนนสะสม (งาน + สอบ) แล้วแจกแบบงู ทุกกลุ่มได้คนเก่ง/กลาง/อ่อนพอ ๆ กัน · คนที่ยังไม่มีคะแนนนับเป็นระดับกลาง · ตอนฉายขึ้นจอไม่โชว์คะแนน
      </p>
      {shown && shown.length > 0 && (
        <>
          <div className="flex gap-2">
            <button type="button" onClick={() => setShow(true)} className="rounded-xl bg-amber-400 text-amber-950 px-4 py-2 font-bold">
              <Icon n="fullscreen" /> ฉายขึ้นจอ
            </button>
            <button type="button" onClick={() => void copy()} className="rounded-xl border-2 border-line bg-white px-4 py-2 font-bold">
              คัดลอกรายชื่อกลุ่ม
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="groups">
            {shown.map((g, i) => {
              const scored = g.filter((p) => p.score !== null)
              const avg = scored.length ? Math.round((scored.reduce((s, p) => s + p.score!, 0) / scored.length) * 100) : null
              return (
                <Card key={i} className={`p-3 ${COLORS[i % COLORS.length]}`} data-testid="group-card">
                  <div className="flex items-baseline">
                    <b className="mr-auto">กลุ่ม {i + 1}</b>
                    <span className="text-xs text-stone-600">
                      {g.length} คน{avg !== null ? ` · เฉลี่ย ${avg}%` : ''}
                    </span>
                  </div>
                  <ul className="text-sm">
                    {g.map((p) => (
                      <li key={p.id} className="flex">
                        <span className="mr-auto">{p.name}</span>
                        <span className="text-xs text-stone-500 tabular-nums">{p.score !== null ? `${Math.round(p.score * 100)}%` : '–'}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )
            })}
          </div>
        </>
      )}
    </TeacherLayout>
  )
}
