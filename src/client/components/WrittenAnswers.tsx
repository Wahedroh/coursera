import { useState } from 'react'
import { closeParens, parseAnswer } from '../../shared/mathAnswer'
import { MAX_WORK_PHOTOS, type StudentExamPaper } from '../../shared/makeupExam'
import { fileUrl } from '../lib/upload'
import { Button, Card } from '../ui'
import FillAnswer, { FillText } from './FillAnswer'
import MathText from './MathText'

/** ข้ออัตนัยในหน้าสอบ: พิมพ์คำตอบสุดท้าย และ/หรือ ถ่ายรูปวิธีทำ */
export default function WrittenAnswers({ paper, texts, onText, onCamera, onRemove }: { paper: StudentExamPaper; texts: string[]; onText: (i: number, text: string) => void; onCamera: (i: number) => void; onRemove: (i: number, key: string) => void }) {
  /** แป้นคณิตเปิดทีละข้อ */
  const [open, setOpen] = useState<number | null>(null)
  if (!paper.written.length) return null
  return (
    <>
      <h2 className="mt-2 text-lg font-extrabold">อัตนัย {paper.written.length} ข้อ</h2>
      {paper.written.map((w, i) => {
        const no = paper.count + i + 1
        const text = closeParens(texts[i].trim())
        const photos = paper.work[i]
        return (
          <div key={i} data-testid="written-q">
            <Card className="p-4 flex flex-col gap-3">
              <p className="font-semibold whitespace-pre-wrap">
                {paper.kind === 'typed' ? `${no}. ` : `ข้อ ${no} `}
                {w.q && <MathText text={w.q} />} <span className="text-sm font-normal text-stone-500">({w.points} คะแนน)</span>
              </p>
              {w.image && <img src={fileUrl(w.image)} alt={`รูปข้อ ${no}`} className="max-h-72 self-start rounded border border-line" draggable={false} />}
              {w.work && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm">เขียนวิธีทำในกระดาษ แล้วถ่ายรูปส่งตรงนี้</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {photos.map((k, n) => (
                      <div key={k} className="relative">
                        <img src={fileUrl(k)} alt={`วิธีทำข้อ ${no} รูปที่ ${n + 1}`} className="h-24 w-20 rounded-lg border-2 border-ok object-cover" draggable={false} />
                        <button type="button" aria-label={`ลบรูปที่ ${n + 1} ของข้อ ${no}`} className="absolute -right-2 -top-2 h-7 w-7 rounded-full bg-red-600 text-sm text-white" onClick={() => window.confirm('ลบรูปนี้?') && onRemove(i, k)}>
                          ✕
                        </button>
                      </div>
                    ))}
                    {photos.length < MAX_WORK_PHOTOS && (
                      <Button type="button" variant={photos.length ? 'ghost' : undefined} onClick={() => onCamera(i)} aria-label={`ถ่ายรูปวิธีทำข้อ ${no}`}>
                        📷 {photos.length ? 'ถ่ายเพิ่ม' : 'ถ่ายรูปวิธีทำ'}
                      </Button>
                    )}
                  </div>
                </div>
              )}
              {w.fill &&
                (open === i ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm font-semibold">{w.work ? 'คำตอบสุดท้าย' : 'คำตอบ'}</p>
                    <FillAnswer label={`คำตอบข้อ ${no}`} value={texts[i]} unit={w.fill.unit} plain={w.fill.plain} disabled={false} mark={null} onChange={(v) => onText(i, v)} onEnter={() => setOpen(null)} />
                    <Button variant="ghost" onClick={() => setOpen(null)}>
                      เสร็จแล้ว
                    </Button>
                  </div>
                ) : (
                  <button type="button" aria-label={`ตอบข้อ ${no}`} onClick={() => setOpen(i)} className={`min-h-12 rounded-xl border-2 px-3 py-2 text-left font-bold ${text ? 'border-board bg-board-soft' : 'border-dashed border-line bg-white'}`}>
                    {!text ? (
                      <span className="font-normal text-stone-500">{w.work ? 'แตะเพื่อใส่คำตอบสุดท้าย' : 'แตะเพื่อใส่คำตอบ'}</span>
                    ) : parseAnswer(text) ? (
                      <FillText text={text} unit={w.fill.unit} />
                    ) : (
                      <>
                        {texts[i]} <span className="text-xs font-normal text-amber-800">⚠ ระบบอ่านไม่ออก</span>
                      </>
                    )}
                  </button>
                ))}
            </Card>
          </div>
        )
      })}
    </>
  )
}

/** ข้ออัตนัยที่ยังไม่ครบ: ขาดคำตอบ หรือยังไม่ส่งรูปวิธีทำ */
export const writtenMissing = (p: StudentExamPaper, texts: string[]) => p.written.map((w, i) => ({ text: !!w.fill && !texts[i]?.trim(), photo: w.work && !p.work[i]?.length }))
