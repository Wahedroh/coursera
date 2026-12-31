import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { qrMatrix } from '../lib/sheetQr'
import { ErrorBox, Loading } from '../ui'
import { useTeacherErrorHandler } from './useTeacherGuard'
import SheetPdfButton from '../components/SheetPdfButton'
import { buildSheetPdf } from '../lib/sheetPdf'
import { canPrintId, DEFAULT_PARTS, layoutOf, MAX_PARTS, PART_KINDS, roomFor, studentQr, type PartKind, type Parts } from '../../shared/omr/layout'
import { sheetSvg } from '../../shared/omr/svg'

type Roster = { class: { id: string; name: string }; students: { id: string; no: number; zipgradeId: string; name: string }[] }
const PART_NAME: Record<PartKind, string> = { mc: 'ปรนัย', num: 'อัตนัย', work: 'แสดงวิธีทำ' }
const toText = (p: Parts): Record<PartKind, string> => ({ mc: String(p.mc), num: String(p.num), work: String(p.work) })

/** จำนวนข้อที่กรอก → พิมพ์ได้ หรือเหตุผลที่ยังพิมพ์ไม่ได้ */
function check(text: Record<PartKind, string>): { parts: Parts } | { problem: string } {
  const parts = { mc: 0, num: 0, work: 0 }
  for (const k of PART_KINDS) {
    const s = text[k].trim() || '0'
    if (!/^\d+$/.test(s) || Number(s) > MAX_PARTS[k]) return { problem: `${PART_NAME[k]}ใส่ได้ 0–${MAX_PARTS[k]} ข้อ` }
    parts[k] = Number(s)
  }
  if (PART_KINDS.every((k) => parts[k] === 0)) return { problem: 'ใส่จำนวนข้ออย่างน้อย 1 ส่วน' }
  if (layoutOf(parts)) return { parts }
  const ways = PART_KINDS.filter((k) => parts[k] > 0).flatMap((k) => {
    const n = roomFor(parts, k)
    return n === null ? [] : [n ? `ลด${PART_NAME[k]}เหลือ ${n} ข้อ` : `เอา${PART_NAME[k]}ออก`]
  })
  return { problem: `เกิน 1 หน้ากระดาษ · ${ways.length ? ways.join(' หรือ ') : 'ลดจำนวนข้อมากกว่า 1 ส่วน'}` }
}

/** พิมพ์กระดาษคำตอบรายคน: ชื่อ ห้อง เลขที่ รหัสพิมพ์มาแล้ว · ครูเลือกส่วนและจำนวนข้อ · ใช้ได้ทุกการสอบ */
export default function TeacherAnswerSheets() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [data, setData] = useState<Roster | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState(() => toText(DEFAULT_PARTS))
  const [only, setOnly] = useState('')

  useEffect(() => {
    api<Roster>(`/api/teacher/classes/${id}/cards`)
      .then(setData)
      .catch((e) => setError(handle(e)))
  }, [id, handle])

  const result = check(text)
  const parts = 'parts' in result ? result.parts : null
  const key = parts && studentQr('0', parts)
  const list = useMemo(() => (data ? data.students.filter((s) => canPrintId(s.zipgradeId.toUpperCase()) && (!only || s.id === only)) : []), [data, only])
  const sheets = useMemo(() => {
    const layout = parts && layoutOf(parts)
    if (!data || !layout) return []
    return list.map((s) => ({ id: s.id, svg: sheetSvg({ layout, name: s.name, detail: `${data.class.name} · เลขที่ ${s.no} · รหัส ${s.zipgradeId}`, qr: qrMatrix(studentQr(s.zipgradeId, layout.parts)), qrCaption: `รหัส ${s.zipgradeId}` }) }))
    // key แทน parts (สร้างใหม่ทุกครั้งที่วาดหน้า)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, list, key])

  if (!data) return error ? <ErrorBox message={error} /> : <Loading />
  const skipped = data.students.filter((s) => !canPrintId(s.zipgradeId.toUpperCase()))
  return (
    <main className="min-h-screen bg-stone-100 print:bg-white text-stone-900">
      <style>{`@page { size: A4; margin: 0 } @media print { .no-print { display: none !important } }`}</style>
      <div className="no-print sticky top-0 z-10 bg-white border-b border-line px-4 py-3 flex flex-wrap gap-3 items-center">
        <Link to={`/teacher/classes/${data.class.id}`} className="text-sm text-stone-500">
          ← หน้าห้อง
        </Link>
        <h1 className="font-bold">กระดาษคำตอบ · {data.class.name}</h1>
        <label className="text-sm flex min-w-0 items-center gap-1">
          พิมพ์
          <select aria-label="พิมพ์ของใคร" className="min-w-0 max-w-full border-2 border-line rounded-lg px-2 py-1" value={only} onChange={(e) => setOnly(e.target.value)}>
            <option value="">ทั้งห้อง ({data.students.length - skipped.length} คน)</option>
            {data.students
              .filter((s) => !skipped.includes(s))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.no}. {s.name}
                </option>
              ))}
          </select>
        </label>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">จำนวนข้อแต่ละส่วน</legend>
          {PART_KINDS.map((k) => (
            <label key={k} className="text-sm flex items-center gap-1">
              {PART_NAME[k]}
              <input aria-label={`จำนวนข้อ${PART_NAME[k]}`} type="number" inputMode="numeric" min={0} max={MAX_PARTS[k]} className="w-16 border-2 border-line rounded-lg px-2 py-1 text-center font-bold" value={text[k]} onChange={(e) => setText({ ...text, [k]: e.target.value })} />
              ข้อ
            </label>
          ))}
        </fieldset>
        <SheetPdfButton
          version={`${key}|${only}`}
          pages={sheets.length}
          make={(onPage) => buildSheetPdf(sheets.map((s) => ({ svg: s.svg, body: key! })), `กระดาษคำตอบ ${data.class.name}${only ? ` ${list[0].name}` : ''}.pdf`.replace(/[/\\:*?"<>|]/g, '-'), onPage)}
        />
        {'problem' in result && (
          <p role="alert" className="w-full text-sm font-semibold text-red-700">
            {result.problem}
          </p>
        )}
        {skipped.length > 0 && <p className="w-full text-sm text-amber-800">พิมพ์ไม่ได้เพราะรหัสมีอักขระที่ QR เก็บไม่ได้: {skipped.map((s) => `${s.name} (${s.zipgradeId})`).join(', ')}</p>}
        <span className="text-xs text-stone-500 w-full">ใส่ 0 = ไม่มีส่วนนั้น · กระดาษ A4 คนละ 1 แผ่น ใช้ได้ทุกการสอบ · ต้องเห็นสี่เหลี่ยมดำครบทั้ง 4 มุม · ตอนนี้ยังสแกนลงคะแนนในแอปไม่ได้</span>
      </div>
      {data.students.length === 0 && <p className="p-6 text-center text-stone-500">ห้องนี้ยังไม่มีนักเรียน</p>}
      <div className="py-4 overflow-x-auto print:p-0 print:overflow-visible">
        {sheets.map((s, i) => (
          <section key={s.id} data-testid="answer-sheet" className="mx-auto mb-4 bg-white shadow print:m-0 print:shadow-none" style={{ width: '210mm', height: '296.5mm', overflow: 'hidden', breakAfter: i < sheets.length - 1 ? 'page' : 'auto' }} dangerouslySetInnerHTML={{ __html: s.svg }} />
        ))}
      </div>
    </main>
  )
}
