import { forwardRef } from 'react'
import { attendanceSummary, durationText, evidenceKinds, evidenceLabel, type MakeupReportItem } from '../../shared/makeupReport'
import { CLOSURE_LABEL } from '../../shared/workload'

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('th-TH', { ...o, timeZone: 'UTC' })
  return (d: string) => f.format(Date.parse(d))
}
const long = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const short = fmt({ weekday: 'short', day: 'numeric', month: 'short' })
// ชื่อห้องยาวขึ้นสองบรรทัดได้ ก็ยังพอดีหน้า
const ROWS = 14
const page = 'flex flex-col bg-white p-[48px] text-[14px] leading-normal text-stone-900'
const size = { width: 794, height: 1123 }
const th = 'border border-stone-400 bg-stone-100 px-2 py-1.5 text-left font-bold'
const td = 'border border-stone-400 px-2 py-1.5 align-top'
const mode = (m: MakeupReportItem) => (m.mode === 'online' ? 'ออนไลน์' : 'ออนไซต์')

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <tr>
      <th className={`${th} w-[150px]`}>{label}</th>
      <td className={td}>{children}</td>
    </tr>
  )
}

/** หนึ่งคาบต่อหนึ่งหน้า: รายละเอียด · มา/ลา/ขาด · รูปหลักฐาน */
function DetailPage({ m, teacher }: { m: MakeupReportItem; teacher: string }) {
  const a = m.attendance && attendanceSummary(m.attendance)
  const links = m.mode === 'onsite' ? m.videoUrls : m.meetUrl ? [m.meetUrl] : []
  return (
    <section data-page className={page} style={size}>
      <header className="border-b-[3px] border-stone-800 pb-3">
        <h1 className="text-[24px] font-extrabold">รายงานการสอนชดเชย ({mode(m)})</h1>
        <p className="text-[16px]">{m.className}</p>
        {teacher && <p>ผู้สอน {teacher}</p>}
      </header>
      <table className="mt-4 w-full border-collapse">
        <tbody>
          <Row label="ชดของวันที่ขาด">
            {m.missed ? (
              <>
                <b>{long(m.missed.date)}</b> ({m.missed.note || CLOSURE_LABEL[m.missed.reason]})
              </>
            ) : m.forDate ? (
              long(m.forDate)
            ) : (
              'ไม่ได้ระบุ'
            )}
          </Row>
          <Row label="วันที่สอนชด">
            <b>{long(m.date)}</b> เวลา {m.start}–{m.end} น. (รวม {durationText(m.start, m.end)})
          </Row>
          <Row label="จำนวนคาบ">
            ครั้งนี้ {m.periods} คาบ
            {m.missed && ` จากที่ขาด ${m.missed.closed} คาบ (${m.missed.madeUp >= m.missed.closed ? 'ชดครบแล้ว' : `ยังเหลือ ${m.missed.closed - m.missed.madeUp} คาบ`})`}
          </Row>
          <Row label={m.mode === 'online' ? 'ลิงก์ Google Meet' : 'คลิปการสอน (YouTube)'}>
            {links.length
              ? links.map((u, i) => (
                  <div key={u}>
                    {links.length > 1 && `${i + 1}. `}
                    <span data-href={u} className="break-all text-blue-700 underline">
                      {u}
                    </span>
                  </div>
                ))
              : 'ยังไม่ได้ใส่'}
          </Row>
          {m.note && <Row label="หมายเหตุ">{m.note}</Row>}
        </tbody>
      </table>
      <div className="mt-4 grid grid-cols-4 border border-stone-400 text-center">
        {a ? (
          (
            [
              ['นักเรียนทั้งหมด', a.total, ''],
              ['มาเรียน', a.came, m.attendance!.late ? `สาย ${m.attendance!.late}` : ''],
              ['ลา', a.leave, m.attendance!.sick ? `ป่วย ${m.attendance!.sick}` : ''],
              ['ขาด', a.absent, ''],
            ] as const
          ).map(([label, n, extra], i) => (
            <div key={label} className={`py-2 ${i ? 'border-l border-stone-400' : ''}`}>
              <p>{label}</p>
              <p className="text-[24px] font-extrabold leading-tight">{n} คน</p>
              <p className="min-h-[20px] text-[13px] text-stone-600">{extra && `(${extra} คน)`}</p>
            </div>
          ))
        ) : (
          <p className="col-span-4 py-3 text-stone-600">ยังไม่ได้เช็กชื่อในวันที่สอนชด</p>
        )}
      </div>
      <h2 className="mt-5 text-[17px] font-extrabold">หลักฐานการสอน</h2>
      <div className="mt-2 grid min-h-0 flex-1 grid-cols-2 gap-3" style={{ gridAutoRows: 'minmax(0, 1fr)' }}>
        {evidenceKinds(m.mode).map((k) => (
          <figure key={k} className={`flex min-h-0 flex-col border border-stone-400 p-2 ${k === 'chat' ? 'col-span-2' : ''}`}>
            <figcaption className="pb-1.5 text-[13px] font-semibold">{evidenceLabel(k, m.mode)}</figcaption>
            {m.evidence[k] ? <div data-photo={m.evidence[k]} className="min-h-0 flex-1" /> : <div className="flex min-h-0 flex-1 items-center justify-center bg-stone-100 text-stone-500">ยังไม่มีรูป</div>}
          </figure>
        ))}
      </div>
    </section>
  )
}

/** หน้าเอกสาร A4 สำหรับทำ PDF: หลายคาบมีตารางรวมนำหน้า แล้วตามด้วยรายละเอียดคาบละหน้า */
const MakeupSheets = forwardRef<HTMLDivElement, { items: MakeupReportItem[]; title?: string; teacher: string }>(function MakeupSheets({ items, title, teacher }, ref) {
  const chunks = title ? Array.from({ length: Math.ceil(items.length / ROWS) }, (_, i) => items.slice(i * ROWS, (i + 1) * ROWS)) : []
  const sum = (xs: MakeupReportItem[]) => xs.reduce((n, m) => n + m.periods, 0)
  const online = items.filter((m) => m.mode === 'online')
  return (
    <div ref={ref} style={{ width: size.width }}>
      {chunks.map((rows, i) => (
        <section key={i} data-page className={page} style={size}>
          <header className="border-b-[3px] border-stone-800 pb-3">
            <h1 className="text-[24px] font-extrabold">สรุปการสอนชดเชยรายสัปดาห์</h1>
            <p className="text-[16px] font-semibold">{title}</p>
            {teacher && <p>ผู้สอน {teacher}</p>}
            <p>
              สอนชด {items.length} ครั้ง รวม {sum(items)} คาบ (ออนไลน์ {sum(online)} คาบ, ออนไซต์ {sum(items) - sum(online)} คาบ)
            </p>
          </header>
          <table className="mt-4 w-full border-collapse text-[13px]">
            <thead>
              <tr>
                {['ห้อง', 'ชดของวันที่', 'วันที่สอนชด', 'แบบ', 'คาบ', 'มา', 'ลา', 'ขาด'].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const a = m.attendance && attendanceSummary(m.attendance)
                const d = m.missed?.date ?? m.forDate
                return (
                  <tr key={m.id}>
                    <td className={td}>{m.className}</td>
                    <td className={`${td} whitespace-nowrap`}>{d ? short(d) : '-'}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {short(m.date)} {m.start}–{m.end}
                    </td>
                    <td className={td}>{mode(m)}</td>
                    <td className={`${td} text-center`}>{m.missed ? `${m.periods}/${m.missed.closed}` : m.periods}</td>
                    {[a?.came, a?.leave, a?.absent].map((n, j) => (
                      <td key={j} className={`${td} text-center`}>
                        {n ?? '-'}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[12px] text-stone-600">คาบ = ที่ชดครั้งนี้/ที่ขาดของวันนั้น ช่อง “-” คือยังไม่ได้เช็กชื่อ รายละเอียดและรูปหลักฐานอยู่หน้าถัดไป คาบละหนึ่งหน้า</p>
        </section>
      ))}
      {items.map((m) => (
        <DetailPage key={m.id} m={m} teacher={teacher} />
      ))}
    </div>
  )
})
export default MakeupSheets
