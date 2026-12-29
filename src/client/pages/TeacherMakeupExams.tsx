import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api'
import { epochToLocal, localToEpoch } from '../lib/format'
import { downloadA4Pdf } from '../lib/pdf'
import { fileUrl } from '../lib/upload'
import { countLabel, EXAM_LETTERS, leftText, MAKEUP_STATUS_LABEL, PROCTOR_KIND_LABEL, PROCTOR_RETENTION_DAYS, proctorDeleteAt, type ExamSetSummary, type MakeupStatus, type TeacherMakeupDetail, type TeacherMakeupRow, type TeacherMakeups } from '../../shared/makeupExam'
import Icon from '../components/Icon'
import ZipgradeSheet from '../components/ZipgradeSheet'
import WrittenGrading, { marksOf, readMarks, type Marks } from '../components/WrittenGrading'
import { useFileViewer } from '../components/FileViewer'
import { Button, Card, Chip, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

const fmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const bkkDayFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' })
const dayFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const TONE: Record<MakeupStatus, 'amber' | 'blue' | 'green' | 'red' | 'gray' | 'purple'> = { pending: 'amber', approved: 'blue', in_progress: 'purple', submitted: 'amber', graded: 'green', rejected: 'red', expired: 'gray' }
const input = 'w-full border-2 border-line rounded-xl px-2 py-1 bg-white text-sm'
/** ให้สอบใหม่ได้ (ตรงกับฝั่งเซิร์ฟเวอร์) */
const RETAKE_FROM: MakeupStatus[] = ['in_progress', 'submitted', 'graded', 'expired', 'rejected']

/** สอบย้อนหลัง: คำขอรออนุมัติ · กำลังสอบ · รอตรวจ · ขาดสอบที่ยังไม่ได้ขอ (ให้สิทธิ์เองได้) */
export default function TeacherMakeupExams() {
  const handle = useTeacherErrorHandler()
  const [d, setD] = useState<TeacherMakeups | null>(null)
  const [sets, setSets] = useState<ExamSetSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const load = useCallback(() => {
    api<TeacherMakeups>('/api/teacher/makeup-exams')
      .then(setD)
      .catch((e) => setError(handle(e)))
  }, [handle])
  useEffect(load, [load])
  useEffect(() => {
    api<ExamSetSummary[]>('/api/teacher/exam-sets')
      .then(setSets)
      .catch(() => {})
  }, [])
  const done = (msg: string) => (setFlash(msg), load())
  const now = Date.now()

  return (
    <TeacherLayout>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-extrabold">
          <Icon n="exam" /> สอบย้อนหลัง
        </h1>
        <Link to="/teacher/exam-sets" className="rounded-xl bg-board-soft px-3 py-1.5 text-sm font-bold text-board">
          <Icon n="books" /> ชุดข้อสอบ ({sets.length})
        </Link>
      </div>
      <p className="text-xs text-stone-500">ขาดสอบ → นักเรียนขอ (พร้อมเหตุผล) → ครูอนุมัติ + ตั้งเวลา/เพดานคะแนน/ชุดข้อสอบ → บอกรหัสเริ่มสอบ → ตรวจ → คะแนนลงช่องสอบเดิม · เลยกำหนดแล้วยังไม่ได้สอบ = 0 อัตโนมัติ</p>
      <ErrorBox message={error} />
      {flash && (
        <p className="rounded-xl bg-board-soft px-3 py-2 text-sm font-semibold text-board" role="status">
          {flash}
        </p>
      )}
      {!d && !error && <Loading />}
      {d && (
        <>
          <Section title={`รออนุมัติ (${d.pending.length})`} empty="ไม่มีคำขอรออนุมัติ">
            {d.pending.map((r) => (
              <Row key={r.id} r={r} now={now}>
                <ApproveForm r={r} sets={sets} onDone={done} onError={(e) => setError(handle(e))} />
              </Row>
            ))}
          </Section>
          <Section title={`รอตรวจ (${d.toReview.length})`} empty="ไม่มีงานรอตรวจ">
            {d.toReview.map((r) => (
              <Row key={r.id} r={r} now={now}>
                <Link to={`/teacher/makeup-exams/${r.id}`} className="self-start rounded-xl bg-board px-4 py-1.5 font-bold text-white">
                  ตรวจ · ให้คะแนน {r.autoScore !== null && `(อัตโนมัติ ${r.autoScore})`}
                </Link>
                <ApproveForm r={r} retake sets={sets} onDone={done} onError={(e) => setError(handle(e))} label="🔁 ให้สอบใหม่" />
              </Row>
            ))}
          </Section>
          <Section title={`อนุมัติแล้ว / กำลังสอบ (${d.active.length})`} empty="—">
            {d.active.map((r) => (
              <Row key={r.id} r={r} now={now}>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  {r.mode === 'online' && r.code && (
                    <span data-testid={`code-${r.student.zipgradeId}`} className="rounded-xl bg-amber-100 px-3 py-1 font-extrabold tracking-widest text-amber-900">
                      🔑 {r.code}
                    </span>
                  )}
                  <span data-testid={`plan-${r.student.zipgradeId}`}>
                    {r.mode === 'online' ? (
                      <>
                        ออนไลน์ · เริ่มได้ {r.opensAt && fmt.format(r.opensAt)} – {r.closesAt && fmt.format(r.closesAt)} · {r.durationMin} นาที · เพดาน {r.capPct}%{r.proctor ? ' · 📷 กล้อง' : ''}
                      </>
                    ) : (
                      <>
                        ออนไซต์ (กระดาษ) · วันสอบ {r.opensAt && bkkDayFmt.format(r.opensAt)} · เพดาน {r.capPct}%
                      </>
                    )}
                  </span>
                  <Link to={`/teacher/makeup-exams/${r.id}`} className="underline text-board">
                    {r.mode === 'paper' ? 'ใส่คะแนน' : 'ดูรายละเอียด'}
                  </Link>
                </div>
                {r.status === 'approved' && <ApproveForm key={`${r.id}-${r.opensAt}-${r.closesAt}-${r.capPct}-${r.mode}`} r={r} edit sets={sets} onDone={done} onError={(e) => setError(handle(e))} label="✏️ แก้ไข" />}
                {r.status === 'in_progress' && <ApproveForm r={r} retake sets={sets} onDone={done} onError={(e) => setError(handle(e))} label="🔁 ให้สอบใหม่" />}
              </Row>
            ))}
          </Section>
          <Section title={`ขาดสอบ/ยังไม่มีคะแนน ยังไม่ได้ขอ (${d.absent.length})`} empty="ไม่มี">
            {d.absent.map((a) => (
              <Card key={`${a.item.id}-${a.student.id}`} className="p-3 flex flex-col gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <b>{a.student.name}</b>
                  <span className="text-stone-500">
                    {a.className} · {a.item.title} ({dayFmt.format(Date.parse(`${a.item.takenOn}T00:00:00Z`))})
                  </span>
                  <span className="ml-auto">{a.blank && <Chip tone="blue">ยังไม่มีคะแนน</Chip>} {a.zeroed ? <Chip tone="red">หมดสิทธิ์ → ได้ 0</Chip> : a.deadline ? <Chip tone={a.deadline - now < 3 * 86400_000 ? 'red' : 'amber'}>เหลือ {leftText(a.deadline - now)}</Chip> : <Chip>ไม่เปิดสอบย้อนหลัง</Chip>}</span>
                </div>
                <ApproveForm grant={{ scoreItemId: a.item.id, studentId: a.student.id }} itemSetId={a.item.examSetId} deadline={a.deadline} sets={sets} onDone={done} onError={(e) => setError(handle(e))} label={a.zeroed ? 'คืนสิทธิ์สอบ' : 'ให้สิทธิ์สอบ'} />
              </Card>
            ))}
          </Section>
          {d.recent.length > 0 && (
            <Section title="ล่าสุด" empty="">
              {d.recent.map((r) => (
                <Link key={r.id} to={`/teacher/makeup-exams/${r.id}`} className="flex items-center gap-2 border-b border-stone-100 py-1.5 text-sm">
                  <b>{r.student.name}</b>
                  <span className="text-stone-500">{r.item.title}</span>
                  <span className="ml-auto">
                    <Chip tone={TONE[r.status]}>{MAKEUP_STATUS_LABEL[r.status]}</Chip>
                  </span>
                  {r.finalScore !== null && (
                    <b>
                      {r.finalScore}/{r.item.maxScore}
                    </b>
                  )}
                </Link>
              ))}
            </Section>
          )}
        </>
      )}
    </TeacherLayout>
  )
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode }) {
  const list = Array.isArray(children) ? children : [children]
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="font-bold">{title}</h2>
      {list.length ? children : empty && <p className="text-sm text-stone-500">{empty}</p>}
    </section>
  )
}

function Row({ r, now, children }: { r: TeacherMakeupRow; now: number; children: React.ReactNode }) {
  const fv = useFileViewer()
  return (
    <div data-testid={`mk-${r.student.zipgradeId}`}>
      <Card className="p-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <b>{r.student.name}</b>
          <span className="text-sm text-stone-500">
            {r.className} · {r.item.title} ({r.item.maxScore} คะแนน)
          </span>
          <span className="ml-auto flex gap-1">
            {r.leaves > 0 && <Chip tone="red">ออกจากหน้าจอ {r.leaves}</Chip>}
            <Chip tone={TONE[r.status]}>{MAKEUP_STATUS_LABEL[r.status]}</Chip>
          </span>
        </div>
        {r.status === 'pending' && (
          <p className="text-sm">
            <b>{r.mode === 'paper' ? 'ขอสอบออนไซต์' : 'ขอสอบออนไลน์'}</b> · “{r.reason}”{r.deadline && <span className="text-xs text-stone-500"> · สิทธิ์หมด {fmt.format(r.deadline)} (อีก {leftText(r.deadline - now)})</span>}
          </p>
        )}
        {r.imageKey && r.status === 'pending' && (
          <button type="button" onClick={() => fv.open({ key: r.imageKey!, title: `หลักฐานขอสอบย้อนหลัง · ${r.student.name}` })} className="self-start" aria-label="ดูหลักฐาน">
            <img src={fileUrl(r.imageKey)} alt="หลักฐาน" className="max-h-32 rounded border border-line" />
          </button>
        )}
        {fv.viewer}
        {children}
      </Card>
    </div>
  )
}

function ApproveForm({
  r,
  edit,
  retake,
  onRetake,
  grant,
  itemSetId,
  deadline,
  sets,
  onDone,
  onError,
  label,
}: {
  r?: TeacherMakeupRow
  /** แก้นัดที่อนุมัติแล้ว (เติมค่าเดิม · รหัสเริ่มสอบเดิม) */
  edit?: boolean
  /** ให้สอบใหม่ (ครั้งเดิมสอบไปแล้ว/กำลังสอบ/หมดสิทธิ์) · ใช้ชุด/เวลาทำ/เพดานเดิมเป็นค่าเริ่ม แก้ได้ · รหัสใหม่ */
  retake?: boolean
  onRetake?: (id: string) => void
  grant?: { scoreItemId: string; studentId: string }
  /** ชุดข้อสอบที่ครูเลือกไว้ในรายการสอบ (เลือกให้อัตโนมัติ) */
  itemSetId?: string | null
  deadline?: number | null
  sets: ExamSetSummary[]
  onDone: (msg: string) => void
  onError: (e: unknown) => void
  label?: string
}) {
  const [open, setOpen] = useState(!!r && !edit && !retake)
  const end = deadline ?? r?.deadline ?? null
  const now = Date.now()
  const prev = edit ? r : undefined
  /** ค่าเดิมของครั้งก่อน (ไม่รวมช่วงเวลา) สำหรับให้สอบใหม่ */
  const base = edit || retake ? r : undefined
  const [mode, setMode] = useState<'online' | 'paper'>(r?.mode ?? 'online')
  const [opensAt, setOpensAt] = useState(epochToLocal(prev?.opensAt ?? now))
  const [closesAt, setClosesAt] = useState(epochToLocal(prev?.closesAt ?? (end && end > now ? Math.min(end, now + 3 * 86400_000) : now + 3 * 86400_000)))
  const [day, setDay] = useState(epochToLocal(prev?.opensAt ?? now).slice(0, 10))
  const [duration, setDuration] = useState(base?.durationMin ?? 30)
  const [cap, setCap] = useState(base?.capPct ?? 100)
  const preferred = base?.examSetId ?? r?.item.examSetId ?? itemSetId ?? null
  const [setId, setSetId] = useState(preferred ?? sets[0]?.id ?? '')
  const [shuffle, setShuffle] = useState(true)
  const [proctor, setProctor] = useState(base ? base.proctor : true)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!setId && sets[0]) setSetId(sets.find((x) => x.id === preferred)?.id ?? sets[0].id)
  }, [sets, setId, preferred])
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start rounded-xl border-2 border-board px-3 py-1 text-sm font-bold text-board">
        {label ?? 'ให้สิทธิ์สอบ'}
      </button>
    )
  const chosen = sets.find((s) => s.id === setId)
  async function approve() {
    setBusy(true)
    try {
      // ออนไซต์: ระบุแค่วันสอบ (ทั้งวันตามเวลาไทย)
      const when = mode === 'paper' ? { opensAt: localToEpoch(`${day}T00:00`), closesAt: localToEpoch(`${day}T23:59`), durationMin: 60 } : { opensAt: localToEpoch(opensAt), closesAt: localToEpoch(closesAt), durationMin: duration }
      const body = { mode, ...when, capPct: cap, examSetId: mode === 'online' ? setId || null : null, shuffle, proctor: mode === 'online' && proctor }
      if (retake && r) {
        if (r.status === 'in_progress' && !window.confirm(`${r.student.name} กำลังสอบอยู่ — ยกเลิกครั้งนี้แล้วให้สอบใหม่?`)) return
        const res = await api<{ id: string; code: string }>(`/api/teacher/makeup-exams/${r.id}/retake`, { body })
        setOpen(false)
        onDone(mode === 'online' ? `ให้สอบใหม่แล้ว · รหัสเริ่มสอบใหม่ ${res.code} (รหัสเดิมใช้ไม่ได้) · แจ้งนักเรียนแล้ว` : 'ให้สอบใหม่แล้ว (สอบออนไซต์) · แจ้งนักเรียนแล้ว')
        onRetake?.(res.id)
        return
      }
      const res = r ? await api<{ code: string }>(`/api/teacher/makeup-exams/${r.id}/approve`, { method: 'PUT', body }) : await api<{ code: string }>('/api/teacher/makeup-exams', { body: { ...body, ...grant } })
      if (edit) {
        setOpen(false)
        onDone(mode === 'online' ? `แก้ไขแล้ว · แจ้งนักเรียนแล้ว · รหัสเริ่มสอบเดิม ${res.code}` : 'แก้ไขแล้ว · แจ้งนักเรียนแล้ว')
      } else onDone(mode === 'online' ? `อนุมัติแล้ว · รหัสเริ่มสอบ ${res.code} (บอกนักเรียนตอนนัดสอบ)` : 'อนุมัติแล้ว (สอบออนไซต์) · ใส่คะแนนหลังสอบ')
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }
  async function reject() {
    if (!r) return
    setBusy(true)
    try {
      await api(`/api/teacher/makeup-exams/${r.id}/reject`, { method: 'PUT', body: { note } })
      onDone('ไม่อนุมัติแล้ว')
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid gap-2 rounded-xl bg-stone-50 p-3 text-sm sm:grid-cols-2" data-testid={retake ? 'retake-form' : undefined}>
      {retake && (
        <p className="sm:col-span-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
          🔁 ให้สอบใหม่: ครั้งเดิมเก็บไว้เป็นประวัติ{r?.status === 'in_progress' ? ' (ครั้งที่กำลังทำจะถูกยกเลิก)' : ''} · ได้รหัสเริ่มสอบใหม่ · คะแนนเดิมในสมุดคะแนนยังอยู่จนกว่าจะให้คะแนนครั้งใหม่ (ทับช่องเดิม)
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2" role="radiogroup" aria-label="รูปแบบสอบ">
        {(['online', 'paper'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`flex-1 rounded-xl border-2 py-1.5 font-bold ${mode === m ? 'border-board bg-board-soft text-board' : 'border-line bg-white'}`}>
            {m === 'online' ? 'ออนไลน์ (ระบบตรวจ)' : 'ออนไซต์ (กระดาษต่อหน้าครู)'}
          </button>
        ))}
      </div>
      {mode === 'paper' ? (
        <label>
          วันสอบ
          <input type="date" aria-label="วันสอบ" className={input} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      ) : (
        <>
          <label>
            เริ่มสอบได้ตั้งแต่
            <input type="datetime-local" aria-label="เริ่มสอบได้ตั้งแต่" className={input} value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
          </label>
          <label>
            ถึง (เริ่มได้ไม่เกิน)
            <input type="datetime-local" aria-label="เริ่มสอบได้ถึง" className={input} value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
          </label>
          <label>
            เวลาทำ (นาที)
            <input type="number" aria-label="เวลาทำ (นาที)" min={5} max={240} className={input} value={duration} onChange={(e) => setDuration(Number(e.target.value) || 30)} />
          </label>
        </>
      )}
      <label>
        เพดานคะแนน (% ของคะแนนเต็ม)
        <select aria-label="เพดานคะแนน" className={input} value={cap} onChange={(e) => setCap(Number(e.target.value))}>
          {[100, 90, 80, 70, 60, 50].map((p) => (
            <option key={p} value={p}>
              {p}%{p === 100 ? ' (เต็มเหมือนสอบจริง)' : ''}
            </option>
          ))}
        </select>
      </label>
      {mode === 'online' && (
        <>
          <label className="sm:col-span-2">
            ชุดข้อสอบ{' '}
            {sets.length ? (
              <select aria-label="ชุดข้อสอบ" className={input} value={setId} onChange={(e) => setSetId(e.target.value)}>
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({countLabel(s)} · {s.kind === 'typed' ? 'พิมพ์ในระบบ' : 'PDF'})
                  </option>
                ))}
              </select>
            ) : (
              <Link to="/teacher/exam-sets" className="text-board underline">
                ยังไม่มีชุดข้อสอบ — สร้างก่อน
              </Link>
            )}
          </label>
          {chosen?.kind === 'typed' && (
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /> สลับลำดับข้อและตัวเลือกให้นักเรียนคนนี้
            </label>
          )}
          <label className="flex items-start gap-2 sm:col-span-2">
            <input type="checkbox" className="mt-1" checked={proctor} onChange={(e) => setProctor(e.target.checked)} aria-label="คุมสอบด้วยกล้อง" />
            <span>
              📷 คุมสอบด้วยกล้อง <span className="text-xs text-stone-500">— กล้องหลังสแกนโต๊ะก่อนเริ่ม · กล้องหน้าถ่ายสุ่มระหว่างสอบ · สุ่มสแกนซ้ำ 1 ครั้ง · ลบภาพเองหลังสอบ {PROCTOR_RETENTION_DAYS} วัน</span>
            </span>
          </label>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button onClick={() => void approve()} disabled={busy || (mode === 'online' && !setId) || (mode === 'paper' && !day)}>
          {retake ? 'ยืนยันให้สอบใหม่' : edit ? 'บันทึกการแก้ไข' : r ? 'อนุมัติ' : (label ?? 'ให้สิทธิ์สอบ')}
        </Button>
        {r && !edit && !retake && (
          <>
            <input aria-label="เหตุผลที่ไม่อนุมัติ" placeholder="เหตุผล (ถ้าไม่อนุมัติ)" className="flex-1 min-w-32 rounded-xl border-2 border-line px-2 py-1" value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="button" disabled={busy} onClick={() => void reject()} className="rounded-xl border-2 border-red-300 px-3 py-1 font-bold text-red-700">
              ไม่อนุมัติ
            </button>
          </>
        )}
        {(!r || edit || retake) && (
          <button type="button" className="text-stone-500 underline" onClick={() => setOpen(false)}>
            ยกเลิก
          </button>
        )}
      </div>
    </div>
  )
}

const EVENT_LABEL: Record<string, string> = { start: 'เริ่มสอบ', leave: 'ออกจากหน้าสอบ', return: 'กลับมา', device: 'เปิดจากเครื่องอื่น', 'camera-off': 'กล้องปิด (นับเป็นออกจากหน้าสอบ)', submit: 'ส่งคำตอบ', 'auto-submit': 'ส่งอัตโนมัติ (ออกจากหน้าจอครบ)', timeout: 'หมดเวลา ระบบส่งให้' }

/** ตรวจรายคน: คำตอบเทียบเฉลย · บันทึกการสอบ · กระดาษ ZipGrade ที่ฝนแล้ว · ให้คะแนน */
export function TeacherMakeupExamDetail() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [d, setD] = useState<TeacherMakeupDetail | null>(null)
  const [score, setScore] = useState('')
  const [note, setNote] = useState('')
  const [marks, setMarks] = useState<Marks>({ points: [], correct: '' })
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const [sets, setSets] = useState<ExamSetSummary[]>([])
  useEffect(() => {
    api<ExamSetSummary[]>('/api/teacher/exam-sets')
      .then(setSets)
      .catch(() => {})
  }, [])
  const load = useCallback(() => {
    api<TeacherMakeupDetail>(`/api/teacher/makeup-exams/${id}`)
      .then((x) => {
        setD(x)
        // มีข้ออัตนัย: คะแนนปรนัยอย่างเดียวยังไม่ใช่คะแนนรวม
        setScore(String(x.finalScore ?? x.autoScore ?? (x.written.length ? '' : (x.graded?.capped ?? ''))))
        setMarks(marksOf(x))
        setNote(x.teacherNote)
      })
      .catch((e) => setError(handle(e)))
  }, [id, handle])
  useEffect(load, [load])

  async function grade() {
    setError(null)
    try {
      await api(`/api/teacher/makeup-exams/${id}/grade`, { method: 'PUT', body: { score: Number(score), note, ...(d?.written.length ? { points: readMarks(d, marks).points, choiceCorrect: d.graded || !d.key.length ? null : readMarks(d, marks).correct } : {}) } })
      setFlash('บันทึกคะแนนแล้ว · ลงช่องสอบเดิมในสมุดคะแนน')
      load()
    } catch (e) {
      setError(handle(e))
    }
  }

  return (
    <TeacherLayout>
      <Link to="/teacher/makeup-exams" className="text-sm text-stone-500">
        ← สอบย้อนหลัง
      </Link>
      <ErrorBox message={error} />
      {flash && (
        <p className="rounded-xl bg-board-soft px-3 py-2 text-sm font-semibold text-board" role="status">
          {flash}
        </p>
      )}
      {!d && !error && <Loading />}
      {d && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-auto text-2xl font-extrabold">
              {d.student.name} · {d.item.title}
            </h1>
            <Chip tone={TONE[d.status]}>{MAKEUP_STATUS_LABEL[d.status]}</Chip>
          </div>
          <p className="text-sm text-stone-500">
            {d.className} · {d.mode === 'online' ? `ออนไลน์ · ${d.examSet?.title ?? ''}` : 'ออนไซต์ (กระดาษ)'} · เพดาน {d.capPct}% · “{d.reason}”
          </p>
          {d.status === 'approved' && d.mode === 'online' && d.code && (
            <p className="text-sm" data-testid="detail-code">
              <span className="rounded-xl bg-amber-100 px-3 py-1 font-extrabold tracking-widest text-amber-900">🔑 {d.code}</span>
              <span className="ml-2 text-stone-500">
                รหัสเริ่มสอบ · เริ่มได้ {d.opensAt && fmt.format(d.opensAt)} – {d.closesAt && fmt.format(d.closesAt)} · {d.durationMin} นาที
              </span>
            </p>
          )}
          {d.status === 'approved' && <ApproveForm key={`${d.id}-${d.opensAt}-${d.closesAt}-${d.capPct}-${d.mode}`} r={d} edit sets={sets} onDone={(m) => (setFlash(m), load())} onError={(e) => setError(handle(e))} label="✏️ แก้ไขนัดสอบ" />}
          {RETAKE_FROM.includes(d.status) && !d.attempts.some((a) => a.id !== d.id && a.createdAt > d.createdAt) && (
            <ApproveForm key={`retake-${d.id}`} r={d} retake sets={sets} onDone={setFlash} onRetake={(nid) => navigate(`/teacher/makeup-exams/${nid}`)} onError={(e) => setError(handle(e))} label="🔁 ให้สอบใหม่" />
          )}
          {d.attempts.length > 1 && (
            <Card className="p-3 text-sm" data-testid="attempts">
              <b>ประวัติการสอบย้อนหลังรายการนี้ ({d.attempts.length} ครั้ง)</b>
              <ol className="mt-1 flex flex-col gap-1">
                {d.attempts.map((a, i) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-stone-500">ครั้งที่ {d.attempts.length - i}</span>
                    {a.id === d.id ? <b>(หน้านี้)</b> : <Link to={`/teacher/makeup-exams/${a.id}`} className="underline text-board">{fmt.format(a.createdAt)}</Link>}
                    <Chip tone={TONE[a.status]}>{MAKEUP_STATUS_LABEL[a.status]}</Chip>
                    {a.finalScore !== null ? <b>{a.finalScore}/{d.item.maxScore}</b> : a.autoScore !== null && <span>อัตโนมัติ {a.autoScore}</span>}
                    {a.teacherNote && <span className="text-xs text-stone-500">{a.teacherNote}</span>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
          <div className="grid gap-4 lg:grid-cols-2 items-start [&>*]:min-w-0">
            {d.written.length > 0 && (
              <WrittenGrading
                d={d}
                marks={marks}
                onChange={(m) => {
                  setMarks(m)
                  // ให้คะแนนยังไม่ครบ = ล้างช่องคะแนนรวม กันบันทึกคะแนนเก่า
                  setScore(String(readMarks(d, m).total?.capped ?? ''))
                }}
              />
            )}
            <Card className="p-4 flex flex-col gap-3">
              {d.graded && !d.written.length && (
                <p className="text-lg" data-testid="auto-score">
                  ตรวจอัตโนมัติ: ถูก <b>{d.graded.correct}</b>/{d.graded.total} ข้อ = <b>{d.graded.raw}</b>
                  {d.graded.capped < d.graded.raw && <> → เพดาน {d.capPct}% = <b>{d.graded.capped}</b></>} / {d.item.maxScore}
                  {d.key.some((k) => k < 0) && <span className="block text-xs text-amber-800">รวมข้อให้คะแนนฟรี 🎁 {d.key.filter((k) => k < 0).length} ข้อ (ทุกคนได้)</span>}
                </p>
              )}
              {!d.graded && !d.written.length && d.capPct < 100 && (
                <label className="text-sm font-semibold">
                  คะแนนดิบจาก ZipGrade / กระดาษ{' '}
                  <input
                    aria-label="คะแนนดิบ"
                    inputMode="decimal"
                    className="w-24 rounded-xl border-2 border-line px-3 py-1.5"
                    onChange={(e) => {
                      const raw = Number(e.target.value)
                      if (e.target.value === '' || Number.isNaN(raw)) return
                      setScore(String(Math.min(raw, Math.round(((d.item.maxScore * d.capPct) / 100) * 100) / 100)))
                    }}
                  />
                  <span className="ml-1 text-xs font-normal text-stone-500">→ ระบบคิดเพดาน {d.capPct}% (สูงสุด {Math.round(((d.item.maxScore * d.capPct) / 100) * 100) / 100}) ลงช่องด้านล่างให้</span>
                </label>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm font-semibold">
                  คะแนนที่บันทึก
                  <input aria-label="คะแนนสอบย้อนหลัง" inputMode="decimal" className="block w-28 rounded-xl border-2 border-line px-3 py-1.5 text-lg font-bold" value={score} onChange={(e) => setScore(e.target.value)} />
                </label>
                <span className="pb-2">/ {d.item.maxScore}</span>
                <input aria-label="หมายเหตุคะแนน" placeholder="หมายเหตุ (ไม่บังคับ)" className="flex-1 min-w-32 rounded-xl border-2 border-line px-3 py-1.5" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button onClick={() => void grade()} disabled={score === '' || Number.isNaN(Number(score)) || d.status === 'pending'}>
                  บันทึกคะแนน
                </Button>
              </div>
              <div>
                <b className="text-sm">บันทึกการสอบ</b>
                {!d.events.length && <p className="text-sm text-stone-500">ยังไม่ได้เริ่มสอบ</p>}
                <ul className="text-sm" data-testid="exam-log">
                  {d.events.map((e, i) => (
                    <li key={i} className={['leave', 'device', 'auto-submit', 'camera-off'].includes(e.kind) ? 'text-red-700 font-semibold' : ''}>
                      {fmt.format(e.at)} · {EVENT_LABEL[e.kind] ?? e.kind}
                      {e.ms ? ` (${Math.round(e.ms / 1000)} วินาที)` : ''}
                    </li>
                  ))}
                </ul>
                {d.startedAt && d.submittedAt && <p className="text-xs text-stone-500">ใช้เวลา {Math.round((d.submittedAt - d.startedAt) / 60_000)} นาที</p>}
              </div>
              {d.examSet && d.key.length > 0 && !d.key.some((k) => k >= 0) && d.startedAt && (
                <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900" data-testid="zipgrade-mode">
                  📄 ชุดนี้ไม่มีเฉลยในระบบ — ดาวน์โหลด <b>กระดาษคำตอบที่ฝนให้แล้ว</b> (ด้านล่าง) ไปสแกนใน ZipGrade {d.written.length ? 'แล้วกรอกจำนวนข้อที่ถูกในช่องให้คะแนนรายข้อ ระบบรวมคะแนนให้' : `แล้วกรอกคะแนนดิบ ระบบคิดเพดาน ${d.capPct}% ให้`}
                </p>
              )}
              {d.key.some((k) => k >= 0) && d.startedAt && (
                <div className="grid grid-cols-5 gap-1 text-sm" aria-label="คำตอบเทียบเฉลย">
                  {d.key.map((k, i) => {
                    const a = d.answers[i] ?? -1
                    if (k < 0)
                      return (
                        <span key={i} className="rounded-lg bg-amber-50 px-1.5 py-0.5 text-amber-800" title="ข้อให้คะแนนฟรี">
                          {i + 1}. {a < 0 ? '–' : EXAM_LETTERS[a]} <span className="text-xs">🎁ฟรี</span>
                        </span>
                      )
                    return (
                      <span key={i} className={`rounded-lg px-1.5 py-0.5 ${a === k ? 'bg-ok-soft text-ok' : 'bg-red-50 text-red-700'}`}>
                        {i + 1}. {a < 0 ? '–' : EXAM_LETTERS[a]}
                        {a !== k && <span className="text-xs"> ({EXAM_LETTERS[k]})</span>}
                      </span>
                    )
                  })}
                </div>
              )}
            </Card>
            {d.proctor && d.startedAt && <ProctorPhotos d={d} />}
            {d.startedAt && d.examSet && d.key.length > 0 && (
              <Card className="p-3 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <b className="mr-auto">กระดาษคำตอบ ZipGrade (ฝนให้แล้ว)</b>
                  <Button variant="ghost" onClick={() => sheet.current && void downloadA4Pdf(sheet.current, `zipgrade-${d.student.zipgradeId}-${d.item.title}.pdf`)}>
                    <Icon n="download" /> PDF
                  </Button>
                </div>
                <div className="overflow-auto border border-line" style={{ maxHeight: '70vh' }}>
                  <div ref={sheet} style={{ zoom: 0.6 }}>
                    <ZipgradeSheet title={`${d.item.title} (สอบย้อนหลัง)`} name={d.student.name} className={d.className} zipgradeId={d.student.zipgradeId} answers={d.answers} choiceCount={d.examSet.choiceCount} note={d.submittedAt ? `ส่งเมื่อ ${fmt.format(d.submittedAt)}` : undefined} />
                  </div>
                </div>
              </Card>
            )}
          </div>
        </>
      )}
    </TeacherLayout>
  )
}

/** ภาพคุมสอบเรียงตามเวลา · ภาพแรกหลังกลับมาจากการออกจากหน้าจอมีกรอบแดง */
function ProctorPhotos({ d }: { d: TeacherMakeupDetail }) {
  const [big, setBig] = useState<string | null>(null)
  const returns = d.events.filter((e) => e.kind === 'return' || e.kind === 'camera-off').map((e) => e.at)
  const flagged = new Set(returns.map((t) => d.photos.find((p) => p.at >= t)?.key).filter(Boolean))
  const time = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const day = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const deleteAt = d.submittedAt ? proctorDeleteAt(d.submittedAt) : null
  const deleted = !d.photos.length && deleteAt !== null && Date.now() >= deleteAt
  return (
    <Card className="p-3 flex flex-col gap-2 lg:col-span-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <b className="mr-auto">📷 ภาพคุมสอบ ({d.photos.length})</b>
        {d.consentAt && <span className="text-xs text-board" data-testid="pdpa-consent">🔒 นักเรียนยินยอม PDPA เมื่อ {time.format(d.consentAt)}</span>}
        <span className="text-xs text-stone-500">เฉพาะครูดูได้ · ลบอัตโนมัติ {PROCTOR_RETENTION_DAYS} วันหลังสอบ · กรอบแดง = ภาพแรกหลังออกจากหน้าจอ/กล้องปิด</span>
      </div>
      {d.photos.length > 0 && deleteAt && (
        <p className={`text-sm ${d.status === 'submitted' ? 'rounded-lg bg-amber-50 px-3 py-2 font-semibold text-amber-900' : 'text-stone-600'}`} data-testid="proctor-delete-at">
          ภาพชุดนี้จะถูกลบ {day.format(deleteAt)} น.{d.status === 'submitted' && ' — ดูภาพก่อนถึงเวลานี้ ลบแล้วกู้คืนไม่ได้'}
        </p>
      )}
      {deleted && <p className="text-sm text-stone-600">ภาพถูกลบอัตโนมัติแล้ว (ครบ {PROCTOR_RETENTION_DAYS} วันหลังสอบ)</p>}
      {!d.photos.length && !deleted && <p className="text-sm text-red-700">ไม่มีภาพจากกล้อง</p>}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8" data-testid="proctor-photos">
        {d.photos.map((p) => (
          <button key={p.key} type="button" onClick={() => setBig(p.key)} className={`flex flex-col overflow-hidden rounded-lg border-2 text-left text-[11px] ${flagged.has(p.key) ? 'border-red-500' : p.kind === 'face' ? 'border-line' : 'border-amber-400'}`}>
            <img src={fileUrl(p.key)} alt={`${PROCTOR_KIND_LABEL[p.kind]} ${time.format(p.at)}`} loading="lazy" className="aspect-[3/4] w-full bg-stone-100 object-cover" />
            <span className="px-1 py-0.5">
              {time.format(p.at)} · {PROCTOR_KIND_LABEL[p.kind]}
            </span>
          </button>
        ))}
      </div>
      {big && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setBig(null)} role="dialog" aria-label="ภาพคุมสอบ">
          <img src={fileUrl(big)} alt="ภาพคุมสอบขนาดใหญ่" className="max-h-full max-w-full rounded-xl" />
        </div>
      )}
    </Card>
  )
}
