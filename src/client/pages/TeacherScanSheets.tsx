import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import Icon from '../components/Icon'
import ScanReview from '../components/ScanReview'
import SheetCamera, { SPARE_ID, type Accept, type SheetReading } from '../components/SheetCamera'
import SheetOwner from '../components/SheetOwner'
import { toAnswers } from '../lib/sheetAnswers'
import { imageOf, keepImage, useScanBook, type SaveInput } from '../lib/useScanBook'
import type { SetName, SheetCode } from '../../shared/omr/layout'
import { keyFor, partsText, sameParts, setNames, stateOf, todoOf, type SheetAnswers } from '../../shared/scanScore'
import { canonicalZipgradeId } from '../../shared/zipgrade'
import { ErrorBox, Loading } from '../ui'
import { useTeacherErrorHandler } from './useTeacherGuard'

/** สแกนซ้ำแผ่นเดิม: ข้อที่อ่านชัดตรงกับที่เก็บไว้ทั้งหมด → ใช้คำตอบที่ครูตัดสินไว้แล้ว ไม่ถามใหม่ */
const sameSheet = (old: SheetAnswers, now: SheetAnswers) => now.asks.every((a) => a.q !== 0) && now.answers.every((a, i) => a === old.answers[i] || now.asks.some((x) => x.q === i + 1))

/** สแกนกระดาษคำตอบลงคะแนน: แผ่นที่อ่านชัดลงคะแนนเอง · แผ่นที่มีข้อไม่แน่ใจรอครูดู */
export default function TeacherScanSheets() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const { book, error, save, savePhoto, photoFailed } = useScanBook(id, handle)
  const [last, setLast] = useState<{ id: string; note?: string } | null>(null)
  const [saving, setSaving] = useState(false)
  // แผ่นที่บันทึกไม่สำเร็จ (เน็ตหลุด) เก็บไว้ให้กดส่งใหม่ ไม่ต้องสแกนซ้ำ
  const failed = useRef(new Map<string, SaveInput>())
  const [failCount, setFailCount] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [review, setReview] = useState(false)
  const [again, setAgain] = useState(0)
  /** แผ่นที่ต้องถามครูก่อนว่าเป็นของใครหรือชุดไหน · done = อ่านแผ่นถัดไปได้ */
  const [ask, setAsk] = useState<{ image: string; studentId?: string; sets: SetName[]; done: (r: { studentId: string; set?: SetName } | null) => void } | null>(null)

  // อ่านหลายรูปต่อกัน/รอครูเลือกชื่ออยู่ ข้อมูลในสมุดเปลี่ยนไปแล้ว → อ่านค่าล่าสุดเสมอ
  const live = useRef({ sheets: book?.sheets ?? [], students: book?.students ?? [] })
  live.current = { sheets: book?.sheets ?? [], students: book?.students ?? [] }

  if (!book) return error ? <ErrorBox message={error} /> : <Loading />
  const back = `/teacher/score-items/${id}/scan`
  const { key, item } = book
  if (!key)
    return (
      <main className="p-6 flex flex-col gap-3">
        <p>รายการนี้ยังไม่มีเฉลย ใส่เฉลยก่อนจึงจะสแกนลงคะแนนได้</p>
        <Link to={back} className="font-bold text-board underline">
          ไปใส่เฉลย
        </Link>
      </main>
    )
  const sets = setNames(key)
  const byZip = new Map(book.students.map((s) => [canonicalZipgradeId(s.zipgradeId.toUpperCase()), s]))
  const accept = (code: SheetCode): Accept => {
    if (code.type === 'trial') return { refuse: 'แผ่นนี้เป็นกระดาษทดลอง ไม่ใช่ของนักเรียน' }
    const st = code.type === 'student' ? byZip.get(canonicalZipgradeId(code.id)) : null
    if (code.type === 'student' && !st) return { refuse: `รหัส ${code.id} ไม่อยู่ใน ${book.class.name}` }
    if (!sameParts(code.layout.parts, key.parts)) return { refuse: `กระดาษแบบ ${partsText(code.layout.parts)} ไม่ตรงกับเฉลย (${partsText(key.parts)})` }
    if (code.set && !sets.includes(code.set)) return { refuse: `กระดาษชุด ${code.set} ยังไม่มีเฉลย เพิ่มชุดที่ “แก้เฉลย” ก่อน` }
    if (!st) return { id: `${SPARE_ID}${code.type === 'spare' ? code.serial : ''}`, name: 'แผ่นสำรอง' }
    return { id: st.id, name: st.name }
  }

  async function send(studentId: string, s: SaveInput, note?: string) {
    setSaving(true)
    setSaveError(null)
    try {
      await save(studentId, s)
      failed.current.delete(studentId)
      setLast({ id: studentId, note })
      void savePhoto(studentId)
    } catch (e) {
      failed.current.set(studentId, s)
      setLast({ id: studentId })
      setSaveError(handle(e))
    } finally {
      setFailCount(failed.current.size)
      setSaving(false)
    }
  }
  async function onRead(r: SheetReading) {
    setReview(false)
    if (r.code.type === 'trial') return
    const known = r.code.type === 'student' ? r.id : undefined
    const s = toAnswers(r.read, r.code.layout.groups)
    const old = known ? live.current.sheets.find((x) => x.studentId === known) : undefined
    let studentId = known
    let set = r.code.set ?? (sets.length === 1 ? 'A' : undefined)
    // กระดาษไม่ได้พิมพ์ชุดไว้ แต่เคยสแกนและเลือกชุดแล้ว → ใช้ชุดเดิม
    if (!set && old) set = old.set
    if (!studentId || !set) {
      const who = await new Promise<{ studentId: string; set?: SetName } | null>((done) => setAsk({ image: r.image, studentId: known, sets: set ? [] : sets, done }))
      setAsk(null)
      if (!who) return
      studentId = who.studentId
      set = set ?? who.set ?? 'A'
    }
    const now = live.current
    const had = now.sheets.find((x) => x.studentId === studentId)
    keepImage(id, studentId, r.image)
    // ครูเปลี่ยนชุดเองไว้ (พิมพ์ผิดชุด) จะไม่ถูกเปลี่ยนกลับเมื่อสแกนแผ่นเดิมซ้ำ
    if (had && known && !failed.current.has(studentId) && sameSheet(had, s)) {
      setLast({ id: studentId, note: 'สแกนไว้แล้ว' })
      if (!had.photo) void savePhoto(studentId)
      return
    }
    const before = now.students.find((x) => x.id === studentId)!.score
    await send(studentId, { ...s, set, scanned: true }, had && before !== null ? `คะแนนก่อนสแกนใหม่ ${before}` : undefined)
  }

  const student = last && book.students.find((s) => s.id === last.id)
  const sheet = last && book.sheets.find((s) => s.studentId === last.id)
  const state = student && sheet && !failed.current.has(student.id) ? stateOf(keyFor(key, sheet.set), item.maxScore, student, sheet) : null
  const waiting = book.sheets.filter((s) => todoOf(keyFor(key, s.set), s).length).length
  return (
    <main className="fixed inset-0 bg-black text-white flex flex-col max-w-xl mx-auto">
      <header className="bg-board px-4 pt-2 pb-2.5">
        <div className="flex items-center justify-between gap-3">
          <Link to={back} className="min-h-11 inline-flex items-center text-sm font-bold">
            ← ดูผลทั้งห้อง
          </Link>
          <span className="text-sm font-bold text-right" data-testid="scan-count">
            สแกนแล้ว {book.sheets.length}/{book.students.length}
            {waiting > 0 && ` · รอครูดู ${waiting}`}
          </span>
        </div>
        {/* กระดาษไม่บอกว่าเป็นการสอบไหน ครูต้องเห็นตลอดว่ากำลังลงคะแนนรายการใด */}
        <h1 className="leading-snug" data-testid="scan-exam">
          <b className="line-clamp-2 break-words text-lg">{item.title}</b>
          <span className="block truncate text-sm">{book.class.name}</span>
        </h1>
      </header>
      <SheetCamera
        accept={accept}
        onRead={onRead}
        again={again}
        paused={review || !!ask}
        actions={
          last &&
          !review &&
          !ask && (
            <button
              type="button"
              className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold"
              onClick={() => {
                setAgain((n) => n + 1)
                setLast(null)
              }}
            >
              <Icon n="undo" /> สแกนแผ่นนี้ใหม่
            </button>
          )
        }
      >
        <div className={`overflow-y-auto ${review || ask ? 'max-h-[78vh]' : 'max-h-[50vh]'}`} data-testid="scan-result" aria-live="polite">
          {ask ? (
            <SheetOwner key={ask.image} book={book} image={ask.image} studentId={ask.studentId} sets={ask.sets} onPick={(studentId, set) => ask.done({ studentId, set })} onSkip={() => ask.done(null)} />
          ) : saving ? (
            <p className="font-bold">กำลังลงคะแนน…</p>
          ) : student && state && sheet && review ? (
            <>
              <b className="text-lg">{student.name}</b>
              <ScanReview
                k={key}
                max={item.maxScore}
                student={student}
                sheet={sheet}
                image={imageOf(id, sheet)}
                onClose={() => setReview(false)}
                onSave={async (s) => {
                  await save(student.id, s)
                  setReview(false)
                }}
              />
            </>
          ) : student && state && sheet ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <b className="text-lg">{student.name}</b>
                {sets.length > 1 && <span className="ml-2 rounded-full bg-board-soft px-2 py-0.5 text-sm font-bold text-board">ชุด {sheet.set}</span>}
                {state.kind === 'done' && (
                  <p>
                    ✓ ลงคะแนน <b className="text-2xl tabular-nums">{state.paper}</b> / {item.maxScore}
                  </p>
                )}
                {state.kind === 'todo' && <p className="font-semibold text-amber-800">ยังไม่ลงคะแนน · รอครูดู {state.todo.length} จุด</p>}
                {state.kind === 'differs' && (
                  <p className="font-semibold text-amber-800">
                    กระดาษได้ {state.paper} · {student.absent ? 'ติ๊กขาดสอบไว้' : `ในสมุดมี ${student.score} แล้ว`} ยังไม่แทนที่
                  </p>
                )}
                {last.note && <p className="text-xs text-stone-600">{last.note}</p>}
              </div>
              {state.kind !== 'done' && (
                <button type="button" className="min-h-11 rounded-xl bg-amber px-4 font-bold text-ink" onClick={() => setReview(true)}>
                  ดูเลย
                </button>
              )}
            </div>
          ) : (
            !failCount && !photoFailed.length && <p className="text-sm text-stone-600">วางกระดาษบนโต๊ะสีเข้ม ถือมือถือแนวตั้งเหนือกระดาษ ให้เต็มจอพอดี</p>
          )}
          {photoFailed.length > 0 && !saving && !ask && (
            <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-amber-800">
              คะแนนลงแล้ว แต่ยังไม่ได้เก็บรูป {photoFailed.length} แผ่น
              <button type="button" className="min-h-11 rounded-xl border-2 border-line bg-white px-3 font-bold" onClick={() => photoFailed.forEach((sid) => void savePhoto(sid))}>
                ส่งรูปอีกครั้ง
              </button>
            </div>
          )}
          {failCount > 0 && !saving && !ask && (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-red-700">
              บันทึกไม่สำเร็จ {failCount} แผ่น{saveError && ` (${saveError})`}
              <button
                type="button"
                className="min-h-11 rounded-xl border-2 border-red-200 bg-white px-3 font-bold"
                onClick={() =>
                  void (async () => {
                    for (const [sid, s] of [...failed.current]) await send(sid, s)
                  })()
                }
              >
                ส่งอีกครั้ง
              </button>
            </div>
          )}
        </div>
      </SheetCamera>
    </main>
  )
}
