import { Link } from 'react-router'
import { FLAG_LABEL, analyzeItems, remedialInstructions, weakestItems, type ItemSheet } from '../../shared/item-analysis'

const pct = (x: number) => `${Math.round(x * 100)}%`
const pTone = (p: number) => (p < 0.2 ? 'bg-red-100 text-red-800' : p > 0.8 ? 'bg-sky-100 text-sky-800' : 'bg-stone-100')
const rTone = (r: number) => (r < 0 ? 'bg-red-100 text-red-800' : r < 0.2 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')

/** ผลวิเคราะห์รายข้อ (คำนวณในเครื่อง) · ปุ่มสร้างงานซ่อมเสริมจากข้อที่ผิดบ่อย */
export default function ItemAnalysisCard({ sheet, ids, classId, title }: { sheet: ItemSheet; ids: Set<string> | null; classId: string; title: string }) {
  const rows = ids ? sheet.rows.filter((r) => ids.has(r.zipgradeId)) : sheet.rows
  const a = analyzeItems({ ...sheet, rows })
  const weak = weakestItems(a)
  const flagged = a.items.filter((x) => x.flags.length)
  const remedial = `/teacher/assignments/new?${new URLSearchParams({ classId, title: `ซ่อมเสริม: ${title}`.slice(0, 120), instructions: remedialInstructions(title, weak) })}`
  return (
    <section className="flex flex-col gap-2" data-testid="item-analysis">
      <p className="text-xs text-stone-500">
        {a.n} คน{ids ? ' (เฉพาะห้องนี้)' : ''} · {sheet.questions} ข้อ · p = สัดส่วนคนตอบถูก · r = อำนาจจำแนก (กลุ่มสูง − กลุ่มต่ำ กลุ่มละ {a.groupSize} คน) · เกณฑ์ดี: p 0.20–0.80, r ≥ 0.20
      </p>
      {flagged.length > 0 && (
        <ul className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-xs flex flex-col gap-0.5" data-testid="item-flags">
          {flagged.map((x) => (
            <li key={x.q}>
              <b>ข้อ {x.q}</b>: {x.flags.map((f) => (f === 'unused' ? `${FLAG_LABEL[f]} (${x.unused.join(', ')})` : FLAG_LABEL[f])).join(' · ')}
            </li>
          ))}
        </ul>
      )}
      <div className="overflow-x-auto">
        <table className="text-xs tabular-nums border-collapse min-w-full">
          <thead>
            <tr className="text-stone-500">
              <th className="px-1.5 py-1 text-left">ข้อ</th>
              <th className="px-1.5 py-1">เฉลย</th>
              <th className="px-1.5 py-1">p</th>
              <th className="px-1.5 py-1">r</th>
              {a.options.map((o) => (
                <th key={o} className="px-1.5 py-1">
                  {o}
                </th>
              ))}
              <th className="px-1.5 py-1">ไม่ตอบ</th>
            </tr>
          </thead>
          <tbody>
            {a.items.map((x) => (
              <tr key={x.q} className="border-t border-stone-100" data-testid="item-row">
                <td className="px-1.5 py-1 font-bold">{x.q}</td>
                <td className="px-1.5 py-1 text-center font-bold">{x.key || '–'}</td>
                <td className="px-1.5 py-1 text-center">
                  <span className={`rounded px-1 ${pTone(x.p)}`}>{x.p.toFixed(2)}</span>
                </td>
                <td className="px-1.5 py-1 text-center">
                  <span className={`rounded px-1 ${rTone(x.r)}`}>{x.r.toFixed(2)}</span>
                </td>
                {a.options.map((o) => {
                  const k = x.choices[o] ?? 0
                  const isKey = x.key.includes(o)
                  return (
                    <td key={o} className={`px-1.5 py-1 text-center ${isKey ? 'font-extrabold text-emerald-700' : o === x.topWrong ? 'text-red-700 font-semibold' : k ? '' : 'text-stone-300'}`}>
                      {k}
                    </td>
                  )
                })}
                <td className="px-1.5 py-1 text-center text-stone-500">{x.choices[''] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {weak.length > 0 ? (
        <div className="rounded-xl bg-board-soft p-2 text-sm flex flex-wrap items-center gap-2">
          <span>
            ผิดบ่อย: {weak.map((x) => `ข้อ ${x.q} (${pct(x.p)})`).join(', ')}
          </span>
          <Link to={remedial} className="ml-auto rounded-lg bg-board text-white px-3 py-1 font-bold" data-testid="remedial-link">
            สร้างงานซ่อมเสริม
          </Link>
        </div>
      ) : (
        <p className="text-sm text-stone-500">ไม่มีข้อที่ตอบถูกต่ำกว่าครึ่ง</p>
      )}
    </section>
  )
}
