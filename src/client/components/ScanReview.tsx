import { Fragment, useState } from 'react'
import { CHOICES, layoutOf } from '../../shared/omr/layout'
import { canBubble, earnedAt, fullOf, itemScore, keyFor, keyTextOf, mayWrite, questionCount, sameScore, setNames, slotOf, TODO_TEXT, todoOf, workValues, type ScanKey, type ScanSheet, type ScanStudent } from '../../shared/scanScore'
import type { SaveInput } from '../lib/useScanBook'
import { Button } from '../ui'
import SheetCrop from './SheetCrop'

const minus = (s: string) => s.replace('-', '−')
const pill = (on: boolean) => `min-h-11 min-w-11 rounded-xl border-2 px-2 font-bold ${on ? 'border-board bg-board text-white' : 'border-line bg-white'}`

/** คำตอบที่เลือกได้ของข้อ q · value = ค่าปัจจุบัน (undefined = ครูยังไม่ได้ตัดสิน) */
function Pick({ k, q, value, read, onChange }: { k: ScanKey; q: number; value: string | undefined; read?: string; onChange: (v: string) => void }) {
  const { kind, i } = slotOf(k.parts, q)
  if (kind === 'num')
    return (
      <span className="flex flex-wrap items-center gap-2">
        <input
          aria-label={`คำตอบข้อ ${q}`}
          aria-invalid={!!value && !canBubble(value)}
          inputMode="text"
          maxLength={5}
          placeholder="ตัวเลข"
          className={`h-11 w-24 rounded-xl border-2 px-2 text-center text-lg font-bold ${value && !canBubble(value) ? 'border-red-400 bg-red-50' : 'border-line'}`}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value.replace('−', '-').trim())}
        />
        {read && canBubble(read) && value !== read && (
          <button type="button" className={pill(false)} onClick={() => onChange(read)}>
            ใช้ {minus(read)}
          </button>
        )}
        <button type="button" className={pill(value === '')} aria-pressed={value === ''} onClick={() => onChange('')}>
          ไม่ตอบ
        </button>
      </span>
    )
  const options = kind === 'mc' ? [...CHOICES.map((c) => [c, c]), ['', 'ไม่ตอบ']] : workValues(k.work[i]).map((v, n) => [String(n), String(v)])
  return (
    <span className="flex flex-wrap gap-1.5" role="group" aria-label={`${kind === 'work' ? 'คะแนน' : 'คำตอบ'}ข้อ ${q}`}>
      {options.map(([v, label]) => (
        <button key={v} type="button" className={pill(value === v)} aria-pressed={value === v} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </span>
  )
}

/** ตรวจกระดาษ 1 แผ่น: ข้อที่ระบบไม่แน่ใจขึ้นก่อน (ครูตัดสินครบจึงลงคะแนนได้) · เปิดดูและแก้ได้ทุกข้อ */
export default function ScanReview({ k: allSets, max, student, sheet, image, onSave, onClose, onRemove }: { /** เฉลยทุกชุด */ k: ScanKey; max: number; student: ScanStudent; sheet: ScanSheet; image?: string; onSave: (s: SaveInput) => Promise<void>; onClose: () => void; onRemove?: () => Promise<void> }) {
  const [set, setSet] = useState(sheet.set)
  const k = keyFor(allSets, set)
  const sets = setNames(allSets)
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [emptyOk, setEmptyOk] = useState(false)
  const [all, setAll] = useState(false)
  /** ข้อที่กำลังแก้ในรายการทุกข้อ */
  const [fix, setFix] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { groups } = layoutOf(k.parts)!
  const todo = todoOf(k, sheet)
  const edited = Object.keys(edits).length > 0 || set !== sheet.set
  const answers = sheet.answers.map((a, i) => edits[i + 1] ?? a)
  const left = todo.filter((t) => (t.q === 0 ? !emptyOk && !Object.keys(edits).length : edits[t.q] === undefined))
  const bad = Object.entries(edits).filter(([q, v]) => slotOf(k.parts, Number(q)).kind === 'num' && v !== '' && !canBubble(v))
  const score = itemScore(k, answers, max)
  const changes = todo.length > 0 || edited || student.absent || !sameScore(student.score, score)
  const replaces = !mayWrite(student, sheet.applied, score)
  const put = (q: number, v: string) => setEdits({ ...edits, [q]: v })

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await onSave({ answers, set, asks: sheet.asks.filter((a) => a.q !== 0 && edits[a.q] === undefined && !todo.some((t) => t.q === a.q)), overwrite: replaces })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ ลองอีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-stone-50 p-3 text-stone-900" data-testid="scan-review" aria-label={`ตรวจกระดาษของ ${student.name}`}>
      {sets.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="ชุดข้อสอบ">
          <b className="mr-1 text-sm">ชุดข้อสอบ</b>
          {sets.map((s) => (
            <button key={s} type="button" className={pill(set === s)} aria-pressed={set === s} onClick={() => setSet(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      {todo.map((t) => (
        <div key={t.q} className="flex flex-wrap items-start gap-3 rounded-xl border-2 border-amber-200 bg-white p-3" data-testid={`ask-${t.q}`}>
          {t.q > 0 && image && <SheetCrop image={image} groups={groups.filter((g) => g.q === t.q)} alt={`ภาพข้อ ${t.q}`} />}
          <div className="flex min-w-52 flex-1 flex-col gap-2">
            <p className="text-sm">
              <b>{t.q ? `ข้อ ${t.q}` : 'ทั้งแผ่น'}</b> · <span className="font-semibold text-amber-800">{TODO_TEXT[t.why]}</span>
              {t.read && t.why !== 'over' && <> · เห็นรอยที่ {t.why === 'format' || slotOf(k.parts, t.q).kind === 'num' ? minus(t.read) : slotOf(k.parts, t.q).kind === 'work' ? [...t.read].join(', ') : [...t.read].join(' และ ')}</>}
            </p>
            {t.q ? (
              <Pick k={k} q={t.q} value={edits[t.q]} read={t.read} onChange={(v) => put(t.q, v)} />
            ) : (
              <button type="button" className={`${pill(emptyOk)} self-start px-4`} aria-pressed={emptyOk} onClick={() => setEmptyOk(!emptyOk)}>
                นักเรียนไม่ได้ตอบจริง
              </button>
            )}
          </div>
        </div>
      ))}
      <button type="button" className="self-start text-sm font-bold text-board underline" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'ซ่อนคำตอบทุกข้อ' : image ? 'ดูรูปกระดาษและแก้คำตอบทุกข้อ' : 'ดูและแก้คำตอบทุกข้อ'}
      </button>
      {all && (
        <>
          {image && <img src={image} alt={`กระดาษของ ${student.name}`} className="w-full max-w-md rounded-lg border border-line" />}
          <ul className="grid grid-flow-row-dense grid-cols-3 gap-1.5 sm:grid-cols-5" data-testid="all-answers">
            {Array.from({ length: questionCount(k.parts) }, (_, i) => i + 1)
              .filter((q) => fullOf(k, q) > 0 && !todo.some((t) => t.q === q))
              .map((q) => {
                const [got, full] = [earnedAt(k, answers, q)!, fullOf(k, q)]
                const work = slotOf(k.parts, q).kind === 'work'
                return (
                  <Fragment key={q}>
                    <li>
                      <button
                        type="button"
                        aria-label={`แก้ข้อ ${q}`}
                        aria-expanded={fix === q}
                        className={`flex min-h-11 w-full items-center justify-between gap-1 rounded-lg border-2 bg-white px-2 text-sm ${fix === q ? 'border-board' : 'border-line'}`}
                        onClick={() => setFix(fix === q ? null : q)}
                      >
                        <span className="text-stone-600">{q}</span>
                        <b>{work ? `${got}/${full}` : minus(answers[q - 1]) || '–'}</b>
                        <span className={`font-bold ${got === full ? 'text-ok' : got ? 'text-amber-800' : 'text-red-700'}`}>{got === full ? '✓' : got ? '' : '✕'}</span>
                      </button>
                    </li>
                    {fix === q && (
                      <li className="col-span-full flex flex-col gap-2 rounded-xl border-2 border-board bg-white p-3" data-testid="fix-one">
                        <p className="text-sm">
                          <b>ข้อ {q}</b>
                          {keyTextOf(k, q) && ` · เฉลย ${keyTextOf(k, q)}`} · ได้ {got}/{full}
                        </p>
                        <Pick k={k} q={q} value={answers[q - 1]} onChange={(v) => put(q, v)} />
                      </li>
                    )}
                  </Fragment>
                )
              })}
          </ul>
        </>
      )}
      {replaces && !left.length && (
        <p className="text-sm font-semibold text-amber-800">
          {student.absent ? 'คนนี้ติ๊กขาดสอบไว้' : `สมุดคะแนนมี ${student.score} อยู่แล้ว (ครูกรอกเอง)`} · กระดาษได้ {score}
        </p>
      )}
      {bad.length > 0 && <p className="text-sm font-semibold text-red-700">ข้อ {bad.map(([q]) => q).join(', ')}: ใส่ตัวเลขไม่เกิน 5 ช่อง เช่น −12.5 หรือ 3/4</p>}
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {changes && (
          <Button type="button" disabled={busy || left.length > 0 || bad.length > 0} onClick={() => void submit()}>
            {busy ? 'กำลังบันทึก…' : left.length ? `เหลืออีก ${left.length} จุดที่ต้องเลือก` : replaces ? `แทนคะแนนเดิมด้วย ${score}` : `ลงคะแนน ${score} / ${max}`}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onClose}>
          {todo.length ? 'ไว้ทีหลัง' : 'ปิด'}
        </Button>
        {onRemove && (
          <button
            type="button"
            className="ml-auto min-h-11 text-sm text-red-700 underline"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`ลบผลสแกนของ ${student.name}? คะแนนที่ลงจากแผ่นนี้จะหายไปด้วย (คะแนนที่ครูกรอกเองยังอยู่)`)) return
              setBusy(true)
              onRemove().catch((e) => {
                setError(e instanceof Error ? e.message : 'ลบไม่สำเร็จ ลองอีกครั้ง')
                setBusy(false)
              })
            }}
          >
            ไม่ใช่แผ่นของคนนี้ (ลบ)
          </button>
        )}
      </div>
    </section>
  )
}
