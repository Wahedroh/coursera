import { useState } from 'react'
import { PAPER_LETTERS, type PracticeAttempt } from '../../shared/practice'
import { fileUrl } from '../lib/upload'
import { Button, Card, Chip } from '../ui'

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
export function PaperRun({ a, time, disabled, error, onAnswer, onSubmit, exit }: { a: PracticeAttempt; time: { text: string; low: boolean } | null; disabled: boolean; error: React.ReactNode; onAnswer: (choice: number, i: number) => void; onSubmit: () => void; exit: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  const paper = a.paper!
  const letters = PAPER_LETTERS[paper.letters].slice(0, paper.choiceCount)
  const blank = a.answers.flatMap((x, i) => (x === null ? [i] : []))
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
        <ol className={`max-h-[32vh] flex-col gap-1.5 overflow-y-auto lg:flex lg:max-h-[65vh] ${open ? 'flex' : 'hidden'}`}>
          {a.answers.map((x, i) => (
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
        {blank.length > 0 && done > 0 && (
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
        <Button onClick={onSubmit} disabled={disabled || blank.length > 0} className="disabled:opacity-50">
          {blank.length ? 'ตอบให้ครบทุกข้อก่อนส่ง' : 'ส่งคำตอบ'}
        </Button>
      </section>
    </main>
  )
}

/** ผลข้อสอบไฟล์: ตารางคำตอบของเราเทียบเฉลย + เปิดดูข้อสอบ */
export function PaperResult({ a }: { a: PracticeAttempt }) {
  const [show, setShow] = useState(false)
  const paper = a.paper!
  const letters = PAPER_LETTERS[paper.letters]
  const text = (x: number | string | null | undefined) => (typeof x === 'number' ? letters[x] : '–')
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
                <td className={m ? '' : 'font-bold text-red-700'}>{text(a.answers[i])}</td>
                <td className="font-bold text-board">{text(a.solutions?.[i])}</td>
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
