import { useState } from 'react'
import { PAPER_LETTERS, type PracticeAttempt } from '../../shared/practice'
import { closeParens, parseAnswer } from '../../shared/mathAnswer'
import { fileUrl } from '../lib/upload'
import { Button, Card, Chip } from '../ui'
import FillAnswer, { FillText } from './FillAnswer'

const ZOOM = [100, 150, 200]

/** หน้าข้อสอบ (รูปจากไฟล์ของครู) ขยายได้ */
function Pages({ keys }: { keys: string[] }) {
  const [z, setZ] = useState(0)
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="self-end rounded-lg border-2 border-line bg-white px-3 py-1 text-sm font-bold" onClick={() => setZ((z + 1) % ZOOM.length)}>
        ขยาย {ZOOM[z]}%
      </button>
      <div className="overflow-x-auto rounded-xl border-2 border-line bg-white" data-testid="paper-pages">
        {keys.map((k, i) => (
          <img key={k} src={fileUrl(k)} alt={`ข้อสอบหน้า ${i + 1}`} className="block max-w-none border-b-2 border-line last:border-b-0" style={{ width: `${ZOOM[z]}%` }} />
        ))}
      </div>
    </div>
  )
}

/** ทำข้อสอบไฟล์: หน้าข้อสอบ + กระดาษคำตอบ (มือถืออยู่ด้านล่างจอตลอด · จอใหญ่อยู่ด้านขวา) */
export function PaperRun({ a, time, disabled, error, text, onAnswer, onType, onFlush, onSubmit, exit }: { a: PracticeAttempt; /** ข้ออัตนัย: ที่พิมพ์ไว้ */ text: (i: number) => string; onType: (text: string, i: number) => void; onFlush: () => void; time: { text: string; low: boolean } | null; disabled: boolean; error: React.ReactNode; onAnswer: (choice: number, i: number) => void; onSubmit: () => void; exit: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  /** ข้ออัตนัยที่เปิดแป้นตอบอยู่ */
  const [active, setActive] = useState<number | null>(null)
  const paper = a.paper!
  const letters = PAPER_LETTERS[paper.letters].slice(0, paper.choiceCount)
  const fillAt = (i: number) => a.questions[i]?.fill
  const firstFill = a.questions.findIndex((q) => q?.fill)
  const blank = a.answers.flatMap((x, i) => ((fillAt(i) ? !text(i).trim() : x === null) ? [i] : []))
  const show = (i: number | null) => {
    onFlush()
    setActive(i)
  }
  const done = a.answers.length - blank.length
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-3 p-4 lg:grid lg:grid-cols-[1fr_20rem] lg:items-start" data-testid="practice-paper">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          {exit}
          <b className="min-w-0 truncate">{a.title}</b>
          {time ? <Chip tone={time.low ? 'red' : 'amber'}>⏱ {time.text}</Chip> : <span />}
        </div>
        <Pages keys={paper.pageKeys} />
      </div>
      <section aria-label="กระดาษคำตอบ" className="sticky bottom-0 -mx-4 flex flex-col gap-2 rounded-t-3xl border-2 border-line bg-white p-4 shadow-[0_-6px_20px_rgba(0,0,0,.12)] lg:top-4 lg:bottom-auto lg:mx-0 lg:rounded-3xl lg:shadow-none">
        <button type="button" className="flex items-center justify-between font-bold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span>
            กระดาษคำตอบ {done}/{a.answers.length}
          </span>
          <span className="text-sm text-board underline lg:hidden">{open ? 'ย่อ' : 'เปิด'}</span>
        </button>
        {error}
        {active !== null && (
          <div className={`flex-col gap-2 lg:flex ${open ? 'flex' : 'hidden'}`} data-testid="paper-fill">
            <p className="font-bold">
              ข้อ {active + 1} {firstFill > 0 && <span className="text-sm font-normal text-stone-500">(อัตนัยข้อที่ {active - firstFill + 1})</span>}
            </p>
            <FillAnswer key={active} label={`คำตอบข้อ ${active + 1}`} value={text(active)} unit={fillAt(active)?.unit} plain={fillAt(active)?.plain} disabled={disabled} mark={null} onChange={(v) => onType(v, active)} onEnter={() => show(fillAt(active + 1) ? active + 1 : null)} />
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => show(null)}>
                ← กระดาษคำตอบ
              </Button>
              {fillAt(active + 1) && (
                <Button className="flex-1" onClick={() => show(active + 1)}>
                  ข้อ {active + 2} →
                </Button>
              )}
            </div>
          </div>
        )}
        <ol className={`max-h-[32vh] flex-col gap-1.5 overflow-y-auto lg:max-h-[65vh] ${active !== null ? 'hidden' : open ? 'flex' : 'hidden lg:flex'}`}>
          {a.answers.map((x, i) => fillAt(i) ? (
            <li key={i} id={`sheet-${i}`} className="flex flex-col gap-1">
              {i === firstFill && i > 0 && <p className="mt-2 text-sm font-bold text-stone-600">อัตนัย (ใส่คำตอบสุดท้าย)</p>}
              <div className="flex items-center gap-2">
                <b className="w-8 text-right tabular-nums">{i + 1}</b>
                <button type="button" aria-label={`ตอบข้อ ${i + 1}`} disabled={disabled} onClick={() => show(i)} className={`min-h-10 min-w-0 flex-1 rounded-xl border-2 px-3 py-1 text-left font-bold ${text(i).trim() ? 'border-board bg-board-soft' : 'border-dashed border-line bg-white'}`}>
                  <Typed text={text(i)} unit={fillAt(i)?.unit} />
                </button>
              </div>
            </li>
          ) : (
            <li key={i} id={`sheet-${i}`} className="flex items-center gap-2" role="radiogroup" aria-label={`ข้อ ${i + 1}`}>
              <b className="w-8 text-right tabular-nums">{i + 1}</b>
              {letters.map((l, k) => (
                <button key={l} type="button" role="radio" aria-checked={x === k} aria-label={`ข้อ ${i + 1} ตอบ ${l}`} disabled={disabled} onClick={() => onAnswer(k, i)} className={`h-10 min-w-10 flex-1 rounded-full border-2 font-bold ${x === k ? 'border-board bg-board text-white' : 'border-line bg-white'}`}>
                  {l}
                </button>
              ))}
            </li>
          ))}
        </ol>
        {active === null && blank.length > 0 && done > 0 && (
          <button
            type="button"
            className="text-sm text-stone-600 underline"
            onClick={() => {
              setOpen(true)
              // รอให้แผ่นคำตอบเปิดก่อนเลื่อน
              requestAnimationFrame(() => document.getElementById(`sheet-${blank[0]}`)?.scrollIntoView({ block: 'nearest' }))
            }}
          >
            ยังไม่ตอบ {blank.length} ข้อ · ไปข้อ {blank[0] + 1}
          </button>
        )}
        {active === null && (
          <Button onClick={onSubmit} disabled={disabled || blank.length > 0} className="disabled:opacity-50">
            {blank.length ? 'ตอบให้ครบทุกข้อก่อนส่ง' : 'ส่งคำตอบ'}
          </Button>
        )}
      </section>
    </main>
  )
}

/** คำตอบอัตนัยที่พิมพ์ไว้ (อ่านไม่ออกแสดงตามที่พิมพ์ พร้อมเตือน) */
function Typed({ text, unit }: { text: string; unit?: string }) {
  const t = closeParens(text.trim())
  if (!t) return <span className="font-normal text-stone-500">แตะเพื่อใส่คำตอบ</span>
  if (parseAnswer(t)) return <FillText text={t} unit={unit} />
  return (
    <>
      {text} <span className="text-xs font-normal text-amber-800">⚠ ระบบอ่านไม่ออก</span>
    </>
  )
}

/** ผลข้อสอบไฟล์: ตารางคำตอบของเราเทียบเฉลย + เปิดดูข้อสอบ */
export function PaperResult({ a }: { a: PracticeAttempt }) {
  const [show, setShow] = useState(false)
  const paper = a.paper!
  const letters = PAPER_LETTERS[paper.letters]
  const text = (x: number | string | null | undefined, i: number) =>
    typeof x === 'number' ? letters[x] : typeof x !== 'string' ? '–' : parseAnswer(x) ? <FillText text={x} unit={a.questions[i]?.fill?.unit} /> : x
  return (
    <>
      <Card className="p-4">
        <p className="mb-2 font-bold">เฉลยรายข้อ</p>
        <table className="w-full text-center" data-testid="paper-key">
          <thead className="text-sm text-stone-500">
            <tr>
              <th className="font-semibold">ข้อ</th>
              <th className="font-semibold">เราตอบ</th>
              <th className="font-semibold">เฉลย</th>
              <th className="font-semibold">ผล</th>
            </tr>
          </thead>
          <tbody>
            {a.marks.map((m, i) => (
              <tr key={i} className={`border-t border-line ${m ? '' : 'bg-red-50'}`}>
                <td className="py-1.5 font-bold tabular-nums">{i + 1}</td>
                <td className={m ? '' : 'font-bold text-red-700'}>{text(a.answers[i], i)}</td>
                <td className="font-bold text-board">{text(a.solutions?.[i], i)}</td>
                <td className={m ? 'text-board' : 'text-red-700'}>{m === null ? 'ไม่ตอบ' : m ? '✓ ถูก' : '✗ ผิด'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Button variant="ghost" onClick={() => setShow(!show)} aria-expanded={show}>
        {show ? 'ซ่อนข้อสอบ' : 'เปิดดูข้อสอบเทียบเฉลย'}
      </Button>
      {show && <Pages keys={paper.pageKeys} />}
    </>
  )
}
