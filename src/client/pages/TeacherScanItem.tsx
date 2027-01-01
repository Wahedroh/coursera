import { useState } from 'react'
import { Link, useParams } from 'react-router'
import Icon from '../components/Icon'
import ItemAnalysisCard from '../components/ItemAnalysisCard'
import ScanKeyEditor from '../components/ScanKeyEditor'
import ScanReview from '../components/ScanReview'
import ScanShare from '../components/ScanShare'
import { imageOf, useScanBook } from '../lib/useScanBook'
import type { ItemSheet } from '../../shared/item-analysis'
import type { SetName } from '../../shared/omr/layout'
import { earnedAt, keyFor, partsText, setNames, SHEET_PHOTO_DAYS, stateOf, totalOf, type ScanBook, type ScanKey, type SheetState } from '../../shared/scanScore'
import { Card, Chip, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

/** คำตอบปรนัยที่สแกนได้ → ตารางวิเคราะห์รายข้อ (ใช้การ์ดเดียวกับไฟล์ ZipGrade) · ข้อท้ายที่ไม่มีเฉลยตัดออก */
function analysisOf(key: ScanKey, book: ScanBook, set: SetName): ItemSheet | null {
  const k = keyFor(key, set)
  const sheets = book.sheets.filter((s) => s.set === set)
  const questions = k.mc.reduce((n, m, i) => (m ? i + 1 : n), 0)
  if (!questions || k.mc.slice(0, questions).some((m) => !m) || sheets.length < 5) return null
  const zip = new Map(book.students.map((s) => [s.id, s.zipgradeId]))
  return {
    questions,
    keys: k.mc.slice(0, questions),
    rows: sheets.map((s) => ({ zipgradeId: zip.get(s.studentId)!, answers: s.answers.slice(0, questions), correct: Array.from({ length: questions }, (_, i) => earnedAt(k, s.answers, i + 1)! > 0) })),
  }
}

const ORDER: Record<SheetState['kind'], number> = { todo: 0, differs: 1, none: 2, done: 3 }

/** สแกนกระดาษคำตอบของรายการคะแนน: เฉลย → พิมพ์ → สแกน → ผลรายคน (แผ่นที่ต้องดูขึ้นก่อน) */
export default function TeacherScanItem() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const { book, error, load, save, remove } = useScanBook(id, handle)
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [showItems, setShowItems] = useState<SetName | null>(null)

  if (!book) return <TeacherLayout>{error ? <ErrorBox message={error} /> : <Loading />}</TeacherLayout>
  const { key, item } = book
  const rows = key
    ? book.students
        .map((st) => {
          const sheet = book.sheets.find((s) => s.studentId === st.id)
          return { st, sheet, state: stateOf(keyFor(key, sheet?.set ?? 'A'), item.maxScore, st, sheet) }
        })
        .sort((a, b) => ORDER[a.state.kind] - ORDER[b.state.kind])
    : []
  const count = (k: SheetState['kind']) => rows.filter((r) => r.state.kind === k).length
  const sets = key ? setNames(key) : []
  const many = sets.length > 1
  // ข้อเดียวกันของคนละชุดเป็นคนละโจทย์ จึงวิเคราะห์แยกชุด
  const analyses = key ? sets.flatMap((set) => {
        const sheet = analysisOf(key, book, set)
        return sheet ? [{ set, sheet }] : []
      })
    : []
  return (
    <TeacherLayout>
      <Link to={`/teacher/score-items/${id}`} className="text-sm text-stone-600">
        ← ตารางคะแนน · {item.title}
      </Link>
      <div>
        <h1 className="text-2xl font-extrabold">สแกนกระดาษคำตอบ</h1>
        <p className="text-sm text-stone-600">
          {item.title} · {book.class.name} · เต็ม {item.maxScore}
        </p>
      </div>
      <ErrorBox message={error} />
      {!key || editing ? (
        <ScanKeyEditor
          book={book}
          handle={handle}
          onCancel={key ? () => setEditing(false) : undefined}
          onSaved={async () => {
            await load()
            setEditing(false)
          }}
        />
      ) : (
        <>
          <Card className="p-4 flex flex-col gap-3" data-testid="key-summary">
            <p>
              <b>✓ มีเฉลยแล้ว</b> · {partsText(key.parts)} · รวม {totalOf(keyFor(key, 'A'))} คะแนน{many && ` · ${sets.length} ชุด (${sets.join(' ')})`}
              {totalOf(keyFor(key, 'A')) !== item.maxScore && ` เทียบเป็นเต็ม ${item.maxScore}`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to={`/teacher/score-items/${id}/scan/camera`} className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-board px-4 font-bold text-white">
                <Icon n="camera" /> {book.sheets.length ? 'สแกนต่อ' : 'เริ่มสแกน'}
              </Link>
              <Link to={`/teacher/classes/${book.class.id}/answer-sheets?mc=${key.parts.mc}&num=${key.parts.num}&work=${key.parts.work}&sets=${sets.length}&exam=${encodeURIComponent(book.item.title)}`} className="inline-flex min-h-11 items-center gap-2 rounded-2xl border-2 border-line bg-white px-4 font-bold">
                <Icon n="printer" /> พิมพ์กระดาษคำตอบ
              </Link>
              <button type="button" className="min-h-11 rounded-2xl border-2 border-line bg-white px-4 font-bold" onClick={() => setEditing(true)}>
                แก้เฉลย
              </button>
            </div>
          </Card>
          <Card className="p-3" data-testid="scan-list">
            <p className="px-1 pb-2 text-sm">
              <b>
                ลงคะแนนแล้ว {count('done')}/{rows.length} คน
              </b>
              {count('todo') > 0 && ` · รอครูดู ${count('todo')}`}
              {count('differs') > 0 && ` · คะแนนไม่ตรงสมุด ${count('differs')}`}
              {count('none') > 0 && ` · ยังไม่สแกน ${count('none')}`}
            </p>
            <ul className="divide-y divide-line">
              {rows.map(({ st, sheet, state }) => (
                <li key={st.id} data-testid={`scan-row-${st.zipgradeId}`}>
                  <button type="button" disabled={!sheet} aria-expanded={sheet ? open === st.id : undefined} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 px-1 py-2 text-left" onClick={() => setOpen(open === st.id ? null : st.id)}>
                    <span className="min-w-0">
                      <span className="font-semibold">{st.name}</span> <span className="text-xs text-stone-600">{st.zipgradeId}{many && sheet && ` · ชุด ${sheet.set}`}</span>
                    </span>
                    {state.kind === 'done' && <b className="tabular-nums text-ok">✓ {state.paper}</b>}
                    {state.kind === 'todo' && <Chip tone="amber">รอครูดู {state.todo.length} จุด</Chip>}
                    {state.kind === 'differs' && (
                      <Chip tone="blue">
                        {st.absent ? 'ติ๊กขาดสอบ' : st.score === null ? 'ยังไม่ลง' : `ในสมุด ${st.score}`} · กระดาษ {state.paper}
                      </Chip>
                    )}
                    {state.kind === 'none' && <span className="text-sm text-stone-600">{st.absent ? 'ขาดสอบ' : st.score !== null ? `ในสมุด ${st.score} · ยังไม่สแกน` : 'ยังไม่สแกน'}</span>}
                  </button>
                  {open === st.id && sheet && (
                    <div className="pb-3">
                      <ScanReview
                        k={key}
                        max={item.maxScore}
                        student={st}
                        sheet={sheet}
                        image={imageOf(id, sheet)}
                        onClose={() => setOpen(null)}
                        onSave={async (s) => {
                          await save(st.id, s)
                          setOpen(null)
                        }}
                        onRemove={async () => {
                          await remove(st.id)
                          setOpen(null)
                        }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          <ScanShare book={book} onSaved={load} handle={handle} />
          {analyses.map(({ set, sheet }) => (
            <Card key={set} className="p-3">
              <button type="button" className="min-h-11 text-left font-bold" aria-expanded={showItems === set} onClick={() => setShowItems(showItems === set ? null : set)}>
                <Icon n="chart" /> วิเคราะห์ข้อสอบรายข้อ{many && ` ชุด ${set}`} ({sheet.questions} ข้อ) {showItems === set ? '▲' : '▼'}
              </button>
              {showItems === set && <ItemAnalysisCard sheet={sheet} ids={null} classId={book.class.id} title={many ? `${item.title} ชุด ${set}` : item.title} />}
            </Card>
          ))}
          <p className="text-xs text-stone-600">รูปกระดาษเก็บไว้ {SHEET_PHOTO_DAYS} วันหลังสแกนแล้วลบเอง · คำตอบและคะแนนยังอยู่ · นักเรียนเห็นคะแนนเมื่อครูกดเผยแพร่ในตารางคะแนน</p>
        </>
      )}
    </TeacherLayout>
  )
}
