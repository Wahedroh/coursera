import { useState } from 'react'
import { MAX_WRITTEN, setPoints, type WrittenQuestion } from '../../shared/makeupExam'
import { resizeImage } from '../lib/image'
import { fileUrl, uploadImage } from '../lib/upload'
import { Button } from '../ui'
import FillEditor, { FILL_NOTE } from './FillEditor'

const input = 'border-2 border-line rounded-xl px-3 py-1.5 bg-white text-sm'
const WAYS = [
  { id: 'work', label: 'แสดงวิธีทำ', sub: 'ถ่ายรูปส่ง ครูให้คะแนน', on: { work: true, fill: false } },
  { id: 'both', label: 'วิธีทำ + คำตอบ', sub: 'ครูให้คะแนน ระบบบอกว่าคำตอบถูกไหม', on: { work: true, fill: true } },
  { id: 'fill', label: 'คำตอบสุดท้าย', sub: 'พิมพ์ตอบ ระบบตรวจให้', on: { work: false, fill: true } },
] as const

/** ช่องคะแนน: เก็บที่พิมพ์ไว้เอง (เช่น "0." ระหว่างพิมพ์ 0.5) */
function PointsField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '')
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      className={`${input} w-16 text-center font-bold`}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const n = Number(e.target.value)
        onChange(e.target.value.trim() && Number.isFinite(n) ? n : 0)
      }}
    />
  )
}

/** ข้ออัตนัยต่อท้ายปรนัย (ชุดข้อสอบย้อนหลัง) · needText = ต้องพิมพ์โจทย์ (ข้อสอบที่ไม่ได้มาจากไฟล์) */
export default function WrittenEditor({ value, choices, choicePoints, needText, onChange, onChoicePoints, onError }: { value: WrittenQuestion[]; choices: number; choicePoints: number; needText: boolean; onChange: (f: (w: WrittenQuestion[]) => WrittenQuestion[]) => void; onChoicePoints: (n: number) => void; onError: (e: unknown) => void }) {
  const [uploading, setUploading] = useState<number | null>(null)
  // ลบข้อ = ช่องที่เก็บข้อความไว้เองต้องเริ่มใหม่
  const [gen, setGen] = useState(0)
  const set = (i: number, x: Partial<WrittenQuestion>) => onChange((w) => w.map((y, j) => (j === i ? { ...y, ...x } : y)))
  async function pick(i: number, file: File | undefined) {
    if (!file) return
    setUploading(i)
    try {
      set(i, { image: await uploadImage(await resizeImage(file, 1600, 0.85), 'quiz') })
    } catch (e) {
      onError(e)
    } finally {
      setUploading(null)
    }
  }
  return (
    <fieldset className="flex flex-col gap-3 rounded-2xl border-2 border-line p-3" aria-label="ข้ออัตนัย">
      <div>
        <b>ข้ออัตนัย{value.length > 0 && ` (${value.length} ข้อ)`}</b>
        <p className="text-xs text-stone-500">ถ้าข้อสอบมีอัตนัยด้วย เพิ่มตรงนี้ · เลขข้อต่อจากปรนัย · วิธีทำ นักเรียนเขียนในกระดาษแล้วถ่ายรูปในหน้าสอบ</p>
      </div>
      {value.map((w, i) => {
        const no = choices + i + 1
        const way = WAYS.find((x) => x.on.work === w.work && x.on.fill === !!w.fill)!
        return (
          <div key={`${gen}-${i}`} className="flex flex-col gap-2 rounded-xl border-2 border-line bg-white p-3" data-testid="written-edit">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <b className="mr-auto">
                ข้อ {no} {choices > 0 && <span className="font-normal text-stone-500">(อัตนัยข้อที่ {i + 1})</span>}
              </b>
              <label className="flex items-center gap-1.5 font-semibold">
                เต็ม <PointsField label={`คะแนนเต็มข้อ ${no}`} value={w.points} onChange={(points) => set(i, { points })} /> คะแนน
              </label>
              <button type="button" className="px-1 text-stone-500 underline" aria-label={`ลบข้อ ${no}`} onClick={() => (onChange((x) => x.filter((_, j) => j !== i)), setGen(gen + 1))}>
                ลบ
              </button>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label={`ข้อ ${no} ตอบอย่างไร`}>
              {WAYS.map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={x === way} onClick={() => set(i, { work: x.on.work, fill: x.on.fill ? (w.fill ?? { answer: '' }) : undefined })} className={`rounded-xl border-2 px-3 py-2 text-left text-sm ${x === way ? 'border-board bg-board-soft' : 'border-line bg-white'}`}>
                  <b className="block">{x.label}</b>
                  <span className="text-xs text-stone-500">{x.sub}</span>
                </button>
              ))}
            </div>
            {needText && (
              <>
                <textarea aria-label={`โจทย์ข้อ ${no}`} rows={2} maxLength={1000} className={`${input} w-full`} placeholder="โจทย์ (ใส่สูตรเป็น $...$ ได้) หรือแนบรูปโจทย์" value={w.q} onChange={(e) => set(i, { q: e.target.value })} />
                <div className="flex items-center gap-2 text-sm">
                  {w.image ? (
                    <>
                      <img src={fileUrl(w.image)} alt={`รูปโจทย์ข้อ ${no}`} className="h-20 rounded border border-line" />
                      <button type="button" className="text-stone-500 underline" onClick={() => set(i, { image: undefined })}>
                        เอารูปออก
                      </button>
                    </>
                  ) : (
                    <label className="cursor-pointer rounded-xl border-2 border-line px-3 py-1 font-semibold">
                      {uploading === i ? 'กำลังอัปโหลด…' : '🖼 แนบรูปโจทย์'}
                      <input type="file" accept="image/*" className="sr-only" disabled={uploading !== null} aria-label={`รูปโจทย์ข้อ ${no}`} onChange={(e) => (void pick(i, e.target.files?.[0]), (e.target.value = ''))} />
                    </label>
                  )}
                </div>
              </>
            )}
            {w.fill && <FillEditor compact no={no} value={w.fill} onChange={(fill) => set(i, { fill })} />}
          </div>
        )
      })}
      {value.some((w) => w.fill) && <p className="text-xs text-stone-500">{FILL_NOTE}</p>}
      {value.length < MAX_WRITTEN && (
        <Button
          type="button"
          variant="ghost"
          className="self-start"
          // ข้อใหม่ใช้แบบและคะแนนเดียวกับข้อก่อนหน้า
          onClick={() => onChange((w) => [...w, { q: '', points: w.at(-1)?.points ?? 5, work: w.at(-1)?.work ?? true, ...(w.at(-1)?.fill ? { fill: { answer: '' } } : {}) }])}
        >
          + เพิ่มข้ออัตนัย
        </Button>
      )}
      {value.length > 0 && (
        <div className="flex flex-col gap-1 rounded-xl bg-board-soft px-3 py-2 text-sm">
          {choices > 0 && (
            <label className="flex items-center gap-1.5 font-semibold">
              ปรนัยข้อละ <PointsField label="คะแนนต่อข้อปรนัย" value={choicePoints} onChange={onChoicePoints} /> คะแนน
            </label>
          )}
          <p data-testid="set-points">
            คะแนนเต็มของชุดนี้ <b>{setPoints(choices, choicePoints, value)}</b> คะแนน{choices > 0 && ` (ปรนัย ${setPoints(choices, choicePoints, [])} + อัตนัย ${setPoints(0, 0, value)})`}
          </p>
          <p className="text-xs text-stone-600">ถ้ารายการสอบมีคะแนนเต็มไม่เท่านี้ ระบบเทียบสัดส่วนให้</p>
        </div>
      )}
    </fieldset>
  )
}

/** ตรวจก่อนบันทึก: บอกว่าข้อไหนยังไม่ครบ · null = ครบแล้ว */
export function writtenProblem(value: WrittenQuestion[], choices: number, needText: boolean, readable: (answer: string) => boolean): string | null {
  for (const [i, w] of value.entries()) {
    const no = choices + i + 1
    if (!(w.points > 0 && w.points <= 100)) return `ข้อ ${no}: ใส่คะแนนเต็มมากกว่า 0 และไม่เกิน 100`
    if (needText && !w.q.trim() && !w.image) return `ข้อ ${no}: ใส่โจทย์เป็นข้อความหรือรูป`
    if (w.fill && !w.fill.answer.trim()) return `ข้อ ${no}: ใส่คำตอบสุดท้าย (เฉลย)`
    if (w.fill && !readable(w.fill.answer)) return `ข้อ ${no}: ระบบอ่านคำตอบนี้ไม่ออก — ใช้ตัวเลข เศษส่วน ราก หรือเปลี่ยนเป็น “แสดงวิธีทำ” ให้ครูตรวจ`
  }
  return null
}
