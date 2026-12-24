import { useState } from 'react'
import { api } from '../api'
import { MAX_PAPER_QUESTIONS, PAPER_LETTERS, parseKeyText, type PaperInput, type PaperLetters } from '../../shared/practice'
import { Button, Card, ErrorBox } from '../ui'
import { AnswerKeyGrid, ExamPageFiles } from './ExamPages'

const input = 'border-2 border-line rounded-xl px-3 py-1.5 bg-white'
export type PaperDraft = Omit<PaperInput, 'minutes'> & { id: string | null; minutes?: number }
export const blankPaper = (): PaperDraft => ({ id: null, title: '', pageKeys: [], letters: 'th', choiceCount: 4, answers: Array.from({ length: 20 }, () => -1) })

/** ครูอัปโหลดข้อสอบเป็นไฟล์ + ใส่เฉลย (สนามลองทำ) */
export default function PracticePaperForm({ initial, onError, onSaved, onCancel }: { initial: PaperDraft; onError: (e: unknown) => string | null; onSaved: (id: string, regraded: number) => void; onCancel: () => void }) {
  const [d, setD] = useState(initial)
  const [count, setCount] = useState(String(initial.answers.length))
  const [minutes, setMinutes] = useState(initial.minutes ? String(initial.minutes) : '')
  const [keyText, setKeyText] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const letters = PAPER_LETTERS[d.letters].slice(0, d.choiceCount)
  const missing = d.answers.filter((a) => a < 0).length
  const parsed = keyText.trim() ? parseKeyText(keyText) : null
  const fits = !!parsed && parsed.every((x) => x < d.choiceCount)

  function resize(text: string) {
    setCount(text)
    const n = Number(text)
    if (Number.isInteger(n) && n >= 1 && n <= MAX_PAPER_QUESTIONS) setD((x) => ({ ...x, answers: Array.from({ length: n }, (_, i) => x.answers[i] ?? -1) }))
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!d.pageKeys.length) return setError('เพิ่มไฟล์ข้อสอบก่อน')
    if (missing) return setError(`ยังไม่ได้ใส่เฉลย ${missing} ข้อ: ข้อ ${d.answers.flatMap((a, i) => (a < 0 ? [i + 1] : [])).slice(0, 10).join(', ')}${missing > 10 ? ' …' : ''}`)
    setBusy('กำลังบันทึก…')
    setError(null)
    try {
      const { id, ...rest } = d
      const body = { ...rest, minutes: minutes.trim() ? Number(minutes) : undefined }
      if (id) onSaved(id, (await api<{ regraded: number }>(`/api/teacher/practice/papers/${id}`, { method: 'PUT', body })).regraded)
      else onSaved((await api<{ id: string }>('/api/teacher/practice/papers', { body })).id, 0)
    } catch (err) {
      setError(onError(err))
      setBusy(null)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)}>
      <Card className="p-4 flex flex-col gap-3 border-board">
        <h2 className="text-lg font-bold">{d.id ? 'แก้ข้อสอบไฟล์' : 'อัปโหลดข้อสอบเป็นไฟล์'}</h2>
        <label className="text-sm font-semibold">
          ชื่อชุด
          <input className={`${input} w-full`} required maxLength={120} placeholder="เช่น ข้อสอบเก่ากลางภาค พลังงาน ม.2" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </label>
        <ExamPageFiles
          pageKeys={d.pageKeys}
          kind="quiz"
          note="ไฟล์ Word ให้บันทึกเป็น PDF ก่อน"
          onAdd={(keys) => setD((x) => ({ ...x, pageKeys: [...x.pageKeys, ...keys].slice(0, 40) }))}
          onRemove={(k) => setD((x) => ({ ...x, pageKeys: x.pageKeys.filter((p) => p !== k) }))}
          onBusy={(m) => (setBusy(m), m && setError(null))}
          onError={(e) => setError(onError(e))}
        />
        <div className="flex flex-wrap items-end gap-3 text-sm font-semibold">
          <label>
            จำนวนข้อ
            <input type="number" required min={1} max={MAX_PAPER_QUESTIONS} className={`${input} block w-24`} value={count} onChange={(e) => resize(e.target.value)} />
          </label>
          <label>
            ตัวเลือกในข้อสอบ
            <select className={`${input} block`} value={d.letters} onChange={(e) => setD({ ...d, letters: e.target.value as PaperLetters })}>
              <option value="th">ก ข ค ง</option>
              <option value="en">A B C D</option>
            </select>
          </label>
          <label>
            ตัวเลือกต่อข้อ
            <select className={`${input} block`} value={d.choiceCount} onChange={(e) => setD({ ...d, choiceCount: Number(e.target.value), answers: d.answers.map((a) => (a >= Number(e.target.value) ? -1 : a)) })}>
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            เวลาทำ (นาที)
            <input type="number" min={1} max={300} placeholder="ไม่จำกัด" className={`${input} block w-28`} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-sm">
              เฉลย ใส่แล้ว {d.answers.length - missing}/{d.answers.length} ข้อ
            </b>
            <input aria-label="วางเฉลยทั้งชุด" className={`${input} min-w-0 flex-1 text-sm`} placeholder={d.letters === 'th' ? 'วางเฉลยทั้งชุดได้ เช่น กขคงก หรือ 1.ก 2.ข' : 'วางเฉลยทั้งชุดได้ เช่น ABCDA หรือ 1.A 2.B'} value={keyText} onChange={(e) => setKeyText(e.target.value)} />
            <Button
              type="button"
              variant="ghost"
              className="disabled:opacity-50"
              disabled={!fits}
              onClick={() => {
                setD({ ...d, answers: parsed! })
                setCount(String(parsed!.length))
                setKeyText('')
                setError(null)
              }}
            >
              {fits ? `ใช้เฉลย ${parsed!.length} ข้อ` : 'ใช้เฉลยนี้'}
            </Button>
          </div>
          {keyText.trim() && !fits && <p className="text-xs text-red-700">{parsed ? `มีตัวเลือกเกิน ${letters.at(-1)}` : 'อ่านไม่ออก ใส่ได้เฉพาะเลขข้อและตัวอักษรของตัวเลือก'}</p>}
          <AnswerKeyGrid answers={d.answers} letters={letters} onChange={(answers) => (setError(null), setD({ ...d, answers }))} />
        </div>
        {d.id && <p className="text-xs text-stone-500">ถ้าแก้เฉลย ระบบจะตรวจผลของนักเรียนที่ส่งแล้วให้ใหม่</p>}
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={!!busy}>
            {busy ?? 'บันทึกข้อสอบ'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={!!busy}>
            ยกเลิก
          </Button>
        </div>
      </Card>
    </form>
  )
}
