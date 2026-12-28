import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { todayBangkok } from '../../shared/attendance'
import { MAKEUP_STATUS_LABEL } from '../../shared/makeupExam'
import { progressText, topicName, type ClassBrief, type LessonLog } from '../../shared/lessons'
import Icon from '../components/Icon'
import TopicChecklist from '../components/TopicChecklist'
import { lessonDateLabel } from '../lib/materials'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

const when = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const input = 'w-full border-2 border-line rounded-xl px-3 py-2 bg-white'

/** ก่อนเข้าห้อง: อ่าน 1 นาที — สอนถึงไหน · งานค้าง · ใครขาดติดกัน · สอบย้อนหลังที่รอ · ค้างสอนชด · บันทึกหลังคาบ */
export default function TeacherBrief() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [b, setB] = useState<ClassBrief | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const load = useCallback(() => {
    api<ClassBrief>(`/api/teacher/classes/${id}/brief`)
      .then(setB)
      .catch((e) => setError(handle(e)))
  }, [id, handle])
  useEffect(load, [load])
  const p = b?.progress
  // โน้ตของคาบที่แล้ว (คาบเดียวกันอาจมีทั้งโน้ตและติ๊ก) · รายการด้านล่างไม่ซ้ำกับหัวข้อที่ติ๊กไว้แล้ว
  const lastNote = b?.logs.find((l) => l.note && l.date === p?.last?.date)
  const notes = b?.logs.filter((l) => l.note || !l.finished) ?? []

  async function removeLog(log: LessonLog) {
    if (!window.confirm(log.finished ? 'ลบโน้ตนี้? หัวข้อนี้จะกลับเป็นยังไม่ได้ติ๊ก' : 'ลบโน้ตนี้?')) return
    await api(`/api/teacher/classes/${id}/lesson-logs/${log.id}`, { method: 'DELETE' }).catch((e) => setError(handle(e)))
    load()
  }

  return (
    <TeacherLayout>
      <div>
        <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
          ← {b?.className ?? 'ห้องเรียน'}
        </Link>
        <h1 className="text-2xl font-extrabold">
          <Icon n="clipboard" /> ก่อนเข้าห้อง {b ? `· ${b.className}` : ''}
        </h1>
        {b && (
          <p className="text-sm text-stone-500">
            {b.schoolName} · {b.studentCount} คน
          </p>
        )}
      </div>
      <ErrorBox message={error} />
      {flash && <p className="rounded-xl bg-board-soft px-3 py-2 text-sm">{flash}</p>}
      {!b && !error && <Loading />}
      {b && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4 flex flex-col gap-2" data-testid="brief-lesson">
            <b>
              <Icon n="books" /> สอนถึงไหนแล้ว
            </b>
            {p ? (
              <>
                <p className="text-lg font-extrabold text-board">{progressText(p)}</p>
                {lastNote && (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm">
                    📝 คาบที่แล้ว ({lessonDateLabel(lastNote.date)}): {lastNote.note}
                  </p>
                )}
                {p.behindPeers > 0 && <p className="text-sm font-bold text-amber-700">ช้ากว่าห้องอื่นในแผน “{p.planName}” {p.behindPeers} หัวข้อ</p>}
                <TopicChecklist progress={p} onChanged={load} onError={(e) => setError(handle(e))} />
                <NoteForm
                  key={`${p.current?.id ?? 'end'}-${b.logs.length}`}
                  classId={id}
                  brief={b}
                  onDone={(msg) => {
                    setFlash(msg)
                    load()
                  }}
                  onError={(e) => setError(handle(e))}
                />
              </>
            ) : (
              <p className="text-sm text-stone-500">
                ห้องนี้ยังไม่ได้ผูกแผนการสอน —{' '}
                <Link to="/teacher/lessons" className="underline text-board">
                  ตั้งแผนการสอน
                </Link>
              </p>
            )}
            {notes.length > 0 && (
              <ul className="mt-1 flex flex-col text-xs" data-testid="lesson-logs">
                {notes.map((l) => (
                  <li key={l.id} className="flex items-baseline gap-2 border-t border-stone-100 py-1.5">
                    <b className="whitespace-nowrap">{lessonDateLabel(l.date)}</b>
                    <span className="min-w-0 flex-1">
                      {l.topicTitle ?? 'สอนอื่น ๆ'}{l.finished ? ' ✓' : ''}
                      {l.note ? ` · ${l.note}` : ''}
                    </span>
                    <button type="button" className="underline text-stone-500" onClick={() => void removeLog(l)}>
                      ลบ
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="flex flex-col gap-4">
            <Card className="p-4 flex flex-col gap-1" data-testid="brief-overdue">
              <div className="flex items-baseline">
                <b className="mr-auto">📮 งานค้าง (เลยกำหนด)</b>
                <Link to={`/teacher/classes/${id}/gradebook`} className="text-xs underline text-board">
                  ตารางทวงงาน
                </Link>
              </div>
              {!b.overdue.length ? (
                <p className="text-sm text-stone-500">ไม่มีงานค้าง 🎉</p>
              ) : (
                b.overdue.map((o) => (
                  <p key={o.assignmentId} className="text-sm">
                    <b>{o.title}</b> <span className="text-rose-700 font-bold">ค้าง {o.missing} คน</span>
                    <span className="block text-xs text-stone-500">
                      {o.names.join(', ')}
                      {o.missing > o.names.length ? ` และอีก ${o.missing - o.names.length} คน` : ''}
                    </span>
                  </p>
                ))
              )}
              {b.dueSoon.length > 0 && (
                <p className="mt-1 text-xs text-stone-600">
                  ⏳ ใกล้ครบกำหนด: {b.dueSoon.map((d) => `${d.title} (${when.format(d.dueAt)})`).join(' · ')}
                </p>
              )}
            </Card>
            <Card className="p-4 flex flex-col gap-1" data-testid="brief-absent">
              <b>🚨 ขาด 2 ครั้งล่าสุดติดกัน</b>
              {!b.absentStreak.length ? <p className="text-sm text-stone-500">ไม่มี</p> : <p className="text-sm font-bold text-rose-800">{b.absentStreak.map((s) => s.name).join(', ')}</p>}
              <p className="text-xs text-stone-500">ลองถามเพื่อนในห้องหรือติดต่อผู้ปกครอง</p>
            </Card>
            <Card className="p-4 flex flex-col gap-1" data-testid="brief-makeup">
              <div className="flex items-baseline">
                <b className="mr-auto">📝 สอบย้อนหลัง · ↺ สอนชด</b>
                <Link to="/teacher/makeup-exams" className="text-xs underline text-board">
                  สอบย้อนหลัง
                </Link>
              </div>
              {!b.makeupExams.length ? (
                <p className="text-sm text-stone-500">ไม่มีสอบย้อนหลังที่รอ</p>
              ) : (
                b.makeupExams.map((m) => (
                  <p key={m.id} className="text-sm">
                    {m.name} · {m.title} <span className="text-xs font-bold text-amber-700">{MAKEUP_STATUS_LABEL[m.status]}</span>
                  </p>
                ))
              )}
              <p className={`text-sm ${b.owedPeriods ? 'font-bold text-rose-700' : 'text-stone-500'}`}>{b.owedPeriods ? `ยังต้องสอนชดเชยห้องนี้ ${b.owedPeriods} คาบ` : 'ไม่ค้างสอนชดเชย'}</p>
            </Card>
          </div>
        </div>
      )}
    </TeacherLayout>
  )
}

/** โน้ตกันลืม (ไม่บังคับ): สอนค้างถึงตรงไหน · โชว์ครั้งหน้าก่อนเข้าห้อง */
function NoteForm({ classId, brief, onDone, onError }: { classId: string; brief: ClassBrief; onDone: (msg: string) => void; onError: (e: unknown) => void }) {
  const p = brief.progress!
  const [topicId, setTopicId] = useState<string>(p.current?.id ?? '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api(`/api/teacher/classes/${classId}/lesson-logs`, { body: { date: todayBangkok(), topicId: topicId || null, note } })
      onDone('บันทึกโน้ตแล้ว จะโชว์ครั้งหน้าก่อนเข้าห้อง')
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="rounded-xl border-2 border-line p-3 text-sm">
      <summary className="cursor-pointer font-semibold">📝 จดโน้ตกันลืม (ไม่บังคับ)</summary>
      <form onSubmit={save} className="mt-2 flex flex-col gap-2" data-testid="lesson-log-form">
        <select aria-label="หัวข้อที่จด" className={input} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
          {p.topics.map((t, i) => (
            <option key={t.id} value={t.id}>
              {i + 1}. {topicName(t)}
            </option>
          ))}
          <option value="">— อื่น ๆ (ทบทวน/สอบ/กิจกรรม) —</option>
        </select>
        <input aria-label="โน้ตหลังคาบ" className={input} placeholder="เช่น “ถึงกฎข้อ 2 หน้า 45 · การบ้านข้อ 1–5”" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" disabled={busy || !note.trim()}>
          บันทึกโน้ต
        </Button>
      </form>
    </details>
  )
}
