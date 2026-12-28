import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { COMPANION_RATE, visitId, type Companion, type CompanionDay as Day } from '../../shared/companions'
import { Button, Loading } from '../ui'

const baht = (n: number) => n.toLocaleString('th-TH')

/** วันนี้ใครไปด้วย: แตะชื่อครู = ไปด้วยทุกที่ · แตะสถานที่เพื่อเอาออก/เพิ่ม */
export default function CompanionDay({ date, refresh = 0, onChanged, onError }: { date: string; refresh?: number; onChanged?: () => void; onError: (e: unknown) => void }) {
  const [day, setDay] = useState<Day | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  // เปลี่ยนวันเร็ว ๆ: คำตอบของวันก่อนที่มาช้าไม่ทับ
  const latest = useRef(date)
  latest.current = date
  const load = useCallback(
    () =>
      api<Day>(`/api/teacher/companions/day?date=${date}`)
        .then((d) => void (d.date === latest.current && setDay(d)))
        .catch(onError),
    [date, onError],
  )
  useEffect(() => void load(), [load, refresh])
  if (!day || day.date !== date) return <Loading />

  const { places } = day
  const goingTo = (c: Companion) => day.trips.filter((t) => t.companionId === c.id)
  async function save(c: Companion, ids: string[]) {
    setBusy(true)
    try {
      const d = await api<Day>('/api/teacher/companions/day', {
        method: 'PUT',
        body: { companionId: c.id, date, places: places.filter((p) => ids.includes(visitId(p))).map(({ key, visit }) => ({ key, visit })) },
      })
      if (d.date === latest.current) setDay(d)
      onChanged?.()
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }
  /** กดชื่อ: เลือกทุกที่ที่คิดค่าเดินทาง (ถ้าไม่มีเลย = ทุกที่) */
  const suggested = () => (places.some((p) => p.suggested) ? places.filter((p) => p.suggested) : places).map(visitId)
  const chip = (on: boolean) => `min-h-11 rounded-full border-2 px-4 py-1.5 text-sm font-bold disabled:opacity-60 ${on ? 'border-board bg-board-soft text-board' : 'border-line bg-white text-stone-600'}`

  return (
    <div className="flex flex-col gap-3" data-testid="companion-day">
      {!places.length ? (
        <p className="text-sm text-stone-500">
          วันที่เลือกไม่มีโรงเรียนหรือนัดในตาราง ถ้าเดินทางไปที่อื่น เพิ่มเป็นนัดที่{' '}
          <Link to="/teacher/route" className="underline text-board">
            หน้าเส้นทาง
          </Link>{' '}
          ก่อน
        </p>
      ) : (
        <>
          {day.companions.length > 0 && <p className="text-sm text-stone-600">แตะชื่อครูที่ไปด้วย</p>}
          <ul className="flex flex-col gap-2">
            {day.companions.map((c) => {
              const mine = goingTo(c)
              const ids = mine.map(visitId)
              const sum = mine.reduce((n, t) => n + t.amount, 0)
              return (
                <li key={c.id} className={mine.length ? 'rounded-2xl border-2 border-board p-3' : ''}>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" aria-pressed={mine.length > 0} disabled={busy} className={chip(mine.length > 0)} onClick={() => void save(c, mine.length ? [] : suggested())}>
                      {mine.length ? '✓ ' : ''}
                      {c.name}
                    </button>
                    {mine.length > 0 && (
                      <b className="ml-auto text-sm tabular-nums">
                        {mine.length} ครั้ง · {baht(sum)} บาท
                      </b>
                    )}
                  </div>
                  {mine.length > 0 && (places.length > 1 || places.some((p) => !ids.includes(visitId(p)))) && (
                    <div className="mt-2 flex flex-col">
                      {places.map((p) => {
                        const id = visitId(p)
                        const on = ids.includes(id)
                        return (
                          <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 px-1 text-sm">
                            <input type="checkbox" className="h-5 w-5 shrink-0" aria-label={`${c.name} ไป ${p.name}${p.visit > 1 ? ` ครั้งที่ ${p.visit}` : ''}`} checked={on} disabled={busy} onChange={() => void save(c, on ? ids.filter((x) => x !== id) : [...ids, id])} />
                            <span className="min-w-0 break-words">
                              {p.start && <span className="tabular-nums text-stone-500">{p.start} </span>}
                              {p.name}
                              {p.visit > 1 ? ` (ครั้งที่ ${p.visit})` : ''}
                              {!p.start && <span className="block text-xs text-stone-500">ไม่อยู่ในตารางของวันนี้แล้ว</span>}
                              {p.start && !p.suggested && <span className="block text-xs text-stone-500">ปกติไม่คิดค่าเดินทาง</span>}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {adding || !day.companions.length ? (
        <CompanionForm
          onCancel={day.companions.length ? () => setAdding(false) : undefined}
          onDone={() => {
            setAdding(false)
            void load()
            onChanged?.()
          }}
          onError={onError}
        />
      ) : (
        <button type="button" className="self-start rounded-xl border-2 border-line bg-white px-3 py-2 text-sm font-bold" onClick={() => setAdding(true)}>
          + เพิ่มชื่อครู
        </button>
      )}
    </div>
  )
}

export function CompanionForm({ companion, onCancel, onDone, onError }: { companion?: Companion; onCancel?: () => void; onDone: () => void; onError: (e: unknown) => void }) {
  const [name, setName] = useState(companion?.name ?? '')
  const [rate, setRate] = useState(String(companion?.rate ?? COMPANION_RATE))
  const [busy, setBusy] = useState(false)
  const valid = name.trim() !== '' && /^\d{1,5}$/.test(rate) && Number(rate) <= 10_000
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { name, rate: Number(rate) }
      if (companion) await api(`/api/teacher/companions/${companion.id}`, { method: 'PUT', body })
      else await api('/api/teacher/companions', { body })
      onDone()
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }
  const input = 'mt-1 block w-full rounded-xl border-2 border-line bg-white px-3 py-2 text-base font-normal'
  return (
    <form onSubmit={save} className="flex flex-col gap-2 rounded-2xl border-2 border-line p-3" data-testid="companion-form">
      <div className="flex flex-wrap gap-2">
        <label className="min-w-40 flex-1 text-sm font-semibold">
          ชื่อครู
          <input className={input} value={name} maxLength={60} placeholder="เช่น ครูอาซีซะห์" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="w-40 text-sm font-semibold">
          บาท ต่อที่ ต่อครั้ง
          <input className={input} inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.trim())} />
        </label>
      </div>
      {companion && <p className="text-xs text-stone-500">ราคาใหม่ใช้กับครั้งที่บันทึกหลังจากนี้ ของเดิมไม่เปลี่ยน</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !valid}>
          {companion ? 'บันทึก' : 'เพิ่มครู'}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
      </div>
    </form>
  )
}
