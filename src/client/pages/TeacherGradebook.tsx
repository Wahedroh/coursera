import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { api } from '../api'
import { assignmentShareText, missingText, type Gradebook, type GradebookCell } from '../../shared/assignments'
import type { ScoreBook } from '../../shared/scores'
import { exportGradebook } from '../lib/excel'
import { formatDue } from '../lib/format'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'

const CLOSED = { cls: 'bg-stone-300 text-stone-700', text: () => '✕', label: 'ไม่ส่ง (ปิดรับ)' }
const CELL: Record<GradebookCell['status'], { cls: string; text: (c: GradebookCell) => string; label: string }> = {
  missing: { cls: 'bg-red-50 text-red-700', text: () => '–', label: 'ยังไม่ส่ง' },
  submitted: { cls: 'bg-board-soft text-board', text: () => '✓', label: 'ส่งแล้ว รอตรวจ' },
  late: { cls: 'bg-amber-100 text-amber-800', text: () => '!', label: 'ส่งสาย' },
  graded: { cls: 'bg-board text-white', text: (c) => String(c.score ?? ''), label: 'ตรวจแล้ว' },
  returned: { cls: 'bg-violet-100 text-violet-700', text: () => '↺', label: 'ส่งกลับแก้' },
}

export default function TeacherGradebook() {
  const { id = '' } = useParams()
  const location = useLocation()
  const handle = useTeacherErrorHandler()
  const [gb, setGb] = useState<Gradebook | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>((location.state as { flash?: string } | null)?.flash ?? null)
  const [paper, setPaper] = useState<{ studentId: string; assignmentId: string } | null>(null)
  const [bulk, setBulk] = useState<string | null>(null)
  const [share, setShare] = useState<string | null>(null)

  const load = useCallback(() => {
    api<Gradebook>(`/api/teacher/classes/${id}/gradebook`).then(setGb).catch((e) => setError(handle(e)))
  }, [id, handle])
  useEffect(load, [load])

  /** คนถัดไปในงานเดียวกันที่ยังไม่ส่ง/ส่งกลับแก้ (ไว้บันทึกกระดาษต่อเนื่องทั้งห้อง) */
  function nextPending(g: Gradebook, assignmentId: string, afterStudentId: string) {
    const i = g.students.findIndex((s) => s.id === afterStudentId)
    return g.students.slice(i + 1).find((s) => ['missing', 'returned'].includes(s.cells[assignmentId].status) && !s.cells[assignmentId].closed)
  }

  async function savePaper(body: { score: number | null; late: boolean; comment: string }, goNext: boolean) {
    if (!paper || !gb) return
    const st = gb.students.find((s) => s.id === paper.studentId)
    try {
      await api(`/api/teacher/assignments/${paper.assignmentId}/paper/${paper.studentId}`, { method: 'PUT', body })
      setFlash(`บันทึกส่งกระดาษ: ${st?.firstName} ${st?.lastName}${body.score !== null ? ` · ${body.score} คะแนน` : ' · รอให้คะแนน'}`)
      setError(null)
      const next = goNext ? nextPending(gb, paper.assignmentId, paper.studentId) : undefined
      setPaper(next ? { studentId: next.id, assignmentId: paper.assignmentId } : null)
      load()
    } catch (e) {
      setError(handle(e))
    }
  }

  /** ไม่ส่งงาน: ปิดรับ (ส่งไม่ได้อีก · ไม่ได้ EXP · คะแนน 0) / ยกเลิก */
  async function setNotSubmitted(closed: boolean, goNext: boolean) {
    if (!paper || !gb) return
    const st = gb.students.find((s) => s.id === paper.studentId)
    try {
      await api(`/api/teacher/assignments/${paper.assignmentId}/not-submitted/${paper.studentId}`, { method: 'PUT', body: { closed } })
      setFlash(closed ? `${st?.firstName} ${st?.lastName}: ไม่ส่งงาน (ปิดรับ · ไม่ได้ EXP)` : `ยกเลิก “ไม่ส่งงาน” ของ ${st?.firstName} ${st?.lastName} แล้ว — ส่งได้อีกครั้ง`)
      setError(null)
      const next = goNext ? nextPending(gb, paper.assignmentId, paper.studentId) : undefined
      setPaper(next ? { studentId: next.id, assignmentId: paper.assignmentId } : null)
      load()
    } catch (e) {
      setError(handle(e))
    }
  }

  /** ให้คะแนนเท่ากันทุกคนที่ส่งตรงเวลาและรอตรวจ */
  async function gradeOnTime(assignmentId: string, score: number) {
    const a = gb?.assignments.find((x) => x.id === assignmentId)
    try {
      const { count } = await api<{ count: number }>(`/api/teacher/assignments/${assignmentId}/grade-on-time`, { body: { score } })
      setFlash(`ให้ ${score} คะแนน ${count} คนที่ส่งตรงเวลา · ${a?.title ?? ''}`)
      setError(null)
      setBulk(null)
      load()
    } catch (e) {
      setError(handle(e))
    }
  }

  async function exportAll() {
    if (!gb) return
    try {
      await exportGradebook(gb, await api<ScoreBook>(`/api/teacher/classes/${id}/score-book`))
    } catch (e) {
      setError(handle(e))
    }
  }

  async function copyMissing(assignmentId: string) {
    if (!gb) return
    await navigator.clipboard.writeText(missingText(gb, assignmentId)).catch(() => {})
    setFlash('คัดลอกรายชื่อแล้ว วางในกลุ่มแชตของห้องได้เลย')
  }

  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${id}`} className="text-sm text-stone-500">
        ← หน้าห้อง
      </Link>
      <ErrorBox message={error} />
      {flash && <Card className="p-3 bg-board-soft border-green-200 text-board font-semibold">{flash}</Card>}
      {!gb && !error && <Loading />}
      {gb && (
        <>
          <div className="flex flex-wrap justify-between items-end gap-2">
            <div>
              <h1 className="text-2xl font-extrabold">ตารางทวงงาน · {gb.class.name}</h1>
              <p className="text-sm text-stone-500">
                {gb.students.length} คน · {gb.assignments.length} งาน
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={exportAll} className="rounded-2xl border-2 border-line bg-white px-4 py-2 font-bold">
                <Icon n="download" /> Excel
              </button>
              <Link to={`/teacher/assignments/new?classId=${id}`} className="rounded-2xl bg-board text-white px-4 py-2 font-bold">
                + สร้างงาน
              </Link>
            </div>
          </div>
          {share && <ShareForm key={share} gb={gb} assignmentId={share} onClose={() => setShare(null)} />}
          {bulk && (
            <BulkForm key={bulk} gb={gb} assignmentId={bulk} onSave={gradeOnTime} onClose={() => setBulk(null)} />
          )}
          {paper && (
            <PaperForm
              key={`${paper.studentId}|${paper.assignmentId}`}
              gb={gb}
              studentId={paper.studentId}
              assignmentId={paper.assignmentId}
              onSave={savePaper}
              onNotSubmitted={setNotSubmitted}
              onClose={() => setPaper(null)}
            />
          )}
          <p className="text-xs text-stone-500">นักเรียนส่งเป็นกระดาษ? แตะช่อง <b>–</b> (ยังไม่ส่ง) เพื่อบันทึกว่าส่งแล้วและให้คะแนนได้เลย · <Icon n="doc" /> = ส่งกระดาษ</p>
          <div className="flex flex-wrap gap-3 text-xs">
            {Object.entries({ ...CELL, closed: CLOSED }).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                <span className={`inline-flex w-6 h-6 rounded-md items-center justify-center font-bold ${v.cls}`}>{k === 'graded' ? '8' : v.text({} as GradebookCell)}</span>
                {v.label}
              </span>
            ))}
          </div>
          {gb.assignments.length === 0 ? (
            <Card className="p-6 text-center text-sm text-stone-500">ยังไม่มีงานในห้องนี้</Card>
          ) : (
            <Card className="p-2 overflow-x-auto">
              <table className="text-sm border-separate border-spacing-0">
                <thead>
                  <tr className="text-xs text-stone-500 align-bottom">
                    <th className="p-2 text-left sticky left-0 z-10 bg-white">#</th>
                    <th className="p-2 text-left sticky left-6 z-10 bg-white min-w-36">ชื่อ</th>
                    {gb.assignments.map((a) => (
                      <th key={a.id} className="p-2 min-w-28 text-center font-semibold">
                        <Link to={`/teacher/assignments/${a.id}/edit`} className="block text-ink hover:underline">
                          {a.title}
                        </Link>
                        <span className="block font-normal">{formatDue(a.dueAt).replace('กำหนดส่ง ', '')}</span>
                        {a.published === false && (
                          <span className="block font-normal text-violet-700">{a.publishAt ? <><Icon n="alarm" /> เผยแพร่ {formatDue(a.publishAt).replace('กำหนดส่ง ', '')}</> : 'ร่าง (นักเรียนยังไม่เห็น)'}</span>
                        )}
                        <button type="button" onClick={() => copyMissing(a.id)} className="mt-1 rounded-md border border-line px-1.5 py-0.5 font-normal" aria-label={`คัดลอกรายชื่อคนยังไม่ส่ง ${a.title}`}>
                          <Icon n="clipboard" /> ยังไม่ส่ง
                        </button>
                        <button
                          type="button"
                          onClick={() => (setPaper(null), setBulk(null), setShare(a.id))}
                          className="mt-1 block mx-auto rounded-md border border-line px-1.5 py-0.5 font-normal"
                          aria-label={`คัดลอกรายละเอียดงานไปแชร์ ${a.title}`}
                        >
                          <Icon n="export" /> คัดลอกงาน
                        </button>
                        {onTimePending(gb, a.id).length > 0 && (
                          <button
                            type="button"
                            onClick={() => (setPaper(null), setShare(null), setBulk(a.id))}
                            className="mt-1 block mx-auto rounded-md bg-board-soft px-1.5 py-0.5 font-bold text-board"
                            aria-label={`ให้คะแนนคนส่งตรงเวลา ${a.title}`}
                          >
                            ✓ ให้คะแนนรวด ({onTimePending(gb, a.id).length})
                          </button>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {gb.students.map((s, i) => (
                    <tr key={s.id} className="border-t border-stone-100">
                      <td className="p-2 text-stone-500 sticky left-0 z-10 bg-white">{i + 1}</td>
                      <td className="p-2 whitespace-nowrap sticky left-6 z-10 bg-white">
                        {s.firstName} {s.lastName}
                        <span className="block text-xs text-stone-500 font-mono">{s.zipgradeId}</span>
                      </td>
                      {gb.assignments.map((a) => {
                        const c = s.cells[a.id]
                        const v = c.closed ? CLOSED : CELL[c.status]
                        const box = (
                          <span className={`relative inline-flex w-8 h-8 rounded-lg items-center justify-center font-bold ${v.cls}`}>
                            {v.text(c)}
                            {c.onPaper && <span className="absolute -top-1.5 -right-1.5 text-[10px]" aria-hidden><Icon n="doc" /></span>}
                          </span>
                        )
                        const pending = c.status === 'missing' || c.status === 'returned'
                        return (
                          <td key={a.id} className="p-1 text-center">
                            {pending ? (
                              <button
                                type="button"
                                onClick={() => (setBulk(null), setPaper({ studentId: s.id, assignmentId: a.id }))}
                                aria-label={`บันทึกส่งกระดาษ ${s.firstName} ${s.lastName} · ${a.title}`}
                                title={`${v.label} — แตะเพื่อบันทึกส่งกระดาษ`}
                                className={paper?.studentId === s.id && paper.assignmentId === a.id ? 'rounded-lg ring-2 ring-board' : ''}
                              >
                                {box}
                              </button>
                            ) : c.submissionId ? (
                              <Link to={`/teacher/submissions/${c.submissionId}`} aria-label={`${s.firstName} ${s.lastName} · ${a.title}`} title={v.label}>
                                {box}
                              </Link>
                            ) : (
                              <span title={v.label}>{box}</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </TeacherLayout>
  )
}

/** คนที่ส่งตรงเวลา (ในระบบหรือกระดาษ) และยังรอตรวจ */
function onTimePending(gb: Gradebook, assignmentId: string) {
  return gb.students.filter((s) => s.cells[assignmentId]?.status === 'submitted')
}

/** ข้อความแนะนำงาน (ชื่องาน · วันที่สั่ง · กำหนดส่ง) แก้ได้ก่อนคัดลอกไปวางในกลุ่มแชต */
function ShareForm({ gb, assignmentId, onClose }: { gb: Gradebook; assignmentId: string; onClose: () => void }) {
  const a = gb.assignments.find((x) => x.id === assignmentId)!
  const [text, setText] = useState(() => assignmentShareText(gb.class.name, a, window.location.origin))
  const [copied, setCopied] = useState<boolean | null>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Card className="p-4 flex flex-col gap-3 border-board" data-testid="share-assignment">
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-bold">
            <Icon n="export" /> คัดลอกงาน · {a.title}
          </p>
          <p className="text-sm text-stone-600">แก้ข้อความได้ก่อนคัดลอก แล้วไปวางในกลุ่ม LINE / Facebook ของห้อง</p>
        </div>
        <button type="button" onClick={onClose} className="text-sm text-stone-500 self-start">
          ปิด
        </button>
      </div>
      <textarea
        aria-label="ข้อความแนะนำงาน"
        className="w-full border-2 border-line rounded-xl px-3 py-2 bg-white text-sm leading-relaxed"
        rows={text.split('\n').length + 1}
        value={text}
        onChange={(e) => (setText(e.target.value), setCopied(null))}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={copy}>
          <Icon n="clipboard" /> คัดลอกข้อความ
        </Button>
        {copied === true && <span className="text-sm font-semibold text-board">คัดลอกแล้ว ✓ วางในกลุ่มแชตได้เลย</span>}
        {copied === false && <span className="text-sm text-red-600">คัดลอกไม่ได้ — กดค้างในกล่องข้อความแล้วเลือก "คัดลอก" แทน</span>}
      </div>
    </Card>
  )
}

function BulkForm({ gb, assignmentId, onSave, onClose }: { gb: Gradebook; assignmentId: string; onSave: (assignmentId: string, score: number) => Promise<void>; onClose: () => void }) {
  const a = gb.assignments.find((x) => x.id === assignmentId)!
  const list = onTimePending(gb, assignmentId)
  const [score, setScore] = useState(String(a.maxScore))
  const [busy, setBusy] = useState(false)
  const n = score.trim() === '' ? NaN : Number(score.replace(',', '.'))
  const bad = !(Number.isFinite(n) && n >= 0 && n <= a.maxScore)
  return (
    <Card className="p-4 flex flex-col gap-3 border-board" data-testid="bulk-grade">
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-bold">✓ ให้คะแนนรวด · {a.title}</p>
          <p className="text-sm text-stone-600">คนที่ส่งตรงเวลาและรอตรวจ {list.length} คน (คนส่งสาย/ตรวจแล้ว ไม่ถูกเปลี่ยน)</p>
        </div>
        <button type="button" onClick={onClose} className="text-sm text-stone-500 self-start">
          ปิด
        </button>
      </div>
      <p className="text-xs text-stone-600">{list.map((s) => `${s.firstName} ${s.lastName}`).join(' · ')}</p>
      <form
        className="flex flex-wrap gap-3 items-end"
        onSubmit={async (e) => {
          e.preventDefault()
          if (bad) return
          setBusy(true)
          await onSave(assignmentId, n)
          setBusy(false)
        }}
      >
        <label className="text-sm font-semibold">
          คะแนน (เต็ม {a.maxScore})
          <input
            autoFocus
            inputMode="decimal"
            aria-label="คะแนนให้ทุกคนที่ส่งตรงเวลา"
            className={`block w-24 border-2 rounded-xl px-3 py-2 bg-white ${bad ? 'border-red-500 bg-red-50' : 'border-line'}`}
            value={score}
            onChange={(e) => setScore(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy || bad}>
          ให้ {list.length} คน
        </Button>
      </form>
      {bad && <p className="text-xs text-red-600">คะแนนต้องอยู่ระหว่าง 0–{a.maxScore}</p>}
    </Card>
  )
}

function PaperForm({
  gb,
  studentId,
  assignmentId,
  onSave,
  onNotSubmitted,
  onClose,
}: {
  gb: Gradebook
  studentId: string
  assignmentId: string
  onSave: (body: { score: number | null; late: boolean; comment: string }, goNext: boolean) => Promise<void>
  onNotSubmitted: (closed: boolean, goNext: boolean) => Promise<void>
  onClose: () => void
}) {
  const a = gb.assignments.find((x) => x.id === assignmentId)!
  const st = gb.students.find((x) => x.id === studentId)!
  const [score, setScore] = useState('')
  const [late, setLate] = useState(a.dueAt !== null && Date.now() > a.dueAt)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const n = score.trim() === '' ? null : Number(score.replace(',', '.'))
  const bad = n !== null && !(Number.isFinite(n) && n >= 0 && n <= a.maxScore)
  async function go(next: boolean) {
    setBusy(true)
    await onSave({ score: n, late, comment: comment.trim() }, next)
    setBusy(false)
  }
  return (
    <Card className="p-4 flex flex-col gap-3 border-board">
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-bold"><Icon n="doc" /> บันทึกส่งงานแบบกระดาษ</p>
          <p className="text-sm text-stone-600">
            {st.firstName} {st.lastName} ({st.zipgradeId}) · {a.title}
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-sm text-stone-500 self-start">
          ปิด
        </button>
      </div>
      <form
        className="flex flex-wrap gap-3 items-end"
        onSubmit={(e) => {
          e.preventDefault()
          void go(true)
        }}
      >
        <label className="text-sm font-semibold">
          คะแนน (เต็ม {a.maxScore})
          <input
            autoFocus
            inputMode="decimal"
            aria-label="คะแนนงานกระดาษ"
            className={`block w-24 border-2 rounded-xl px-3 py-2 bg-white ${bad ? 'border-red-500 bg-red-50' : 'border-line'}`}
            placeholder="ว่าง = ตรวจทีหลัง"
            value={score}
            onChange={(e) => setScore(e.target.value)}
          />
        </label>
        <label className="text-sm font-semibold flex-1 min-w-40">
          คอมเมนต์ (ไม่บังคับ)
          <input className="block w-full border-2 border-line rounded-xl px-3 py-2 bg-white" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm pb-2">
          <input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> ส่งช้า
        </label>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" disabled={busy || bad} onClick={() => void go(false)}>
            บันทึก
          </Button>
          <Button type="submit" disabled={busy || bad}>
            บันทึก แล้วคนถัดไป →
          </Button>
        </div>
      </form>
      {bad && <p className="text-xs text-red-600">คะแนนต้องอยู่ระหว่าง 0–{a.maxScore}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2">
        {st.cells[assignmentId].closed ? (
          <>
            <span className="text-sm font-semibold text-stone-700"><Icon n="blocked" /> บันทึกแล้วว่าไม่ส่งงาน (ปิดรับ · ไม่ได้ EXP)</span>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void onNotSubmitted(false, false)}>
              ยกเลิก “ไม่ส่งงาน”
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="danger" disabled={busy} onClick={() => void onNotSubmitted(true, true)}>
              <Icon n="blocked" /> ไม่ส่งงาน
            </Button>
            <span className="text-xs text-stone-500">ปิดรับงานนี้ของคนนี้: ส่งไม่ได้อีก · ไม่ได้ EXP · คะแนน 0 (แทนการขึ้นว่า “ส่งสาย”) · ยกเลิกได้</span>
          </>
        )}
      </div>
      <p className="text-xs text-stone-500">ไม่ใส่คะแนน = บันทึกว่าส่งแล้ว รอตรวจ (แตะช่องเพื่อให้คะแนนทีหลัง) · EXP ตามสัดส่วนคะแนน (ส่งแล้วได้อย่างน้อย 20%) · ส่งช้าได้ครึ่ง (เมื่อให้คะแนน) · Enter = บันทึกแล้วไปคนถัดไปที่ยังไม่ส่ง</p>
    </Card>
  )
}
