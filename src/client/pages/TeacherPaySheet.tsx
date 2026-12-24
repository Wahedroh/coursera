import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { ErrorBox, Loading } from '../ui'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'
import { ONLINE_RATE, PERIOD_RATE, paySheet, type PayDetail, type PaySheetGroup } from '../../shared/teachingPay'

/** ใช้ชื่อเดียวกับสรุปรายสัปดาห์ (พิมพ์ครั้งเดียวจำทั้งสองที่) */
const NAME_KEY = 'weeklySummaryName'
const todayStr = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }
}
const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
const monthLabel = (ym: string) => new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${ym}-01`))
const dayFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const longFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
const baht = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 2 })
const load = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

/** ใบสรุปค่าสอนรายเดือน · กลุ่มละ 1 แผ่น A4 · แถวรายวัน + ช่องลงชื่อ (พิมพ์ / บันทึกเป็น PDF) */
/** กลุ่มที่ไม่คิดค่าเดินทางเลย (ประทีปวิทยา) */
const noTravel = (g: PaySheetGroup) => g.rows.every((r) => r.tripRate === 0)

export default function TeacherPaySheet() {
  const handle = useTeacherErrorHandler()
  const [params, setParams] = useSearchParams()
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? (params.get('month') as string) : todayStr().slice(0, 7)
  const [data, setData] = useState<PayDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(load)

  useEffect(() => {
    const { from, to } = monthRange(month)
    setData(null)
    api<PayDetail>(`/api/teacher/workload/pay-detail?from=${from}&to=${to}`)
      .then(setData)
      .catch((e) => setError(handle(e)))
  }, [month, handle])

  const changeName = (v: string) => {
    setName(v)
    try {
      localStorage.setItem(NAME_KEY, v)
    } catch {
      // ไม่จำก็ได้
    }
  }
  const go = (n: number) => setParams({ month: shiftMonth(month, n) })
  const groups = data ? paySheet(data.lines).filter((g) => g.rows.length > 0) : []

  return (
    <main className="min-h-screen bg-stone-100 print:bg-white text-stone-900">
      <style>{`@page { size: A4; margin: 10mm } @media print { .no-print { display: none !important } }`}</style>
      <div className="no-print sticky top-0 z-10 bg-white border-b border-line px-4 py-3 flex flex-wrap gap-3 items-center">
        <Link to="/teacher/workload" className="text-sm text-stone-500">
          ← ภาระสอน
        </Link>
        <b>ใบสรุปค่าสอน</b>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="เดือนก่อน" className="rounded-lg bg-board-soft text-board px-2.5 py-1 font-bold" onClick={() => go(-1)}>
            ◀
          </button>
          <span className="font-semibold text-sm" data-testid="sheet-month">
            {monthLabel(month)}
          </span>
          <button type="button" aria-label="เดือนถัดไป" className="rounded-lg bg-board-soft text-board px-2.5 py-1 font-bold" onClick={() => go(1)}>
            ▶
          </button>
        </div>
        <label className="text-sm flex items-center gap-1">
          ชื่อผู้สอน
          <input className="border-2 border-line rounded-lg px-2 py-1 w-44" value={name} maxLength={60} onChange={(e) => changeName(e.target.value)} placeholder="ชื่อ-สกุล" />
        </label>
        <button type="button" onClick={() => window.print()} className="rounded-xl bg-board text-white px-4 py-2 font-bold" disabled={!groups.length}>
          <Icon n="printer" /> พิมพ์ / บันทึก PDF
        </button>
        <span className="text-xs text-stone-500 w-full">กลุ่มละ 1 แผ่น · ตอนพิมพ์เลือก “บันทึกเป็น PDF” ได้ · นับเฉพาะวันที่สอนแล้ว (ที่ปิดไม่นับ)</span>
      </div>
      {error && <ErrorBox message={error} />}
      {!data && !error && <Loading />}
      {data && groups.length === 0 && <p className="text-center text-stone-500 py-10">ยังไม่มีคาบสอนใน{monthLabel(month)}</p>}
      <div className="flex flex-col items-center gap-4 py-4 print:block print:p-0">
        {data &&
          groups.map((g, i) => (
            <section
              key={g.key}
              data-testid={`sheet-${g.key}`}
              className="bg-white shadow print:shadow-none flex flex-col text-[12px] leading-snug"
              style={{ width: '190mm', minHeight: '277mm', padding: '8mm', breakAfter: i < groups.length - 1 ? 'page' : 'auto' }}
            >
              <header className="text-center">
                <h1 className="text-lg font-extrabold">{noTravel(g) ? 'ใบสรุปค่าสอน' : 'ใบสรุปค่าสอนและค่าเดินทาง'}</h1>
                <p className="font-semibold">
                  {g.label} · ประจำเดือน{monthLabel(month)}
                </p>
                <p>ผู้สอน {name.trim() || '..............................................'}</p>
                {data.to > data.today && data.from <= data.today && <p className="text-[11px] text-stone-500">ยอดถึงวันที่ {longFmt.format(Date.parse(`${data.today}T00:00:00Z`))}</p>}
              </header>
              <table className="w-full mt-3 border-collapse tabular-nums">
                <thead>
                  <tr className="bg-stone-100">
                    {['ที่', 'วันที่', 'โรงเรียน / ห้อง', 'คาบ', 'ออนไลน์', 'เดินทาง', 'ค่าสอน', 'ค่าเดินทาง', 'รวม (บาท)'].map((h) => (
                      <th key={h} className="border border-stone-400 px-1.5 py-1 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r, n) => (
                    <tr key={`${r.date}-${r.name}`} data-testid="sheet-row">
                      <td className="border border-stone-400 px-1.5 py-0.5 text-center">{n + 1}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5 whitespace-nowrap">{dayFmt.format(Date.parse(`${r.date}T00:00:00Z`))}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5">
                        {r.name}
                        {r.classes.length > 0 && <span className="text-stone-500"> · {r.classes.join(', ')}</span>}
                      </td>
                      <td className="border border-stone-400 px-1.5 py-0.5 text-center">{r.periods || '–'}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5 text-center">{r.onlinePeriods || '–'}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5 text-center">{r.trips || '–'}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5 text-right">{baht(r.teach)}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5 text-right">{baht(r.travel)}</td>
                      <td className="border border-stone-400 px-1.5 py-0.5 text-right font-semibold">{baht(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-stone-100 font-bold" data-testid="sheet-total">
                    <td className="border border-stone-400 px-1.5 py-1 text-center" colSpan={3}>
                      รวม {g.label}
                    </td>
                    <td className="border border-stone-400 px-1.5 py-1 text-center">{g.periods}</td>
                    <td className="border border-stone-400 px-1.5 py-1 text-center">{g.onlinePeriods}</td>
                    <td className="border border-stone-400 px-1.5 py-1 text-center">{g.trips}</td>
                    <td className="border border-stone-400 px-1.5 py-1 text-right">{baht(g.teach)}</td>
                    <td className="border border-stone-400 px-1.5 py-1 text-right">{baht(g.travel)}</td>
                    <td className="border border-stone-400 px-1.5 py-1 text-right">{baht(g.total)}</td>
                  </tr>
                </tfoot>
              </table>
              <p className="mt-2 text-[11px] text-stone-600">
                อัตรา: สอนที่โรงเรียนคาบละ {baht(PERIOD_RATE)} บาท · สอน/ชดออนไลน์คาบละ {baht(ONLINE_RATE)} บาท {noTravel(g) ? '· ไม่คิดค่าเดินทาง' : '(ไม่มีค่าเดินทาง) · ค่าเดินทางคิดตามครั้งที่ไปโรงเรียน'}
              </p>
              <p className="mt-1 font-bold">
                รวมเป็นเงินทั้งสิ้น {baht(g.total)} บาท
              </p>
              <div className="mt-auto pt-10 grid grid-cols-2 gap-8 text-center">
                <div>
                  <p>ลงชื่อ ..............................................</p>
                  <p>({name.trim() || '..............................................'})</p>
                  <p>ผู้สอน</p>
                </div>
                <div>
                  <p>ลงชื่อ ..............................................</p>
                  <p>(..............................................)</p>
                  <p>ผู้ตรวจสอบ</p>
                </div>
              </div>
            </section>
          ))}
      </div>
    </main>
  )
}
