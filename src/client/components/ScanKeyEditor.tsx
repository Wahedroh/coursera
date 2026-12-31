import { useState } from 'react'
import { api } from '../api'
import { CHOICES, DEFAULT_PARTS } from '../../shared/omr/layout'
import { canBubble, parseKeyText, totalOf, workStep, workValues, type ScanBook, type ScanKey } from '../../shared/scanScore'
import { Button, Card } from '../ui'
import PartsFields, { checkParts, partsToText } from './PartsFields'

type Draft = { mc: string[]; num: { answer: string; tol: string }[]; work: string[]; mcPoints: string; numPoints: string }
const toDraft = (k: ScanKey | null): Draft => ({
  mc: k?.mc ?? [],
  num: k?.num.map((n) => ({ answer: n?.answer ?? '', tol: n?.tol ? String(n.tol) : '' })) ?? [],
  work: k?.work.map(String) ?? [],
  mcPoints: String(k?.mcPoints ?? 1),
  numPoints: String(k?.numPoints ?? 1),
})
const field = 'rounded-lg border-2 border-line bg-white px-2 py-1.5 text-center font-bold'
const listQ = (qs: number[]) => (qs.length > 12 ? `${qs.slice(0, 12).join(', ')} … รวม ${qs.length} ข้อ` : qs.join(', '))

/** ใส่เฉลย: จำนวนข้อต้องตรงกับกระดาษที่พิมพ์ · ข้อที่เว้นไว้ไม่นับคะแนน (เตือนก่อนบันทึก) */
export default function ScanKeyEditor({ book, onSaved, onCancel, handle }: { book: ScanBook; onSaved: () => Promise<void>; onCancel?: () => void; handle: (e: unknown) => string }) {
  const [text, setText] = useState(() => partsToText(book.key?.parts ?? DEFAULT_PARTS))
  const [d, setD] = useState(() => toDraft(book.key))
  const [multi, setMulti] = useState(false)
  const [quick, setQuick] = useState('')
  const [skipOk, setSkipOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = book.sheets.length > 0
  const checked = checkParts(text)
  const parts = 'parts' in checked ? checked.parts : null
  const set = (p: Partial<Draft>) => {
    setD({ ...d, ...p })
    setSkipOk(false)
  }
  const put = <T,>(list: T[], i: number, v: T, empty: T): T[] => Array.from({ length: Math.max(list.length, i + 1) }, (_, k) => (k === i ? v : (list[k] ?? empty)))
  const point = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s.trim()) && Number(s) <= 100 ? Number(s) : null)
  const pasted = parseKeyText(quick)

  // ร่าง → เฉลยที่บันทึกได้ + สิ่งที่ยังไม่ครบ
  const problems: string[] = []
  const skipped: number[] = []
  let key: ScanKey | null = null
  if (parts) {
    const mc = Array.from({ length: parts.mc }, (_, i) => d.mc[i] ?? '')
    mc.forEach((m, i) => !m && skipped.push(i + 1))
    const num = Array.from({ length: parts.num }, (_, i) => {
      const q = parts.mc + i + 1
      const answer = (d.num[i]?.answer ?? '').trim().replace('−', '-')
      const tol = (d.num[i]?.tol ?? '').trim()
      if (!answer) return skipped.push(q), null
      if (!canBubble(answer)) problems.push(`ข้อ ${q}: เฉลยต้องเป็นตัวเลขไม่เกิน 5 ช่อง เช่น -12.5 หรือ 3/4 (ไม่ใส่หน่วย)`)
      if (tol && !/^\d+(\.\d+)?$/.test(tol)) problems.push(`ข้อ ${q}: ช่องคลาดเคลื่อนต้องเป็นตัวเลข`)
      return { answer, ...(Number(tol) > 0 ? { tol: Number(tol) } : {}) }
    })
    const work = Array.from({ length: parts.work }, (_, i) => {
      const q = parts.mc + parts.num + i + 1
      const v = Number((d.work[i] ?? d.work.at(-1) ?? '5').trim() || 0)
      if (!(v >= 0 && v <= 100 && Number.isInteger(v * 2))) problems.push(`ข้อ ${q}: คะแนนเต็มใส่ได้ทีละ 0.5 ไม่เกิน 100`)
      else if (v === 0) skipped.push(q)
      return v
    })
    const [mcPoints, numPoints] = [point(d.mcPoints), point(d.numPoints)]
    if (parts.mc > 0 && !mcPoints) problems.push('ใส่คะแนนต่อข้อของปรนัย')
    if (parts.num > 0 && !numPoints) problems.push('ใส่คะแนนต่อข้อของอัตนัย')
    if (!problems.length) {
      key = { parts, mc, num, work, mcPoints: mcPoints ?? 1, numPoints: numPoints ?? 1 }
      if (totalOf(key) === 0) key = null
    }
  } else if ('problem' in checked) problems.push(checked.problem)
  const total = key && totalOf(key)
  const max = book.item.maxScore

  async function copyFrom(itemId: string) {
    try {
      const k = await api<ScanKey>(`/api/teacher/score-items/${itemId}/scan/key`)
      setText(partsToText(k.parts))
      setD(toDraft(k))
      setSkipOk(false)
      setError(null)
    } catch (e) {
      setError(handle(e))
    }
  }
  async function submit() {
    if (!key) return
    if (skipped.length && !skipOk) return setSkipOk(true)
    setBusy(true)
    try {
      await api(`/api/teacher/score-items/${book.item.id}/scan/key`, { method: 'PUT', body: key })
      await onSaved()
    } catch (e) {
      setError(handle(e))
      setBusy(false)
    }
  }

  return (
    <Card className="p-4 flex flex-col gap-4" data-testid="key-editor">
      <h2 className="text-lg font-bold">เฉลย</h2>
      {book.others.length > 0 && !locked && (
        <label className="text-sm font-semibold">
          ใช้เฉลยจากรายการอื่น
          <select className="w-full rounded-xl border-2 border-line bg-white px-3 py-2 font-normal" value="" onChange={(e) => e.target.value && void copyFrom(e.target.value)}>
            <option value="">— เลือก —</option>
            {book.others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title} · {o.className}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-col gap-1">
        <PartsFields text={text} onChange={(t) => (setText(t), setSkipOk(false))} disabled={locked} />
        <p className="text-xs text-stone-600">{locked ? 'สแกนไปแล้ว จำนวนข้อเปลี่ยนไม่ได้ แต่แก้เฉลยและคะแนนได้ ระบบคิดคะแนนใหม่ให้' : 'ต้องตรงกับกระดาษคำตอบที่พิมพ์'}</p>
      </div>

      {!!parts?.mc && (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">ปรนัย ข้อ 1–{parts.mc}</h3>
            <label className="text-sm">
              ข้อละ <input aria-label="คะแนนต่อข้อปรนัย" inputMode="decimal" className={`${field} w-16`} value={d.mcPoints} onChange={(e) => set({ mcPoints: e.target.value })} /> คะแนน
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="พิมพ์เฉลยรวดเดียว" placeholder="พิมพ์รวดเดียว เช่น ABCDA หรือ กขคงก" className="min-w-0 flex-1 rounded-xl border-2 border-line bg-white px-3 py-2" value={quick} onChange={(e) => setQuick(e.target.value)} />
            <Button type="button" variant="ghost" className="py-2" disabled={!pasted?.length || pasted.length > parts.mc} onClick={() => (set({ mc: Array.from({ length: parts.mc }, (_, i) => pasted![i] ?? d.mc[i] ?? '') }), setQuick(''))}>
              {pasted?.length ? `ใส่ ${pasted.length} ข้อ` : 'ใส่เฉลย'}
            </Button>
          </div>
          {quick && (!pasted || pasted.length > parts.mc) && <p className="text-sm font-semibold text-red-700">{pasted ? `พิมพ์มา ${pasted.length} ข้อ เกิน ${parts.mc} ข้อ` : 'ใช้ได้เฉพาะ A–E, ก–จ หรือ 1–5'}</p>}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> ข้อเดียวถูกได้หลายคำตอบ (เลือกครบ 5 ตัว = ให้คะแนนทุกคน)
          </label>
          <ol className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: parts.mc }, (_, i) => {
              const now = d.mc[i] ?? ''
              return (
                <li key={i} className={`flex items-center gap-1 rounded-lg px-1 ${now ? '' : 'bg-amber-50'}`} role="group" aria-label={`เฉลยข้อ ${i + 1}`}>
                  <b className="w-7 text-right text-sm tabular-nums">{i + 1}</b>
                  {CHOICES.map((c) => {
                    const on = now.includes(c)
                    const next = on ? now.replace(c, '') : multi ? CHOICES.filter((x) => now.includes(x) || x === c).join('') : c
                    return (
                      <button key={c} type="button" aria-pressed={on} className="grid size-11 place-items-center" onClick={() => set({ mc: put(d.mc, i, next, '') })}>
                        <span className={`grid size-9 place-items-center rounded-full border-2 text-sm font-bold ${on ? 'border-board bg-board text-white' : 'border-line bg-white'}`}>{c}</span>
                      </button>
                    )
                  })}
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {!!parts?.num && (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">
              อัตนัย (ฝนตัวเลข) ข้อ {parts.mc + 1}–{parts.mc + parts.num}
            </h3>
            <label className="text-sm">
              ข้อละ <input aria-label="คะแนนต่อข้ออัตนัย" inputMode="decimal" className={`${field} w-16`} value={d.numPoints} onChange={(e) => set({ numPoints: e.target.value })} /> คะแนน
            </label>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: parts.num }, (_, i) => {
              const q = parts.mc + i + 1
              const n = d.num[i] ?? { answer: '', tol: '' }
              const edit = (p: Partial<typeof n>) => set({ num: put(d.num, i, { ...n, ...p }, { answer: '', tol: '' }) })
              return (
                <li key={i} className={`flex items-center gap-2 rounded-lg p-1 text-sm ${n.answer.trim() ? '' : 'bg-amber-50'}`}>
                  <b className="w-7 text-right tabular-nums">{q}</b>
                  <input aria-label={`เฉลยข้อ ${q}`} placeholder="เฉลย" className={`${field} w-24`} maxLength={5} value={n.answer} onChange={(e) => edit({ answer: e.target.value })} />
                  ± <input aria-label={`คลาดเคลื่อนได้ข้อ ${q}`} placeholder="0" inputMode="decimal" className={`${field} w-16`} value={n.tol} onChange={(e) => edit({ tol: e.target.value })} />
                </li>
              )
            })}
          </ol>
          <p className="text-xs text-stone-600">1/2 กับ 0.5 นับว่าถูกเหมือนกัน · ± คือคลาดเคลื่อนได้เท่าไร เว้นว่างได้</p>
        </section>
      )}

      {!!parts?.work && (
        <section className="flex flex-col gap-2">
          <h3 className="font-bold">
            แสดงวิธีทำ ข้อ {parts.mc + parts.num + 1}–{parts.mc + parts.num + parts.work}
          </h3>
          <ol className="flex flex-col gap-2">
            {Array.from({ length: parts.work }, (_, i) => {
              const q = parts.mc + parts.num + i + 1
              const v = d.work[i] ?? d.work.at(-1) ?? '5'
              const full = Number(v)
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                  <b className="w-7 text-right tabular-nums">{q}</b>
                  เต็ม <input aria-label={`คะแนนเต็มข้อ ${q}`} inputMode="decimal" className={`${field} w-16`} value={v} onChange={(e) => set({ work: put(d.work, i, e.target.value, d.work.at(-1) ?? '5') })} />
                  {full > 0 && full <= 100 && Number.isInteger(full * 2) && workStep(full) !== 1 && <span className="text-stone-600">ฝนวง 0–5 ได้ {workValues(full).join(' · ')}</span>}
                </li>
              )
            })}
          </ol>
          <p className="text-xs text-stone-600">ครูตรวจแล้วฝนช่อง “ครูให้” ก่อนสแกน · ข้อที่ยังไม่ได้ฝน ระบบจะถาม ไม่ให้ 0 เอง</p>
        </section>
      )}

      {total !== null && (
        <p className="rounded-xl bg-board-soft p-3 text-sm" data-testid="key-total">
          คะแนนในกระดาษรวม <b>{total}</b> · รายการนี้เต็ม <b>{max}</b>
          {total !== max && ` ระบบเทียบสัดส่วนให้ (${total}/${total} = ${max})`}
        </p>
      )}
      {problems.map((p) => (
        <p key={p} role="alert" className="text-sm font-semibold text-red-700">
          {p}
        </p>
      ))}
      {!problems.length && !key && <p className="text-sm font-semibold text-amber-800">ยังไม่มีเฉลยสักข้อ</p>}
      {key && skipped.length > 0 && <p className="text-sm font-semibold text-amber-800">ยังไม่มีเฉลยข้อ {listQ(skipped)} · ข้อเหล่านี้จะไม่นับคะแนน</p>}
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!key || busy} onClick={() => void submit()}>
          {busy ? 'กำลังบันทึก…' : skipOk && skipped.length ? `ยืนยัน ไม่นับ ${skipped.length} ข้อ` : 'บันทึกเฉลย'}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
      </div>
    </Card>
  )
}
