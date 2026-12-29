import { useState } from 'react'
import { closeParens, parseAnswer } from '../../shared/mathAnswer'
import { totalMakeup, type TeacherMakeupDetail } from '../../shared/makeupExam'
import { fileUrl } from '../lib/upload'
import { Card } from '../ui'
import { FillText } from './FillAnswer'
import { useFileViewer } from './FileViewer'
import MathText from './MathText'

/** คะแนนรายข้อที่กำลังให้ (ข้อความในช่อง) · correct = จำนวนข้อปรนัยที่ถูกจาก ZipGrade */
export type Marks = { points: string[]; correct: string }
export const marksOf = (d: TeacherMakeupDetail): Marks => ({ points: d.written.map((w) => (w.points === null ? '' : String(w.points))), correct: d.choiceCorrect === null ? '' : String(d.choiceCorrect) })
const num = (s: string, max: number) => (s.trim() && Number(s) >= 0 && Number(s) <= max ? Number(s) : null)

/** อ่านคะแนนที่กรอก: ค่าที่ใช้ได้ + ผลรวม (null = ยังให้คะแนนไม่ครบ) */
export function readMarks(d: TeacherMakeupDetail, m: Marks) {
  const set = d.examSet!
  const points = set.written.map((w, i) => num(m.points[i] ?? '', w.points))
  const n = d.key.length
  const typed = num(m.correct, n)
  const correct = d.graded ? d.graded.correct : !n ? 0 : typed !== null && Number.isInteger(typed) ? typed : null
  const total = correct !== null && points.every((p) => p !== null) ? totalMakeup({ correct, choices: n, choicePoints: set.choicePoints, written: set.written, given: points as number[], maxScore: d.item.maxScore, capPct: d.capPct }) : null
  return { points, correct, total }
}

/** ตรวจข้ออัตนัย: คำตอบที่พิมพ์ · รูปวิธีทำ · ให้คะแนนรายข้อ → ระบบรวมกับปรนัยให้ */
export default function WrittenGrading({ d, marks, onChange }: { d: TeacherMakeupDetail; marks: Marks; onChange: (m: Marks) => void }) {
  const set = d.examSet!
  const viewer = useFileViewer()
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const { points, correct, total } = readMarks(d, marks)
  const setPoint = (i: number, v: string) => onChange({ ...marks, points: marks.points.map((p, j) => (j === i ? v : p)) })
  const n = d.key.length
  const waiting = [...(correct === null ? ['ปรนัย'] : []), ...points.flatMap((p, i) => (p === null ? [`ข้อ ${n + i + 1}`] : []))]
  return (
    <Card className="p-4 flex flex-col gap-3 lg:col-span-2" data-testid="written-grading">
      <h2 className="text-lg font-extrabold">ให้คะแนนรายข้อ</h2>
      {n > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
          <b className="mr-auto">
            ปรนัย {n} ข้อ (ข้อละ {set.choicePoints})
          </b>
          {d.graded ? (
            <span data-testid="choice-score">
              ถูก <b>{d.graded.correct}</b>/{n} = <b>{Math.round(d.graded.correct * set.choicePoints * 100) / 100}</b> คะแนน
            </span>
          ) : (
            <label className="flex items-center gap-1.5 font-semibold">
              ถูกกี่ข้อ (จาก ZipGrade)
              <input aria-label="จำนวนข้อปรนัยที่ถูก" inputMode="numeric" className={`w-16 rounded-xl border-2 px-2 py-1 text-center text-lg font-bold ${marks.correct && correct === null ? 'border-red-400' : 'border-line'}`} value={marks.correct} onChange={(e) => onChange({ ...marks, correct: e.target.value })} />/ {n}
            </label>
          )}
        </div>
      )}
      {set.written.map((w, i) => {
        const no = n + i + 1
        const a = d.written[i]
        const text = closeParens(a.text.trim())
        const bad = marks.points[i]?.trim() && points[i] === null
        return (
          <section key={i} className="flex flex-col gap-2 rounded-xl border-2 border-line p-3" aria-label={`ข้อ ${no}`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto min-w-0 text-sm">
                <b>ข้อ {no}</b> {w.q && <MathText text={w.q} />}
              </p>
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label={`ข้อ ${no} ได้ 0`} className="h-10 min-w-10 rounded-xl border-2 border-line bg-white font-bold" onClick={() => setPoint(i, '0')}>
                  0
                </button>
                <button type="button" aria-label={`ข้อ ${no} ได้เต็ม`} className="h-10 rounded-xl border-2 border-line bg-white px-3 font-bold" onClick={() => setPoint(i, String(w.points))}>
                  เต็ม
                </button>
                <input aria-label={`คะแนนข้อ ${no}`} aria-invalid={!!bad} inputMode="decimal" className={`h-10 w-16 rounded-xl border-2 px-2 text-center text-lg font-bold ${bad ? 'border-red-400 bg-red-50' : points[i] === null ? 'border-amber-400 bg-amber-50' : 'border-line'}`} value={marks.points[i] ?? ''} onChange={(e) => setPoint(i, e.target.value)} />
                <span className="text-sm">/ {w.points}</span>
              </div>
            </div>
            {bad && <p className="text-sm font-semibold text-red-700">ใส่ตัวเลข 0 ถึง {w.points}</p>}
            {w.image && <img src={fileUrl(w.image)} alt={`โจทย์ข้อ ${no}`} className="max-h-40 self-start rounded border border-line" />}
            {w.fill && (
              <p className="text-sm" data-testid={`written-text-${i}`}>
                คำตอบสุดท้าย:{' '}
                {!text ? (
                  <b className="text-red-700">ไม่ตอบ</b>
                ) : (
                  <b className={a.right ? 'text-ok' : 'text-red-700'}>
                    {a.right ? '✓' : '✗'} {parseAnswer(text) ? <FillText text={text} unit={w.fill.unit} /> : a.text}
                  </b>
                )}
                {!a.right && (
                  <span className="text-stone-500">
                    {' '}
                    · เฉลย <FillText text={w.fill.answer} unit={w.fill.unit} />
                  </span>
                )}
              </p>
            )}
            {w.work &&
              (a.photos.length ? (
                <div className="flex flex-wrap gap-2">
                  {a.photos.map((k, p) => (
                    <button key={k} type="button" className={`overflow-hidden rounded-lg border-2 ${seen.has(k) ? 'border-line' : 'border-board'}`} onClick={() => (setSeen(new Set(seen).add(k)), viewer.open({ key: k, title: `${d.student.name} · วิธีทำข้อ ${no} รูปที่ ${p + 1}` }))}>
                      <img src={fileUrl(k)} alt={`วิธีทำข้อ ${no} รูปที่ ${p + 1}`} loading="lazy" className="h-48 w-40 bg-stone-100 object-cover" />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm font-semibold text-red-700">ไม่ได้ส่งรูปวิธีทำ</p>
              ))}
          </section>
        )
      })}
      <p className="rounded-xl bg-board-soft px-3 py-2 text-sm" data-testid="written-total">
        {total ? (
          <>
            ได้ <b>{total.got}</b>/{total.full} คะแนน
            {total.full !== d.item.maxScore && (
              <>
                {' '}
                → เทียบเต็ม {d.item.maxScore} = <b>{total.raw}</b>
              </>
            )}
            {total.capped < total.raw && (
              <>
                {' '}
                → เพดาน {d.capPct}% = <b>{total.capped}</b>
              </>
            )}{' '}
            · ใส่ในช่อง “คะแนนที่บันทึก” ให้แล้ว
          </>
        ) : (
          <>ยังไม่ได้ให้คะแนน: {waiting.join(', ')}</>
        )}
      </p>
      {viewer.viewer}
    </Card>
  )
}
