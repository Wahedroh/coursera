import { useMemo, useState } from 'react'
import { parseQuestions, type ParsedQuestion } from '../../shared/pasteQuestions'
import type { FillKey } from '../../shared/mathAnswer'
import { FillText } from './FillAnswer'
import MathText from './MathText'

type Out = { q: string; choices: string[]; answer: number; fill?: FillKey }

/**
 * วางข้อสอบทั้งชุดเป็นข้อความ → ดูตัวอย่าง แตะแก้เฉลย → เพิ่มต่อท้ายรายการเดิม
 * needAnswer = ชุดนี้ต้องมีเฉลยทุกข้อ (ZipGrade ไม่ต้อง)
 */
export default function PasteQuestions({ room, needAnswer, letters, onAdd, startOpen = false, allowFill = false }: { /** รองรับข้อเติมคำตอบ (ข้อที่ไม่มีตัวเลือก) */ allowFill?: boolean; room: number; needAnswer: boolean; letters: readonly string[]; onAdd: (qs: Out[]) => void; startOpen?: boolean }) {
  // ชุดใหม่ที่ยังไม่มีข้อ: เปิดกล่องวางรอไว้เลย (ทางหลักในการสร้างชุด)
  const [open, setOpen] = useState(startOpen)
  const [text, setText] = useState('')
  /** เฉลยที่ครูแตะเลือกในตัวอย่าง (index ข้อ → ตัวเลือก) */
  const [picked, setPicked] = useState<Record<number, number>>({})
  const parsed = useMemo(() => parseQuestions(text, allowFill), [text, allowFill])
  const answerOf = (p: ParsedQuestion, i: number) => picked[i] ?? p.answer
  const issues = (p: ParsedQuestion, i: number) => [...p.problems, ...(needAnswer && !p.fill && answerOf(p, i) === null ? ['ยังไม่มีเฉลย — แตะตัวเลือกที่ถูก'] : [])]
  const bad = parsed.filter((p, i) => issues(p, i).length > 0).length
  const over = parsed.length > room

  function add() {
    onAdd(parsed.map((p, i) => (p.fill ? { q: p.q, choices: [], answer: -1, fill: p.fill } : { q: p.q, choices: p.choices, answer: needAnswer ? (answerOf(p, i) ?? 0) : -1 })))
    setText('')
    setPicked({})
    setOpen(false)
  }

  if (!open)
    return (
      <button type="button" className="self-start rounded-lg border-2 border-board bg-board-soft px-3 py-1.5 text-sm font-bold text-board" onClick={() => setOpen(true)}>
        📋 วางข้อความ (หลายข้อทีเดียว)
      </button>
    )
  return (
    <div className="rounded-xl border-2 border-board bg-white p-3 flex flex-col gap-2" data-testid="paste-questions">
      <div className="flex items-center justify-between">
        <b className="text-sm">วางข้อสอบทั้งชุด</b>
        <button type="button" className="text-xs underline text-stone-500" onClick={() => setOpen(false)}>
          ปิด
        </button>
      </div>
      <p className="text-xs text-stone-500">
        คัดลอกจาก Word / Google Docs / Claude แล้ววางที่นี่ · ข้อขึ้นต้นด้วย <b>1.</b> หรือ <b>ข้อ 1</b> · ตัวเลือก <b>A.</b> <b>ก.</b> <b>(ข)</b> · เฉลยใส่ <b>*</b> ท้ายตัวเลือกที่ถูก, บรรทัด <b>เฉลย ข</b> ใต้ข้อ หรือ <b>เฉลย 1.ข 2.ค</b> ท้ายชุด
        {allowFill && (
          <>
            {' '}
            · ข้อเติมคำตอบไม่ต้องมีตัวเลือก ใส่บรรทัด <b>ตอบ 9 J</b>
          </>
        )}
      </p>
      <textarea
        aria-label="ข้อความข้อสอบ"
        className="w-full min-h-40 border-2 border-line rounded-xl px-3 py-2 text-sm font-mono"
        placeholder={'1. ในสูตร Ek = 1/2mv^2 ตัว m หมายถึงข้อใด\nA. ความสูงของวัตถุ\nB. มวลของวัตถุ *\nC. ค่าคงตัวสปริง\nD. ความเร่งของวัตถุ'}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setPicked({})
        }}
      />
      {parsed.length > 0 && (
        <>
          <p className="text-sm font-semibold" role="status">
            พบ {parsed.length} ข้อ{bad ? ` · ต้องแก้ ${bad} ข้อ` : ' · พร้อมเพิ่ม'}
            {over && ` · เพิ่มได้อีก ${room} ข้อ`}
          </p>
          <ol className="flex flex-col gap-2 max-h-[28rem] overflow-y-auto" aria-label="ตัวอย่างข้อที่แยกได้">
            {parsed.map((p, i) => {
              const iss = issues(p, i)
              const a = answerOf(p, i)
              return (
                <li key={i} className={`rounded-lg border p-2 text-sm ${iss.length ? 'border-red-300 bg-red-50' : 'border-line bg-stone-50'}`}>
                  <div className="font-semibold">
                    {i + 1}. {p.q ? <MathText text={p.q} /> : <i className="text-red-700">(ไม่มีโจทย์)</i>}
                  </div>
                  {p.fill && (
                    <p className="mt-1 px-2">
                      เติมคำตอบ:{' '}
                      <b className="text-board">
                        <FillText text={p.fill.answer} unit={p.fill.unit} />
                      </b>
                    </p>
                  )}
                  <div className="mt-1 flex flex-col gap-1">
                    {p.choices.map((c, k) => (
                      <button
                        key={k}
                        type="button"
                        disabled={!needAnswer}
                        aria-label={`ตัวอย่างข้อ ${i + 1} เฉลย ${letters[k] ?? k + 1}`}
                        aria-pressed={needAnswer && a === k}
                        onClick={() => setPicked({ ...picked, [i]: k })}
                        className={`text-left rounded-lg px-2 py-1 border ${needAnswer && a === k ? 'border-board bg-board text-white font-semibold' : 'border-transparent'}`}
                      >
                        {letters[k] ?? k + 1}. {c ? <MathText text={c} /> : <i>(ว่าง)</i>}
                      </button>
                    ))}
                  </div>
                  {iss.length > 0 && <p className="mt-1 text-xs font-semibold text-red-700">⚠ {iss.join(' · ')}</p>}
                </li>
              )
            })}
          </ol>
          <button
            type="button"
            className="self-start rounded-xl bg-board px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            disabled={bad > 0 || over}
            onClick={add}
          >
            เพิ่ม {parsed.length} ข้อ
          </button>
          {bad > 0 && <p className="text-xs text-stone-500">แก้ในกล่องข้อความ หรือแตะตัวเลือกที่ถูกในตัวอย่าง แล้วกดเพิ่ม · เพิ่มแล้วยังแก้รายข้อได้</p>}
        </>
      )}
    </div>
  )
}
