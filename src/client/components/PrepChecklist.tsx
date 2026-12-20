import { useState } from 'react'
import { api } from '../api'
import { parsePrepLines, prepItemsFor, type PrepChecklist as Prep } from '../../shared/prep'
import Icon from './Icon'

/** ติ๊กของวันนั้นจำไว้ในเครื่อง (ไม่ต้องส่งเซิร์ฟเวอร์) */
const tickKey = (date: string, schoolId: string) => `prep.ticks:${date}:${schoolId}`
const readTicks = (k: string): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(k) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** เช็กลิสต์ของที่ต้องเตรียมก่อนไปโรงเรียนนี้ · แก้รายการได้ (ทุกโรงเรียน / เฉพาะที่นี่) */
export default function PrepChecklist({ prep, schoolId, schoolName, date, onSaved, onError }: { prep: Prep; schoolId: string; schoolName: string; date: string; onSaved: (p: Prep) => void; onError: (e: unknown) => void }) {
  const items = prepItemsFor(prep, schoolId)
  const k = tickKey(date, schoolId)
  const [ticks, setTicks] = useState(() => readTicks(k))
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [common, setCommon] = useState('')
  const [mine, setMine] = useState('')
  const [busy, setBusy] = useState(false)
  const done = items.filter((x) => ticks.includes(x)).length

  const toggle = (x: string) => {
    const next = ticks.includes(x) ? ticks.filter((t) => t !== x) : [...ticks, x]
    setTicks(next)
    try {
      localStorage.setItem(k, JSON.stringify(next))
    } catch {
      // ไม่จำก็ได้
    }
  }
  const startEdit = () => {
    setCommon(prep.common.join('\n'))
    setMine((prep.bySchool[schoolId] ?? []).join('\n'))
    setEditing(true)
  }
  async function save() {
    setBusy(true)
    try {
      const body: Prep = { common: parsePrepLines(common), bySchool: { ...prep.bySchool, [schoolId]: parsePrepLines(mine) } }
      onSaved(await api<Prep>('/api/teacher/prep-checklists', { method: 'PUT', body }))
      setEditing(false)
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="w-full" data-testid={`prep-${schoolName}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`rounded-lg px-2.5 py-1 text-xs font-bold ${items.length && done === items.length ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-100 text-stone-700'}`}
      >
        <Icon n="clipboard" /> ของที่ต้องเตรียม {items.length ? `(${done}/${items.length})` : ''}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border-2 border-line bg-white p-2 flex flex-col gap-1">
          {!editing && (
            <>
              {items.length === 0 && <p className="text-xs text-stone-500">ยังไม่มีรายการ — กด "แก้รายการ" เพื่อเพิ่ม เช่น ปากกาไวท์บอร์ด, ใบงาน, เครื่องฉาย</p>}
              {items.map((x) => (
                <label key={x} className={`flex items-center gap-2 text-sm ${ticks.includes(x) ? 'text-stone-400 line-through' : ''}`}>
                  <input type="checkbox" checked={ticks.includes(x)} onChange={() => toggle(x)} />
                  {x}
                </label>
              ))}
              <button type="button" className="self-start text-xs underline text-board" onClick={startEdit}>
                แก้รายการ
              </button>
            </>
          )}
          {editing && (
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold">
                ใช้ทุกโรงเรียน (บรรทัดละ 1 อย่าง)
                <textarea className="block w-full rounded-lg border-2 border-line px-2 py-1 text-sm" rows={3} value={common} onChange={(e) => setCommon(e.target.value)} />
              </label>
              <label className="text-xs font-semibold">
                เฉพาะ {schoolName}
                <textarea className="block w-full rounded-lg border-2 border-line px-2 py-1 text-sm" rows={3} value={mine} onChange={(e) => setMine(e.target.value)} />
              </label>
              <div className="flex gap-2">
                <button type="button" className="rounded-lg bg-board text-white px-3 py-1 text-xs font-bold" disabled={busy} onClick={() => void save()}>
                  บันทึกรายการ
                </button>
                <button type="button" className="rounded-lg bg-stone-100 px-3 py-1 text-xs font-bold" onClick={() => setEditing(false)}>
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
