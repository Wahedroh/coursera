import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import PracticePaperForm, { blankPaper, type PaperDraft } from '../components/PracticePaperForm'
import { READY_LEVELS, readiness, SET_KINDS, type SetKind, type PaperInput, type TeacherPracticeDetail, TeacherPracticeSet, TeacherPracticeStudent } from '../../shared/practice'
import { FillText } from '../components/FillAnswer'
import MathText from '../components/MathText'
import { Button, Card, Chip, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'

const day = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short' })
const TOP = 5
/** ข้อที่ "ควรเน้น": ตอบแล้วอย่างน้อย 3 คน และผิดตั้งแต่ครึ่งหนึ่ง */
const FOCUS = { answered: 3, ratio: 0.5 }

/** สนามลองทำ (ครู): เปิดชุดคำถามให้แต่ละห้องลองทำเอง + ข้อที่เด็กผิดมากที่สุดก่อนเริ่มสอน */
export default function TeacherPractice() {
  const handle = useTeacherErrorHandler()
  const [params, setParams] = useSearchParams()
  const [sets, setSets] = useState<TeacherPracticeSet[] | null>(null)
  const [d, setD] = useState<TeacherPracticeDetail | null>(null)
  const [classId, setClassId] = useState('')
  const [all, setAll] = useState(false)
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paper, setPaper] = useState<PaperDraft | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const quizId = params.get('quiz') || sets?.[0]?.id || ''

  const loadSets = useCallback(() => api<TeacherPracticeSet[]>('/api/teacher/practice').then(setSets).catch((e) => setError(handle(e))), [handle])
  useEffect(() => void loadSets(), [loadSets])
  const load = useCallback(async () => {
    if (!quizId) return
    try {
      setD(await api<TeacherPracticeDetail>(`/api/teacher/practice/${quizId}${classId ? `?classId=${classId}` : ''}`))
    } catch (e) {
      setError(handle(e))
    }
  }, [quizId, classId, handle])
  useEffect(() => {
    let alive = true
    if (quizId)
      api<TeacherPracticeDetail>(`/api/teacher/practice/${quizId}${classId ? `?classId=${classId}` : ''}`)
        .then((x) => alive && setD(x))
        .catch((e) => alive && setError(handle(e)))
    return () => {
      alive = false
    }
  }, [quizId, classId, handle])

  async function setOpen(cls: string, on: boolean, opensAt: number | null = null) {
    setBusy(cls)
    setError(null)
    try {
      await api(`/api/teacher/practice/${quizId}/classes/${cls}`, on ? { method: 'PUT', body: { opensAt } } : { method: 'DELETE' })
      await Promise.all([load(), loadSets()])
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(null)
    }
  }

  const current = sets?.find((s) => s.id === quizId)
  async function markKind(kind: SetKind | null) {
    setError(null)
    try {
      await api(`/api/teacher/practice/${quizId}/kind`, { method: 'PUT', body: { kind } })
      setSets((all) => all?.map((s) => (s.id === quizId ? { ...s, kind } : s)) ?? null)
    } catch (e) {
      setError(handle(e))
    }
  }
  async function editPaper() {
    try {
      setNote(null)
      setPaper(await api<PaperInput & { id: string }>(`/api/teacher/practice/papers/${quizId}`))
    } catch (e) {
      setError(handle(e))
    }
  }
  async function removePaper() {
    if (!window.confirm(`ลบข้อสอบ “${current?.title}”?`)) return
    setError(null)
    try {
      await api(`/api/teacher/practice/papers/${quizId}`, { method: 'DELETE' })
      setD(null)
      setParams({}, { replace: true })
      await loadSets()
    } catch (e) {
      setError(handle(e))
    }
  }
  async function saved(id: string, regraded: number) {
    setPaper(null)
    setNote(regraded ? `บันทึกแล้ว · ตรวจผลใหม่ให้นักเรียน ${regraded} รอบ` : 'บันทึกแล้ว · เปิดให้ห้องที่ต้องการได้เลย')
    setParams({ quiz: id }, { replace: true })
    await loadSets()
    if (id === quizId) await load()
  }

  const ranked = d ? d.items.filter((i) => i.wrong > 0).sort((a, b) => b.wrong / b.answered - a.wrong / a.answered || b.wrong - a.wrong || a.index - b.index) : []
  const focus = ranked.filter((i) => i.answered >= FOCUS.answered && i.wrong / i.answered >= FOCUS.ratio).slice(0, 2)
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)

  return (
    <TeacherLayout>
      <h1 className="text-2xl font-extrabold">
        <Icon n="target" /> สนามลองทำ
      </h1>
      <p className="text-sm text-stone-500 -mt-2">เปิดข้อสอบจำลองให้แต่ละห้องลองทำเองก่อนเรียน · ไม่เก็บคะแนน · รู้ก่อนสอนว่าเด็กติดตรงไหน</p>
      <ErrorBox message={error} />
      {note && (
        <p role="status" className="rounded-xl bg-board-soft px-3 py-2 text-sm font-semibold text-board">
          {note}
        </p>
      )}
      {!paper && (
        <Button className="self-start" onClick={() => (setNote(null), setPaper(blankPaper()))}>
          + อัปโหลดข้อสอบ (PDF/รูป)
        </Button>
      )}
      {paper && <PracticePaperForm key={paper.id ?? 'new'} initial={paper} onError={handle} onSaved={(id, n) => void saved(id, n)} onCancel={() => setPaper(null)} />}
      {!sets && !error && <Loading />}
      {!paper && sets?.length === 0 && (
        <Card className="p-6 text-center">
          <p className="font-bold">ยังไม่มีข้อสอบ</p>
          <Link to="/teacher/card-game" className="font-bold text-board underline">
            หรือพิมพ์คำถามเองที่หน้าเกมการ์ด
          </Link>
        </Card>
      )}
      {!paper && sets && sets.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="ชุดข้อสอบ" className="min-w-0 max-w-full border-2 border-line rounded-xl px-3 py-2 bg-white font-semibold" value={quizId} onChange={(e) => (setOpenRow(null), setAll(false), setParams({ quiz: e.target.value }, { replace: true }))}>
              {sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.kind ? `${SET_KINDS.find((k) => k.kind === s.kind)!.icon} ` : ''}
                  {s.title} ({s.count} ข้อ){s.openClasses ? ` · เปิด ${s.openClasses} ห้อง` : ''}
                </option>
              ))}
            </select>
            {current?.paper ? (
              <>
                <button type="button" className="text-sm font-bold text-board underline" onClick={() => void editPaper()}>
                  แก้ข้อสอบ/เฉลย
                </button>
                <button type="button" className="text-sm font-bold text-red-700 underline" onClick={() => void removePaper()}>
                  ลบ
                </button>
              </>
            ) : (
              <Link to="/teacher/card-game" className="text-sm font-bold text-board underline">
                แก้/เพิ่มชุดคำถาม
              </Link>
            )}
          </div>
          {current && (
            <div role="group" aria-label="ชุดนี้เป็น" className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-full font-semibold text-stone-500 sm:w-auto">ชุดนี้เป็น</span>
              {[...SET_KINDS, { kind: null, icon: '', label: 'ไม่ระบุ' }].map((k) => (
                <button
                  key={k.label}
                  type="button"
                  aria-pressed={current.kind === k.kind}
                  onClick={() => void markKind(k.kind)}
                  className={`min-h-11 rounded-xl border-2 px-3 font-bold ${current.kind === k.kind ? 'border-board bg-board-soft text-board' : 'border-line bg-white text-stone-600'}`}
                >
                  {k.icon} {k.label}
                </button>
              ))}
            </div>
          )}
          {!d || d.id !== quizId ? (
            !error && <Loading />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 items-start">
              <Card className="p-4 flex flex-col" data-testid="practice-classes">
                <h2 className="text-lg font-bold">เปิดให้ห้องไหนบ้าง</h2>
                <p className="pb-2 text-xs text-stone-500">ชุดที่เปิดแล้วนักเรียนดูเฉลยได้หลังทำครบ จึงไม่ควรนำไปเก็บคะแนนซ้ำ</p>
                {d.classes.map((c) => {
                  const on = c.opensAt !== null && c.opensAt <= Date.now()
                  const later = c.opensAt !== null && !on
                  return (
                    <div key={c.id} className="border-t border-stone-100 py-3" data-testid="practice-class">
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <b>{c.name}</b>
                          {(on || c.tried > 0) && (
                            <>
                              <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                                <div className="h-full bg-board" style={{ width: `${c.students ? (c.tried / c.students) * 100 : 0}%` }} />
                              </div>
                              <button type="button" aria-expanded={openRow === c.id} onClick={() => setOpenRow(openRow === c.id ? null : c.id)} className="mt-1 text-sm text-stone-600 underline">
                                ลองแล้ว {c.tried}/{c.students} คน · ดูรายคน
                              </button>
                            </>
                          )}
                          {later && (
                            <p className="text-sm text-amber-800">
                              ตั้งเปิด {day.format(c.opensAt!)}{' '}
                              <button type="button" className="underline" disabled={busy === c.id} onClick={() => void setOpen(c.id, false)}>
                                ยกเลิก
                              </button>
                            </p>
                          )}
                          {c.opensAt === null && (
                            <label className="mt-1 flex items-center gap-2 text-sm text-stone-600">
                              หรือตั้งวันเปิด
                              <input type="date" min={today} aria-label={`วันเปิด ${c.name}`} className="rounded-lg border border-line bg-white px-2 py-0.5" value="" onChange={(e) => e.target.value && void setOpen(c.id, true, Date.parse(`${e.target.value}T00:00:00+07:00`))} />
                            </label>
                          )}
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={`เปิดให้ ${c.name}`}
                          disabled={busy === c.id}
                          onClick={() => void setOpen(c.id, !on)}
                          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-board' : 'bg-stone-300'}`}
                        >
                          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-1'}`} />
                        </button>
                      </div>
                      {openRow === c.id && <ClassRows quizId={quizId} classId={c.id} tried={c.tried} />}
                    </div>
                  )
                })}
              </Card>
              <Card className="p-4 flex flex-col gap-3" data-testid="practice-items">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">ข้อที่เด็กผิดมากที่สุด</h2>
                  <select aria-label="ดูเฉพาะห้อง" className="rounded-lg border-2 border-line bg-white px-2 py-1 text-sm font-semibold" value={classId} onChange={(e) => setClassId(e.target.value)}>
                    <option value="">ทุกห้อง</option>
                    {d.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                {d.ready && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-line p-3" data-testid="practice-ready">
                    <span>
                      ความพร้อมสอบจริงเฉลี่ย <b className="text-xl">{d.ready.avg}%</b>
                    </span>
                    {READY_LEVELS.map((l, i) => (
                      <Chip key={l.label} tone={l.tone}>
                        {l.label} {d.ready!.levels[i]} คน
                      </Chip>
                    ))}
                  </div>
                )}
                <p className="text-xs text-stone-500">นับจากการทำครั้งแรกของแต่ละคน ({d.sample} คน)</p>
                {!d.sample && <p className="text-sm text-stone-500">ยังไม่มีใครทำชุดนี้จบ — เปิดให้ห้องแล้วกลับมาดูก่อนเข้าสอน</p>}
                {d.sample > 0 && !ranked.length && <p className="text-sm font-semibold text-board">ยังไม่มีข้อที่มีคนผิด 🎉</p>}
                {(all ? ranked : ranked.slice(0, TOP)).map((i) => {
                  const pct = Math.round((i.wrong / i.answered) * 100)
                  return (
                    <div key={i.index} data-testid="practice-item">
                      <div className="flex items-start gap-2 text-sm">
                        <b className="shrink-0">ข้อ {i.index + 1}</b>
                        <span className="min-w-0 flex-1">
                          {i.q && (
                            <span className="line-clamp-2">
                              <MathText text={i.q} />
                            </span>
                          )}
                          {i.image && <img src={`/api/files/${i.image}`} alt={`โจทย์ข้อ ${i.index + 1}`} loading="lazy" className="mt-1 max-h-20 rounded-lg border border-line" />}
                        </span>
                        <b className="shrink-0 tabular-nums">{pct}%</b>
                      </div>
                      <div className="mt-1 h-3 overflow-hidden rounded-full bg-line" title={`ผิด ${i.wrong} จาก ${i.answered} คน`}>
                        <div className="h-full bg-board" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-xs text-stone-500">
                        ผิด {i.wrong} จาก {i.answered} คน
                      </p>
                      {i.fill && (
                        <p className="text-sm" data-testid="practice-common">
                          เฉลย{' '}
                          <b className="text-board">
                            <FillText text={i.fill.answer} unit={i.fill.unit} />
                          </b>
                          {i.fill.common.map((w) => (
                            <span key={w.text}>
                              {' '}
                              · ตอบ{' '}
                              <b>
                                <FillText text={w.text} />
                              </b>{' '}
                              ({w.n} คน)
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                  )
                })}
                {ranked.length > TOP && (
                  <button type="button" onClick={() => setAll(!all)} className="self-start text-sm font-bold text-board underline">
                    {all ? 'ย่อ' : `ดูครบ ${ranked.length} ข้อ`}
                  </button>
                )}
                {focus.length > 0 && (
                  <p className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm" data-testid="practice-focus">
                    <b>คาบหน้าควรเน้น:</b> {focus.map((i) => `ข้อ ${i.index + 1}`).join(' และ ')} (ผิดตั้งแต่ครึ่งหนึ่งของคนที่ลอง)
                  </p>
                )}
              </Card>
            </div>
          )}
        </>
      )}
    </TeacherLayout>
  )
}

/** ผลรายคนของห้อง: ครั้งแรก · ดีที่สุด · ทำกี่ครั้ง */
function ClassRows({ quizId, classId, tried }: { quizId: string; classId: string; tried: number }) {
  const handle = useTeacherErrorHandler()
  const [rows, setRows] = useState<TeacherPracticeStudent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    api<TeacherPracticeStudent[]>(`/api/teacher/practice/${quizId}/classes/${classId}`)
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(handle(e)))
    return () => {
      alive = false
    }
  }, [quizId, classId, tried, handle])
  if (error) return <ErrorBox message={error} />
  if (!rows) return <Loading />
  return (
    <table className="mt-2 w-full text-sm" data-testid="practice-students">
      <thead className="text-left text-xs text-stone-500">
        <tr>
          <th className="font-semibold">ชื่อ</th>
          <th className="text-right font-semibold">ความพร้อม</th>
          <th className="text-right font-semibold">ครั้งแรก</th>
          <th className="text-right font-semibold">ดีที่สุด</th>
          <th className="text-right font-semibold">ทำ</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={`border-t border-stone-100 ${r.tries ? '' : 'text-stone-400'}`}>
            <td className="py-1">{r.name}</td>
            <td className="text-right tabular-nums">{r.first ? <Chip tone={readiness(r.first).tone}>{readiness(r.first).pct}%</Chip> : '–'}</td>
            <td className="text-right tabular-nums">{r.first ? `${r.first.correct}/${r.first.total}` : '–'}</td>
            <td className="text-right tabular-nums">{r.best ? `${r.best.correct}/${r.best.total}` : '–'}</td>
            <td className="text-right tabular-nums">{r.tries ? `${r.tries} ครั้ง` : 'ยังไม่ลอง'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
