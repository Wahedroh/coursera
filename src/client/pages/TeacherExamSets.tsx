import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { EXAM_LETTERS, MAX_EXAM_QUESTIONS, answerKey, countLabel, hasKey, type ExamQuestion, type ExamSet, type ExamSetSummary, type WrittenQuestion } from '../../shared/makeupExam'
import { parseAnswer } from '../../shared/mathAnswer'
import { AnswerKeyGrid, ExamPageFiles } from '../components/ExamPages'
import Icon from '../components/Icon'
import VideoQuestionsEditor from '../components/VideoQuestionsEditor'
import WrittenEditor, { writtenProblem } from '../components/WrittenEditor'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

/** zipgrade = ไม่ต้องใส่เฉลย ระบบฝนกระดาษคำตอบให้ครูไปสแกนใน ZipGrade · system = ใส่เฉลย ระบบตรวจให้ */
type Grader = 'zipgrade' | 'system'
type Draft = { id: string | null; kind: 'typed' | 'pages'; grader: Grader; title: string; questions: ExamQuestion[]; pageKeys: string[]; answers: number[]; choiceCount: number; written: WrittenQuestion[]; choicePoints: number }
const blank = (kind: Draft['kind']): Draft => ({ id: null, kind, grader: 'zipgrade', title: '', questions: [{ q: '', choices: ['', '', '', ''], answer: -1 }], pageKeys: [], answers: Array.from({ length: 10 }, () => -1), choiceCount: 4, written: [], choicePoints: 1 })
/** เปลี่ยนวิธีตรวจ: ZipGrade ล้างเฉลยทั้งหมด · ระบบตรวจ ให้ข้อพิมพ์เริ่มที่ตัวเลือกแรก (ครูแก้ได้) */
const withGrader = (d: Draft, grader: Grader): Draft =>
  grader === 'zipgrade'
    ? { ...d, grader, questions: d.questions.map((q) => ({ ...q, answer: -1 })), answers: d.answers.map(() => -1) }
    : { ...d, grader, questions: d.questions.map((q) => ({ ...q, answer: q.answer < 0 ? 0 : q.answer })) }
/** ข้อปรนัยที่ยังไม่ได้พิมพ์อะไรเลย (ชุดที่มีแต่อัตนัย ไม่ต้องลบข้อว่างเอง) */
const emptyQ = (q: ExamQuestion) => !q.q.trim() && !q.image && q.choices.every((c) => !c.trim())
const input = 'w-full border-2 border-line rounded-xl px-3 py-1.5 bg-white'

/** ชุดข้อสอบ (ปรนัย + อัตนัย) สำหรับสอบย้อนหลังออนไลน์ */
export default function TeacherExamSets() {
  const handle = useTeacherErrorHandler()
  const [list, setList] = useState<ExamSetSummary[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const load = useCallback(() => {
    api<ExamSetSummary[]>('/api/teacher/exam-sets')
      .then(setList)
      .catch((e) => setError(handle(e)))
  }, [handle])
  useEffect(load, [load])

  async function edit(id: string) {
    try {
      const s = await api<ExamSet>(`/api/teacher/exam-sets/${id}`)
      setDraft({ id: s.id, kind: s.kind, grader: hasKey(answerKey(s)) ? 'system' : 'zipgrade', title: s.title, questions: s.questions, pageKeys: s.pageKeys, answers: s.answers, choiceCount: s.choiceCount, written: s.written, choicePoints: s.choicePoints })
    } catch (e) {
      setError(handle(e))
    }
  }
  async function save() {
    if (!draft) return
    setError(null)
    const typed = draft.kind === 'typed'
    const questions = draft.written.length ? draft.questions.filter((q) => !emptyQ(q)) : draft.questions
    const keys = typed ? questions.map((q) => q.answer) : draft.answers
    if (!keys.length && !draft.written.length) return setError('ใส่ข้อสอบอย่างน้อย 1 ข้อ')
    const problem = writtenProblem(draft.written, keys.length, typed, (a) => parseAnswer(a) !== null)
    if (problem) return setError(problem)
    if (draft.written.length && keys.length && !(draft.choicePoints > 0 && draft.choicePoints <= 100)) return setError('ใส่คะแนนต่อข้อของปรนัย')
    const part = { title: draft.title, written: draft.written, choicePoints: draft.choicePoints || 1 }
    const body = typed ? { kind: 'typed', questions, ...part } : { kind: 'pages', pageKeys: draft.pageKeys, choiceCount: draft.choiceCount, answers: draft.answers, ...part }
    if (draft.grader === 'system' && keys.length) {
    const free = keys.filter((a) => a < 0).length
    if (free === keys.length) return setError('ต้องมีเฉลยอย่างน้อย 1 ข้อ (ข้อที่ไม่ใส่เฉลย = ให้คะแนนฟรี)')
    if (free > 0 && !confirm(`มี ${free} ข้อที่ไม่ใส่เฉลย → ให้คะแนนฟรี (ทุกคนได้ข้อนี้) ใช่ไหม?`)) return
    }
    setBusy('กำลังบันทึก…')
    try {
      if (draft.id) await api(`/api/teacher/exam-sets/${draft.id}`, { method: 'PUT', body })
      else await api('/api/teacher/exam-sets', { body })
      setDraft(null)
      load()
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(null)
    }
  }
  async function remove(s: ExamSetSummary) {
    if (!window.confirm(`ลบชุดข้อสอบ “${s.title}”?`)) return
    try {
      await api(`/api/teacher/exam-sets/${s.id}`, { method: 'DELETE' })
      load()
    } catch (e) {
      setError(handle(e))
    }
  }
  return (
    <TeacherLayout>
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <Link to="/teacher/makeup-exams" className="text-sm text-stone-500">
            ← สอบย้อนหลัง
          </Link>
          <h1 className="text-2xl font-extrabold">
            <Icon n="exam" /> ชุดข้อสอบ
          </h1>
        </div>
        {!draft && (
          <>
            <Button onClick={() => setDraft(blank('typed'))}>+ พิมพ์ข้อสอบในระบบ</Button>
            <Button variant="ghost" onClick={() => setDraft(blank('pages'))}>
              + จาก PDF/รูปข้อสอบ
            </Button>
          </>
        )}
      </div>
      <p className="text-xs text-stone-500">พิมพ์ในระบบ = สลับข้อ/ตัวเลือกให้แต่ละคนได้ · จาก PDF = ใช้ข้อสอบกระดาษเดิม (ไม่สลับ) · ปรนัยไม่ต้องใส่เฉลยก็ได้ ระบบฝนกระดาษคำตอบ ZipGrade ให้ · ใส่ข้ออัตนัยต่อท้ายได้ · ชุดที่มีคนสอบแล้วแก้ไม่ได้</p>
      <ErrorBox message={error} />
      {draft ? (
        <Card className="p-4 flex flex-col gap-3">
          <label className="text-sm font-semibold">
            ชื่อชุดข้อสอบ
            <input aria-label="ชื่อชุดข้อสอบ" className={input} value={draft.title} maxLength={120} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="เช่น สอบย่อยบทที่ 3 ชุด B" />
          </label>
          <fieldset className="flex flex-col gap-1.5 text-sm" data-testid="grader">
            <legend className="font-semibold">วิธีตรวจข้อปรนัย</legend>
            {(
              [
                ['zipgrade', '📄 ตรวจด้วย ZipGrade — ไม่ต้องใส่เฉลยในระบบ', 'ระบบฝนกระดาษคำตอบตามที่นักเรียนตอบให้ครูดาวน์โหลด (PDF) ไปสแกนใน ZipGrade แล้วกรอกคะแนน'],
                ['system', '✅ ระบบตรวจให้ — ใส่เฉลยในระบบ', 'ได้คะแนนทันทีที่นักเรียนส่ง (ยังดาวน์โหลดกระดาษคำตอบที่ฝนแล้วได้เหมือนเดิม)'],
              ] as const
            ).map(([g, label, sub]) => (
              <label key={g} className={`flex gap-2 rounded-xl border-2 px-3 py-2 cursor-pointer ${draft.grader === g ? 'border-board bg-board-soft' : 'border-line bg-white'}`}>
                <input type="radio" name="grader" checked={draft.grader === g} onChange={() => setDraft(withGrader(draft, g))} aria-label={label} />
                <span>
                  <b>{label}</b>
                  <span className="block text-xs text-stone-500">{sub}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {draft.kind === 'typed' ? (
            <VideoQuestionsEditor
              value={draft.questions}
              onChange={(questions) => setDraft({ ...draft, questions })}
              max={MAX_EXAM_QUESTIONS}
              letters={EXAM_LETTERS}
              allowImage
              allowFree
              noAnswer={draft.grader === 'zipgrade'}
              legend={`ข้อสอบ (สูงสุด ${MAX_EXAM_QUESTIONS} ข้อ · ตัวเลือก 2–4)`}
              hint={(draft.grader === 'zipgrade' ? 'ไม่ต้องใส่เฉลย · ลำดับข้อในกระดาษคำตอบ = ลำดับข้อที่พิมพ์ตรงนี้ (ตั้งเฉลยใน ZipGrade ตามลำดับนี้) · ' : 'ติ๊กวงกลมหน้าตัวเลือกที่ถูก · ข้อที่ไม่มีข้อถูก/ผิด ติ๊ก 🎁 ให้คะแนนฟรี · ') + "นักเรียนแต่ละคนเห็นลำดับข้อ/ตัวเลือกต่างกัน (ถ้าครูเลือกสลับตอนอนุมัติ)"}
            />
          ) : (
            <>
              <ExamPageFiles
                pageKeys={draft.pageKeys}
                kind="exam"
                note="PDF แปลงเป็นรูปในเครื่องนี้ (นักเรียนเห็นพร้อมลายน้ำชื่อ)"
                onAdd={(keys) => setDraft((d) => (d ? { ...d, pageKeys: [...d.pageKeys, ...keys] } : d))}
                onRemove={(k) => setDraft((d) => (d ? { ...d, pageKeys: d.pageKeys.filter((x) => x !== k) } : d))}
                onBusy={(m) => (setBusy(m), m && setError(null))}
                onError={(e) => setError(handle(e))}
              />
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label>
                  จำนวนข้อปรนัย{' '}
                  <input
                    type="number"
                    aria-label="จำนวนข้อ"
                    min={0}
                    max={MAX_EXAM_QUESTIONS}
                    className="w-20 rounded-lg border-2 border-line px-2 py-1"
                    value={draft.answers.length}
                    onChange={(e) => {
                      const n = Math.max(0, Math.min(MAX_EXAM_QUESTIONS, Math.floor(Number(e.target.value)) || 0))
                      setDraft({ ...draft, answers: Array.from({ length: n }, (_, i) => draft.answers[i] ?? -1) })
                    }}
                  />
                </label>
                <label>
                  ตัวเลือกต่อข้อ{' '}
                  <select aria-label="ตัวเลือกต่อข้อ" className="rounded-lg border-2 border-line px-2 py-1" value={draft.choiceCount} onChange={(e) => setDraft({ ...draft, choiceCount: Number(e.target.value), answers: draft.answers.map((a) => (a >= Number(e.target.value) ? -1 : a)) })}>
                    {[2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} ({EXAM_LETTERS.slice(0, n).join('')})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {draft.grader === 'system' && draft.answers.length > 0 && (<>
              <p className="text-xs text-stone-500">
                แตะตัวอักษรที่ถูก (แตะซ้ำเพื่อเอาออก) · <b className="text-amber-800">ข้อที่ไม่แตะ = 🎁 ให้คะแนนฟรี</b> ทุกคนได้ข้อนี้ · ใส่แล้ว {draft.answers.filter((a) => a >= 0).length}/{draft.answers.length} ข้อ
              </p>
              <AnswerKeyGrid free answers={draft.answers} letters={EXAM_LETTERS.slice(0, draft.choiceCount)} onChange={(answers) => setDraft({ ...draft, answers })} />
              </>)}
            </>
          )}
          <WrittenEditor
            value={draft.written}
            choices={draft.kind === 'typed' ? (draft.written.length ? draft.questions.filter((q) => !emptyQ(q)).length : draft.questions.length) : draft.answers.length}
            choicePoints={draft.choicePoints}
            needText={draft.kind === 'typed'}
            onChange={(f) => (setError(null), setDraft((d) => (d ? { ...d, written: f(d.written) } : d)))}
            onChoicePoints={(choicePoints) => setDraft((d) => (d ? { ...d, choicePoints } : d))}
            onError={(e) => setError(handle(e))}
          />
          {draft.written.length > 0 && <ErrorBox message={error} />}
          <div className="flex gap-2">
            <Button onClick={() => void save()} disabled={!!busy || !draft.title.trim() || (draft.kind === 'pages' && !draft.pageKeys.length)}>
              {busy ?? 'บันทึกชุดข้อสอบ'}
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={!!busy}>
              ยกเลิก
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {!list && !error && <Loading />}
          {list?.length === 0 && <Card className="p-6 text-center text-stone-500">ยังไม่มีชุดข้อสอบ</Card>}
          {list?.map((s) => (
            <Card key={s.id} className="p-3 flex items-center gap-3">
              <Icon n={s.kind === 'typed' ? 'task' : 'doc'} className="text-xl" />
              <div className="flex-1">
                <b>{s.title}</b>
                <div className="text-xs text-stone-500">
                  {countLabel(s)} · {s.kind === 'typed' ? 'พิมพ์ในระบบ (สลับข้อได้)' : 'จาก PDF/รูป'}{s.count > 0 && ` · ${s.zipgrade ? 'ตรวจด้วย ZipGrade' : 'ระบบตรวจให้'}`}
                </div>
              </div>
              <Button variant="ghost" onClick={() => void edit(s.id)}>
                แก้
              </Button>
              <button type="button" className="text-sm text-stone-500 underline" onClick={() => void remove(s)}>
                ลบ
              </button>
            </Card>
          ))}
        </>
      )}
    </TeacherLayout>
  )
}
