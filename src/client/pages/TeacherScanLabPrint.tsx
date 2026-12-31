import { useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import SheetPdfButton from '../components/SheetPdfButton'
import { buildMakeupPdf } from '../lib/makeupPdf'
import { buildSheetPdf } from '../lib/sheetPdf'
import { qrMatrix } from '../lib/sheetQr'
import { layoutOf, trialQr, type Parts } from '../../shared/omr/layout'
import { sheetSvg } from '../../shared/omr/svg'
import { trialParts, trialTask, TRIAL_SHEETS, wantText } from '../../shared/omr/trial'

const SHEETS = Array.from({ length: TRIAL_SHEETS }, (_, i) => i + 1)

/** ใบโจทย์: แผ่นที่มี 100 ข้อใช้ทั้งหน้า ที่เหลือหน้าละ 2 แผ่น */
const TASK_PAGES = [[1, 2], [3, 4], [5], [6], [7, 8], [9, 10]]
const partsText = (p: Parts) => [p.mc && `ปรนัย ${p.mc}`, p.num && `อัตนัย ${p.num}`, p.work && `แสดงวิธีทำ ${p.work}`].filter(Boolean).join(' · ')

const page = { width: '210mm', height: '296.5mm', overflow: 'hidden' } as const

/** พิมพ์ชุดทดลอง: กระดาษคำตอบ 10 แผ่น + ใบโจทย์บอกว่าแต่ละแผ่นให้ฝนอะไร */
export default function TeacherScanLabPrint() {
  const [params, setParams] = useSearchParams()
  const tasks = params.get('show') === 'tasks'
  const box = useRef<HTMLDivElement>(null)
  const svgs = useMemo(
    () =>
      SHEETS.map((n) => {
        const parts = trialParts(n)
        return sheetSvg({ layout: layoutOf(parts)!, name: `แผ่นทดลองที่ ${n}`, detail: partsText(parts), qr: qrMatrix(trialQr(n, parts)), qrCaption: `แผ่นทดลอง ${n}` })
      }),
    [],
  )
  const tab = (on: boolean) => `rounded-lg px-3 py-1.5 font-bold ${on ? 'bg-board text-white' : 'bg-board-soft text-board'}`
  return (
    <main className="min-h-screen bg-stone-100 print:bg-white text-stone-900">
      <style>{`@page { size: A4; margin: 0 } @media print { .no-print { display: none !important } }`}</style>
      <div className="no-print sticky top-0 z-10 bg-white border-b border-line px-4 py-3 flex flex-wrap gap-2 items-center">
        <Link to="/teacher/scan-lab" className="text-sm text-stone-500">
          ← ทดลองสแกน
        </Link>
        <button type="button" aria-pressed={!tasks} className={tab(!tasks)} onClick={() => setParams({}, { replace: true })}>
          กระดาษคำตอบ (10 แผ่น)
        </button>
        <button type="button" aria-pressed={tasks} className={tab(tasks)} onClick={() => setParams({ show: 'tasks' }, { replace: true })}>
          ใบโจทย์ให้ฝน ({TASK_PAGES.length} หน้า)
        </button>
        <SheetPdfButton
          version={tasks ? 'tasks' : 'sheets'}
          pages={tasks ? TASK_PAGES.length : svgs.length}
          make={(onPage) =>
            tasks ? buildMakeupPdf(box.current!, 'ใบโจทย์ทดลองสแกน.pdf', onPage) : buildSheetPdf(svgs.map((svg, i) => ({ svg, body: partsText(trialParts(i + 1)) })), 'กระดาษคำตอบทดลอง.pdf', onPage)
          }
        />
        <span className="text-xs text-stone-500 w-full">กระดาษ A4 · พิมพ์ขาวดำได้ · ต้องเห็นสี่เหลี่ยมดำครบทั้ง 4 มุม</span>
      </div>
      <div ref={box} className="flex flex-col items-center gap-4 py-4 overflow-x-auto print:block print:p-0 print:overflow-visible">
        {!tasks && svgs.map((svg, i) => <section key={i} data-testid="omr-sheet" className="bg-white shadow print:shadow-none shrink-0" style={{ ...page, breakAfter: i < svgs.length - 1 ? 'page' : 'auto' }} dangerouslySetInnerHTML={{ __html: svg }} />)}
        {tasks &&
          TASK_PAGES.map((sheets, i) => (
            <section key={sheets[0]} data-page data-testid="omr-tasks" className="bg-white shadow print:shadow-none shrink-0 flex flex-col text-[13px]" style={{ ...page, padding: '12mm 14mm', breakAfter: i < TASK_PAGES.length - 1 ? 'page' : 'auto' }}>
              <p className="border border-stone-400 rounded-lg px-3 py-2 mb-3">
                <b>ฝนตามนี้ให้ตรงทุกข้อ</b> ระบบจะเทียบเองว่าอ่านถูกไหม · ช่องที่พื้นเทาคือข้อที่ตั้งใจทดสอบกรณียาก ให้ทำตามที่เขียน · ช่องวิธีทำจะเขียนอะไรก็ได้
              </p>
              {sheets.map((n) => {
                const t = trialTask(n)
                const cols = t.mc.length > 40 ? 5 : 4
                const rows = Math.ceil(t.mc.length / cols)
                const { mc, num } = t.parts
                return (
                  <div key={n} className="flex-1">
                    <h2 className="text-lg font-extrabold">
                      แผ่นทดลองที่ {n} <span className="font-semibold text-[14px]">· {partsText(t.parts)}</span>
                    </h2>
                    {mc > 0 && (
                      <div className="grid gap-x-3 mt-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                        {Array.from({ length: cols }, (_, c) => (
                          <div key={c}>
                            {t.mc.slice(c * rows, (c + 1) * rows).map((m, k) => (
                              <p key={k} className={`flex gap-2 border-b border-stone-300 px-1 py-0.5 leading-snug ${m.do === 'fill' ? '' : 'bg-stone-200 font-bold'}`}>
                                <span className="w-6 text-right text-stone-500 shrink-0">{c * rows + k + 1}</span>
                                <span className={m.do === 'fill' ? 'font-bold' : 'text-[11px]'}>{wantText(m)}</span>
                              </p>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                    {num > 0 && (
                      <p className="mt-2">
                        <b>ตัวเลข (ฝนชิดซ้าย):</b>{' '}
                        {t.num.map((s, k) => (
                          <span key={k} className="mr-4 inline-block whitespace-nowrap">
                            {mc + 1 + k}) <b>{s.replace('-', '−')}</b>
                          </span>
                        ))}
                      </p>
                    )}
                    {t.work.length > 0 && (
                      <p className="mt-1">
                        <b>คะแนนช่องครู:</b>{' '}
                        {t.work.map((s, k) => (
                          <span key={k} className="mr-4 inline-block">
                            {mc + num + 1 + k}) <b>{s}</b>
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                )
              })}
            </section>
          ))}
      </div>
    </main>
  )
}
