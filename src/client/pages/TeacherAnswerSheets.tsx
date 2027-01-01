import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api } from '../api'
import { qrMatrix } from '../lib/sheetQr'
import { ErrorBox, Loading } from '../ui'
import { useTeacherErrorHandler } from './useTeacherGuard'
import PartsFields, { checkParts, partsToText } from '../components/PartsFields'
import SheetPdfButton from '../components/SheetPdfButton'
import { buildSheetPdf } from '../lib/sheetPdf'
import { canPrintId, DEFAULT_PARTS, layoutOf, PART_KINDS, SET_NAMES, setFor, spareQr, studentQr } from '../../shared/omr/layout'
import { sheetSvg } from '../../shared/omr/svg'

type Roster = { class: { id: string; name: string }; students: { id: string; no: number; zipgradeId: string; name: string }[] }
const MAX_SPARES = 50
/** พิมพ์เฉพาะแผ่นสำรอง ไม่พิมพ์รายชื่อ */
const NOBODY = 'none'
/** เลขประจำแผ่นสำรอง 4 หลัก: สุ่มใหม่ทุกครั้งที่เปิดหน้า แผ่นที่พิมพ์คนละรอบจึงไม่ซ้ำกัน */
function newSerials(): string[] {
  const out = new Set<string>()
  while (out.size < MAX_SPARES) out.add([...crypto.getRandomValues(new Uint8Array(4))].map((b) => '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 34]).join(''))
  return [...out]
}
/** พิมพ์กระดาษคำตอบรายคน: ชื่อ ห้อง เลขที่ รหัสพิมพ์มาแล้ว · ครูเลือกส่วนและจำนวนข้อ · ใช้ได้ทุกการสอบ */
export default function TeacherAnswerSheets() {
  const { id = '' } = useParams()
  const [query] = useSearchParams()
  const handle = useTeacherErrorHandler()
  const [data, setData] = useState<Roster | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState(() => {
    // มาจากหน้าสแกน: จำนวนข้อตามเฉลยของรายการนั้น
    const want = Object.fromEntries(PART_KINDS.map((k) => [k, query.get(k)]))
    return Object.values(want).every((v) => v && /^\d{1,3}$/.test(v)) ? (want as ReturnType<typeof partsToText>) : partsToText(DEFAULT_PARTS)
  })
  const [only, setOnly] = useState('')
  const [sets, setSets] = useState(() => (/^[2-4]$/.test(query.get('sets') ?? '') ? Number(query.get('sets')) : 1))
  const [spareText, setSpareText] = useState('0')
  const [serials] = useState(newSerials)
  const spares = /^\d{1,2}$/.test(spareText.trim() || '0') && Number(spareText) <= MAX_SPARES ? Number(spareText) : null
  /** พิมพ์จากรายการสอบ: ชื่อการสอบขึ้นหัวกระดาษ */
  const exam = query.get('exam')?.trim().slice(0, 200) || undefined

  useEffect(() => {
    api<Roster>(`/api/teacher/classes/${id}/cards`)
      .then(setData)
      .catch((e) => setError(handle(e)))
  }, [id, handle])

  const result = checkParts(text)
  const parts = 'parts' in result ? result.parts : null
  const key = parts && studentQr('0', parts)
  const list = useMemo(() => (data ? data.students.filter((s) => canPrintId(s.zipgradeId.toUpperCase()) && (!only || s.id === only)) : []), [data, only])
  const count = spares ?? 0
  const sheets = useMemo(() => {
    const layout = parts && layoutOf(parts)
    if (!data || !layout) return []
    return [
      ...list.map((s) => {
        const set = setFor(s.no, sets)
        return { id: s.id, svg: sheetSvg({ layout, name: s.name, exam, detail: `${data.class.name} · เลขที่ ${s.no} · รหัส ${s.zipgradeId}`, set, qr: qrMatrix(studentQr(s.zipgradeId, layout.parts, set)), qrCaption: `รหัส ${s.zipgradeId}` }) }
      }),
      ...serials.slice(0, count).map((serial, i) => {
        const set = setFor(i + 1, sets)
        return { id: serial, svg: sheetSvg({ layout, name: null, exam, detail: '', set, qr: qrMatrix(spareQr(serial, layout.parts, set)), qrCaption: 'แผ่นสำรอง' }) }
      }),
    ]
    // key แทน parts (สร้างใหม่ทุกครั้งที่วาดหน้า)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, list, key, exam, sets, count, serials])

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
            <option value={NOBODY}>ไม่พิมพ์รายชื่อ (เฉพาะแผ่นสำรอง)</option>
          </select>
        </label>
        <label className="text-sm flex items-center gap-1">
          ข้อสอบ
          <select aria-label="จำนวนชุดข้อสอบ" className="border-2 border-line rounded-lg px-2 py-1" value={sets} onChange={(e) => setSets(Number(e.target.value))}>
            {SET_NAMES.map((_, i) => (
              <option key={i} value={i + 1}>
                {i ? `${i + 1} ชุด (${SET_NAMES.slice(0, i + 1).join(' ')})` : 'ชุดเดียว'}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm flex items-center gap-1">
          แผ่นสำรอง
          <input aria-label="จำนวนแผ่นสำรอง" type="number" inputMode="numeric" min={0} max={MAX_SPARES} className="w-16 border-2 border-line rounded-lg px-2 py-1 text-center font-bold" value={spareText} onChange={(e) => setSpareText(e.target.value)} />
          แผ่น
        </label>
        {exam && (
          <p className="w-full text-sm" data-testid="sheet-exam">
            หัวกระดาษขึ้นชื่อการสอบ <b>{exam}</b>
          </p>
        )}
        <PartsFields text={text} onChange={setText} />
        <SheetPdfButton
          version={`${key}|${only}|${exam ?? ''}|${sets}|${count}`}
          pages={sheets.length}
          make={(onPage) => buildSheetPdf(sheets.map((s) => ({ svg: s.svg, body: key! })), `กระดาษคำตอบ ${exam ? `${exam.slice(0, 60)} ` : ''}${data.class.name}${only === NOBODY ? ' แผ่นสำรอง' : only ? ` ${list[0].name}` : ''}.pdf`.replace(/[/\\:*?"<>|]/g, '-'), onPage)}
        />
        {'problem' in result && (
          <p role="alert" className="w-full text-sm font-semibold text-red-700">
            {result.problem}
          </p>
        )}
        {spares === null && (
          <p role="alert" className="w-full text-sm font-semibold text-red-700">
            แผ่นสำรองใส่ได้ 0–{MAX_SPARES} แผ่น
          </p>
        )}
        {sets > 1 && <p className="w-full text-sm">ชุดข้อสอบสลับตามเลขที่: {SET_NAMES.slice(0, sets).map((s, i) => `เลขที่ ${i + 1} ชุด ${s}`).join(' · ')} แล้ววนใหม่ · แจกข้อสอบให้ตรงกับชุดบนหัวกระดาษ ตัวสแกนเลือกเฉลยให้เอง</p>}
        {count > 0 && <p className="w-full text-sm">แผ่นสำรองให้นักเรียนเขียนชื่อเอง ตอนสแกนครูแตะเลือกชื่อ</p>}
        {skipped.length > 0 && <p className="w-full text-sm text-amber-800">พิมพ์ไม่ได้เพราะรหัสมีอักขระที่ QR เก็บไม่ได้: {skipped.map((s) => `${s.name} (${s.zipgradeId})`).join(', ')}</p>}
        <span className="text-xs text-stone-500 w-full">ใส่ 0 = ไม่มีส่วนนั้น · กระดาษ A4 คนละ 1 แผ่น{exam ? '' : ' ใช้ได้ทุกการสอบที่จำนวนข้อตรงกัน'} · ต้องเห็นสี่เหลี่ยมดำครบทั้ง 4 มุม · สแกนลงคะแนนที่ คะแนนสอบ → เลือกรายการ → สแกนกระดาษคำตอบ</span>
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
