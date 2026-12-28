import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { groupTopics, matchTopicIds, parseTopicLines, progressText, topicName, topicsToText, type ClassProgress, type LessonPlan } from '../../shared/lessons'
import Icon from '../components/Icon'
import TopicChecklist from '../components/TopicChecklist'
import { lessonDateLabel } from '../lib/materials'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

type School = { schoolId: string; schoolName: string; classes: { id: string; name: string }[] }
const input = 'w-full border-2 border-line rounded-xl px-3 py-2 bg-white'
const EXAMPLE = 'งาน พลังงาน และเครื่องกล\n- งาน\n- กำลัง\n- พลังงานจลน์และพลังงานศักย์\nโมเมนตัม\n- โมเมนตัมและการดล\n- การชน\nความร้อน'
/** "12 หัวข้อ ใน 4 เรื่อง" (ไม่มีเรื่องใหญ่ = "4 หัวข้อ") */
const countText = (topics: { chapter: string | null }[]) => {
  const g = groupTopics(topics)
  return g.some((x) => x.chapter !== null) ? `${topics.length} หัวข้อ ใน ${g.length} เรื่อง` : `${topics.length} หัวข้อ`
}

/** แผนการสอน: เนื้อหาตามลำดับ · ผูกห้อง · ติ๊กว่าห้องไหนสอนอะไรไปแล้ว */
export default function TeacherLessons() {
  const handle = useTeacherErrorHandler()
  const [plans, setPlans] = useState<LessonPlan[] | null>(null)
  const [progress, setProgress] = useState<ClassProgress[]>([])
  const [schools, setSchools] = useState<School[]>([])
  const [editing, setEditing] = useState<LessonPlan | 'new' | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const fail = useCallback((e: unknown) => setError(handle(e)), [handle])
  const load = useCallback(() => {
    Promise.all([api<LessonPlan[]>('/api/teacher/lesson-plans'), api<ClassProgress[]>('/api/teacher/lesson-progress'), api<School[]>('/api/teacher/classes')])
      .then(([p, g, s]) => {
        setPlans(p)
        setProgress(g)
        setSchools(s)
      })
      .catch(fail)
  }, [fail])
  useEffect(load, [load])
  const className = (id: string) => schools.flatMap((s) => s.classes).find((c) => c.id === id)?.name ?? ''

  return (
    <TeacherLayout>
      <div className="flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <h1 className="text-2xl font-extrabold">
            <Icon n="books" /> แผนการสอน & สอนถึงไหนแล้ว
          </h1>
          <p className="text-sm text-stone-500">ใส่เนื้อหาที่จะสอนตามลำดับ แล้วเลือกห้องที่ใช้ · สอนเสร็จคาบไหน ติ๊กเนื้อหานั้นของห้องนั้น</p>
        </div>
        <Button onClick={() => setEditing('new')}>+ สร้างแผนการสอน</Button>
      </div>
      <ErrorBox message={error} />
      {flash && <p className="rounded-xl bg-board-soft px-3 py-2 text-sm">{flash}</p>}
      {editing && (
        <PlanForm
          plan={editing === 'new' ? null : editing}
          schools={schools}
          onCancel={() => setEditing(null)}
          onDone={(msg) => {
            setEditing(null)
            setFlash(msg)
            load()
          }}
          onError={fail}
        />
      )}
      {!plans && <Loading />}
      {plans && !plans.length && !editing && (
        <Card className="p-4 text-sm text-stone-600">
          ยังไม่มีแผนการสอน — กด “+ สร้างแผนการสอน” แล้ววางรายการหัวข้อ เช่น
          <pre className="mt-2 rounded-xl bg-stone-50 p-2 text-xs">{EXAMPLE}</pre>
        </Card>
      )}
      {plans?.map((p) => {
        const rows = progress.filter((x) => x.planId === p.id).sort((a, b) => className(a.classId).localeCompare(className(b.classId), 'th'))
        return (
          <Card key={p.id} className="p-4 flex flex-col gap-3" data-testid={`plan-${p.name}`}>
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-extrabold mr-auto">{p.name}</h2>
              <span className="text-xs text-stone-500">{countText(p.topics)}</span>
              <button type="button" className="rounded-lg border-2 border-line px-2.5 py-1 text-xs font-bold" onClick={() => setEditing(p)}>
                แก้หัวข้อ/ห้อง
              </button>
            </div>
            {!rows.length && <p className="text-sm text-stone-500">ยังไม่ได้ผูกห้อง — กด “แก้หัวข้อ/ห้อง” แล้วเลือกห้องที่ใช้แผนนี้</p>}
            <ul className="flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r.classId} className="rounded-xl border-2 border-line p-3" data-testid="progress-row">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <Link to={`/teacher/classes/${r.classId}/brief`} className="font-bold underline">
                      {className(r.classId)}
                    </Link>
                    <span className="text-sm">{progressText(r)}</span>
                    {r.behindPeers > 0 && <span className="rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-800">ช้ากว่าห้องอื่น {r.behindPeers} หัวข้อ</span>}
                  </div>
                  <div className="mt-2 flex gap-0.5" aria-label={`ความคืบหน้า ${r.done}/${r.total}`}>
                    {r.total > 20 ? (
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-200">
                        <span className="block h-full rounded-full bg-ok" style={{ width: `${(r.done / r.total) * 100}%` }} />
                      </span>
                    ) : (
                      r.topics.map((t) => <span key={t.id} title={`${topicName(t)}${t.doneOn ? ' · สอนแล้ว' : ''}`} className={`h-2.5 flex-1 rounded-full ${t.doneOn ? 'bg-ok' : 'bg-stone-200'}`} />)
                    )}
                  </div>
                  {r.last && (
                    <p className="mt-1 text-xs text-stone-500">
                      ล่าสุด {lessonDateLabel(r.last.date)} · {r.last.topicTitle ?? 'สอนอื่น ๆ'}{r.last.note ? ` · ${r.last.note}` : ''}
                    </p>
                  )}
                  <button
                    type="button"
                    aria-expanded={open === r.classId}
                    aria-label={`ติ๊กเนื้อหา ${className(r.classId)}`}
                    className="mt-2 w-full rounded-xl border-2 border-line px-3 py-2 text-sm font-bold"
                    onClick={() => setOpen(open === r.classId ? null : r.classId)}
                  >
                    {open === r.classId ? 'ซ่อนเนื้อหา ▴' : '✓ ติ๊กเนื้อหาที่สอนแล้ว ▾'}
                  </button>
                  {open === r.classId && (
                    <div className="mt-2">
                      <TopicChecklist progress={r} onChanged={load} onError={fail} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )
      })}
    </TeacherLayout>
  )
}

function PlanForm({ plan, schools, onCancel, onDone, onError }: { plan: LessonPlan | null; schools: School[]; onCancel: () => void; onDone: (msg: string) => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState(plan?.name ?? '')
  const [lines, setLines] = useState(plan ? topicsToText(plan.topics) : '')
  const [picked, setPicked] = useState<string[]>(plan?.classIds ?? [])
  const [busy, setBusy] = useState(false)
  const topics = parseTopicLines(lines)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      // หัวข้อเดิมใช้ id เดิม (ติ๊กและโน้ตยังผูกอยู่)
      const body = { name, topics: matchTopicIds(plan?.topics ?? [], topics) }
      let id = plan?.id
      if (id) await api(`/api/teacher/lesson-plans/${id}`, { method: 'PUT', body })
      else id = (await api<{ id: string }>('/api/teacher/lesson-plans', { body })).id
      await api(`/api/teacher/lesson-plans/${id}/classes`, { method: 'PUT', body: { classIds: picked } })
      onDone(`บันทึกแผน “${name}” แล้ว (${topics.length} หัวข้อ · ${picked.length} ห้อง)`)
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!plan || !window.confirm(`ลบแผน “${plan.name}”? (บันทึกหลังคาบยังอยู่ แต่ไม่ผูกหัวข้อ)`)) return
    try {
      await api(`/api/teacher/lesson-plans/${plan.id}`, { method: 'DELETE' })
      onDone(`ลบแผน “${plan.name}” แล้ว`)
    } catch (err) {
      onError(err)
    }
  }
  return (
    <form onSubmit={save} className="rounded-2xl border-2 border-board bg-white p-4 flex flex-col gap-3" data-testid="plan-form">
      <b>{plan ? `แก้แผน: ${plan.name}` : 'สร้างแผนการสอน'}</b>
      <input aria-label="ชื่อแผนการสอน" className={input} placeholder="เช่น ฟิสิกส์ ม.5 เทอม 2" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required />
      <label className="text-sm font-semibold">
        เนื้อหาที่จะสอนตามลำดับ (บรรทัดละหัวข้อ)
        <span className="block text-xs font-normal text-stone-500">พิมพ์ชื่อเรื่อง แล้วขึ้นบรรทัดใหม่ใส่หัวข้อย่อยโดยพิมพ์ขีด - นำหน้า</span>
        <textarea aria-label="หัวข้อของแผน" className={`${input} mt-1 font-normal`} rows={12} value={lines} onChange={(e) => setLines(e.target.value)} placeholder={EXAMPLE} />
      </label>
      <p className="text-xs text-stone-500">{countText(topics)} · สอนเสร็จแล้วค่อยติ๊กทีละหัวข้อ แยกแต่ละห้อง</p>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-semibold">ห้องที่ใช้แผนนี้</legend>
        {schools.map((s) => (
          <div key={s.schoolId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-stone-500 w-full sm:w-auto">{s.schoolName}</span>
            {s.classes.map((c) => (
              <label key={c.id} className="flex items-center gap-1">
                <input type="checkbox" aria-label={`ใช้แผนนี้ ${c.name}`} checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
                {c.name}
              </label>
            ))}
          </div>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !name.trim()}>
          บันทึกแผน
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          ยกเลิก
        </Button>
        {plan && (
          <button type="button" className="ml-auto text-sm text-rose-700 underline" onClick={() => void remove()}>
            ลบแผนนี้
          </button>
        )}
      </div>
    </form>
  )
}
