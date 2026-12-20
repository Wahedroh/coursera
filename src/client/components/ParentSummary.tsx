import { useState } from 'react'
import { parentSummaryText } from '../../shared/parentSummary'
import type { StudentProfile } from '../../shared/studentProfile'
import { Card } from '../ui'
import Icon from './Icon'

const NAME_KEY = 'parentSummaryName'
const load = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? localStorage.getItem('weeklySummaryName') ?? ''
  } catch {
    return ''
  }
}

/** สรุปถึงผู้ปกครอง: สร้างข้อความ แก้ได้ แล้วคัดลอกไปส่งเอง (ไม่ส่งอัตโนมัติ) */
export default function ParentSummary({ p }: { p: StudentProfile }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(load)
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const start = () => {
    setText(parentSummaryText(p, name ? `ครู${name.replace(/^ครู/, '')}` : ''))
    setOpen(true)
  }
  const changeName = (v: string) => {
    setName(v)
    setText(parentSummaryText(p, v ? `ครู${v.replace(/^ครู/, '')}` : ''))
    try {
      localStorage.setItem(NAME_KEY, v)
    } catch {
      // ไม่จำก็ได้
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  if (!open)
    return (
      <button type="button" onClick={start} className="self-start rounded-2xl border-2 border-line bg-white px-4 py-2 font-bold">
        <Icon n="megaphone" /> สรุปถึงผู้ปกครอง
      </button>
    )
  return (
    <Card className="p-4 flex flex-col gap-2" data-testid="parent-summary">
      <div className="flex items-center gap-2">
        <h2 className="font-bold mr-auto">
          <Icon n="megaphone" /> สรุปถึงผู้ปกครอง
        </h2>
        <button type="button" className="text-sm text-stone-500" onClick={() => setOpen(false)}>
          ปิด
        </button>
      </div>
      <p className="text-xs text-stone-500">แก้ข้อความได้ก่อนคัดลอก · ระบบไม่ส่งให้ใครเอง ครูคัดลอกไปวางใน LINE/ข้อความเอง</p>
      <label className="text-xs font-semibold text-stone-600">
        ลงชื่อครู
        <input className="block w-full max-w-xs rounded-lg border-2 border-line bg-white px-2 py-1 text-sm" value={name} maxLength={60} onChange={(e) => changeName(e.target.value)} placeholder="เช่น วาเฮด" />
      </label>
      <textarea aria-label="ข้อความถึงผู้ปกครอง" className="w-full rounded-xl border-2 border-line bg-white p-2 text-sm leading-relaxed" rows={14} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" onClick={() => void copy()} className="self-start rounded-xl bg-board text-white px-4 py-2 font-bold">
        {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกข้อความ'}
      </button>
    </Card>
  )
}
