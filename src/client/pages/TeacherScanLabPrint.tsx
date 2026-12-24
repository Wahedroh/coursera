import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import qrcode from 'qrcode-generator'
import Icon from '../components/Icon'
import { MC_COUNT, NUM_COUNT, trialQr } from '../../shared/omr/layout'
import { sheetSvg } from '../../shared/omr/svg'
import { trialTask, TRIAL_SHEETS, wantText } from '../../shared/omr/trial'

const SHEETS = Array.from({ length: TRIAL_SHEETS }, (_, i) => i + 1)

function matrix(text: string): boolean[][] {
  const q = qrcode(0, 'M')
  q.addData(text, 'Alphanumeric')
  q.make()
  const n = q.getModuleCount()
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)))
}

const page = { width: '210mm', height: '296.5mm', overflow: 'hidden' } as const

/** พิมพ์ชุดทดลอง: กระดาษคำตอบ 10 แผ่น + ใบโจทย์บอกว่าแต่ละแผ่นให้ฝนอะไร */
export default function TeacherScanLabPrint() {
  const [params, setParams] = useSearchParams()
  const tasks = params.get('show') === 'tasks'
  const svgs = useMemo(() => SHEETS.map((n) => sheetSvg({ title: 'กระดาษคำตอบ', subtitle: `แผ่นทดลองที่ ${n}`, qr: matrix(trialQr(n)), qrCaption: `แผ่นทดลอง ${n}` })), [])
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
          ใบโจทย์ให้ฝน (5 หน้า)
        </button>
        <button type="button" onClick={() => window.print()} className="rounded-xl bg-board text-white px-4 py-2 font-bold">
          <Icon n="printer" /> พิมพ์
        </button>
        <span className="text-xs text-stone-500 w-full">กระดาษ A4 · พิมพ์ขาวดำได้ · ต้องเห็นสี่เหลี่ยมดำครบทั้ง 4 มุม (ถ้าขอบขาด ให้เลือก “พอดีกับหน้ากระดาษ” ตอนพิมพ์)</span>
      </div>
      <div className="flex flex-col items-center gap-4 py-4 overflow-x-auto print:block print:p-0 print:overflow-visible">
        {!tasks && svgs.map((svg, i) => <section key={i} data-testid="omr-sheet" className="bg-white shadow print:shadow-none shrink-0" style={{ ...page, breakAfter: i < svgs.length - 1 ? 'page' : 'auto' }} dangerouslySetInnerHTML={{ __html: svg }} />)}
        {tasks &&
          [0, 2, 4, 6, 8].map((from, i) => (
            <section key={from} data-testid="omr-tasks" className="bg-white shadow print:shadow-none shrink-0 flex flex-col text-[13px]" style={{ ...page, padding: '12mm 14mm', breakAfter: i < 4 ? 'page' : 'auto' }}>
              <p className="border border-stone-400 rounded-lg px-3 py-2 mb-3">
                <b>ฝนตามนี้ให้ตรงทุกข้อ</b> ระบบจะเทียบเองว่าอ่านถูกไหม · ช่องที่พื้นเทาคือข้อที่ตั้งใจทดสอบกรณียาก ให้ทำตามที่เขียน · ช่องวิธีทำจะเขียนอะไรก็ได้
              </p>
              {[from + 1, from + 2].map((n) => {
                const t = trialTask(n)
                return (
                  <div key={n} className="flex-1">
                    <h2 className="text-lg font-extrabold">
                      แผ่นทดลองที่ {n} <span className="font-semibold text-[14px]">· รหัสนักเรียน {t.id}</span>
                    </h2>
                    <div className="grid grid-cols-4 gap-x-3 mt-1">
                      {[0, 1, 2, 3].map((c) => (
                        <div key={c}>
                          {t.mc.slice(c * 10, c * 10 + 10).map((m, k) => (
                            <p key={k} className={`flex gap-2 border-b border-stone-300 px-1 py-0.5 leading-snug ${m.do === 'fill' ? '' : 'bg-stone-200 font-bold'}`}>
                              <span className="w-5 text-right text-stone-500 shrink-0">{c * 10 + k + 1}</span>
                              <span className={m.do === 'fill' ? 'font-bold' : 'text-[11px]'}>{wantText(m)}</span>
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                    <p className="mt-2">
                      <b>ตัวเลข (ฝนชิดซ้าย):</b>{' '}
                      {t.num.map((s, k) => (
                        <span key={k} className="mr-4 whitespace-nowrap">
                          {MC_COUNT + 1 + k}) <b>{s.replace('-', '−')}</b>
                        </span>
                      ))}
                    </p>
                    <p>
                      <b>คะแนนช่องครู:</b>{' '}
                      {t.work.map((s, k) => (
                        <span key={k} className="mr-4">
                          {MC_COUNT + NUM_COUNT + 1 + k}) <b>{s}</b>
                        </span>
                      ))}
                    </p>
                  </div>
                )
              })}
            </section>
          ))}
      </div>
    </main>
  )
}
