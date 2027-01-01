import { useState } from 'react'
import { SHEET_H, SHEET_W, type SetName } from '../../shared/omr/layout'
import type { ScanBook } from '../../shared/scanScore'
import { Button } from '../ui'

/** ส่วนหัวกระดาษที่เขียนชื่อ */
const HEAD = { x: 56, y: 40, w: 560, h: 98 }

/** ถามครูว่าแผ่นนี้ของใคร (แผ่นสำรอง) และเป็นข้อสอบชุดไหน (กระดาษไม่ได้พิมพ์ชุดไว้) */
export default function SheetOwner({ book, image, studentId, sets, onPick, onSkip }: { book: ScanBook; image: string; /** รู้แล้วว่าของใคร */ studentId?: string; /** ชุดที่ต้องเลือก · ว่าง = ไม่ต้องถาม */ sets: SetName[]; onPick: (studentId: string, set?: SetName) => void; onSkip: () => void }) {
  const [who, setWho] = useState(studentId ?? '')
  const [set, setSet] = useState<SetName | null>(null)
  const scanned = new Set(book.sheets.map((s) => s.studentId))
  const student = book.students.find((s) => s.id === who)
  const option = (s: ScanBook['students'][number]) => (
    <option key={s.id} value={s.id}>
      {s.name} ({s.zipgradeId})
    </option>
  )
  const ready = !!student && (!sets.length || !!set)
  return (
    <section className="flex flex-col gap-3" data-testid="sheet-owner" aria-label="แผ่นนี้ของใคร">
      <b className="text-lg">{studentId ? student?.name : 'แผ่นสำรองนี้ของใคร'}</b>
      <div
        role="img"
        aria-label="ชื่อที่เขียนบนกระดาษ"
        className="w-full rounded-lg border border-line bg-white"
        style={{ aspectRatio: `${HEAD.w} / ${HEAD.h}`, backgroundImage: `url(${image})`, backgroundSize: `${(SHEET_W / HEAD.w) * 100}% ${(SHEET_H / HEAD.h) * 100}%`, backgroundPosition: `${(HEAD.x / (SHEET_W - HEAD.w)) * 100}% ${(HEAD.y / (SHEET_H - HEAD.h)) * 100}%` }}
      />
      {!studentId && (
        <select aria-label="เลือกนักเรียน" className="min-h-12 w-full rounded-xl border-2 border-line bg-white px-3 text-base" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">— เลือกนักเรียน —</option>
          <optgroup label="ยังไม่ได้สแกน">{book.students.filter((s) => !scanned.has(s.id)).map(option)}</optgroup>
          {scanned.size > 0 && <optgroup label="สแกนแล้ว (จะแทนแผ่นเดิม)">{book.students.filter((s) => scanned.has(s.id)).map(option)}</optgroup>}
        </select>
      )}
      {!studentId && who && scanned.has(who) && <p className="text-sm font-semibold text-amber-800">คนนี้สแกนไว้แล้ว ถ้าใช้แผ่นนี้ คำตอบเดิมจะถูกแทน</p>}
      {sets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ชุดข้อสอบ">
          <span className="text-sm font-semibold">ทำข้อสอบชุด</span>
          {sets.map((s) => (
            <button key={s} type="button" aria-pressed={set === s} className={`min-h-11 min-w-11 rounded-xl border-2 font-bold ${set === s ? 'border-board bg-board text-white' : 'border-line bg-white'}`} onClick={() => setSet(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!ready} onClick={() => onPick(who, set ?? undefined)}>
          {ready ? `ใช่ ของ ${student.name}` : student ? 'เลือกชุดข้อสอบก่อน' : 'เลือกชื่อก่อน'}
        </Button>
        <Button type="button" variant="ghost" onClick={onSkip}>
          ข้ามแผ่นนี้
        </Button>
      </div>
    </section>
  )
}
