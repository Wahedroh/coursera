import { useState } from 'react'
import { Link } from 'react-router'
import Icon from '../components/Icon'
import SheetCrop from '../components/SheetCrop'
import { Button, Card, Chip } from '../ui'
import TeacherLayout from './TeacherLayout'
import { loadTrial, saveTrial, tally, type Row, type TrialResult } from '../lib/scanTrial'
import { layoutOf } from '../../shared/omr/layout'
import { itemName, trialParts, TRIAL_SHEETS } from '../../shared/omr/trial'

const got = (r: Row) => (r.item.value ? r.item.value.replace('-', '−') : 'ไม่ได้ฝน')

function summary(list: TrialResult[]): string {
  const t = tally(list)
  const lines = [`ผลทดลองสแกน ${list.length}/${TRIAL_SHEETS} แผ่น · ${t.total} จุด`, `อ่านถูกเอง ${t.right} · ถามครู ${t.ask} · อ่านผิดโดยไม่เตือน ${t.wrong}`]
  for (const s of list) for (const r of s.rows) if (r.verdict !== 'right' && !r.skip) lines.push(`แผ่น ${s.sheet} ${itemName(r.item)}: ให้ฝน "${r.want}" ระบบอ่าน "${got(r)}" (${r.verdict === 'ask' ? 'ถามครู' : 'อ่านผิด'})`)
  return lines.join('\n')
}

/** ทดลองสแกนกระดาษคำตอบ: พิมพ์ → ฝนตามใบโจทย์ → สแกน → ดูว่าอ่านถูกกี่จุด (ไม่แตะคะแนนจริง) */
export default function TeacherScanLab() {
  const [list, setList] = useState(loadTrial)
  const [open, setOpen] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [clearing, setClearing] = useState(false)
  const t = tally(list)
  const update = (next: TrialResult[]) => {
    setList(next)
    saveTrial(next)
  }
  const toggle = (sheet: number, q: string) => update(list.map((s) => (s.sheet === sheet ? { ...s, rows: s.rows.map((r) => (itemName(r.item) === q ? { ...r, skip: !r.skip } : r)) } : s)))

  return (
    <TeacherLayout>
      <h1 className="text-xl font-extrabold">ทดลองสแกนกระดาษคำตอบ</h1>
      <Card className="p-4">
        <p className="text-sm text-stone-600">วัดว่าระบบอ่านแม่นแค่ไหนก่อนใช้สอบจริง · ผลเก็บในเครื่องนี้เท่านั้น ไม่ลงสมุดคะแนน</p>
        <ol className="mt-3 flex flex-col gap-3">
          <li className="flex gap-3">
            <b className="text-board">1</b>
            <div>
              <b>พิมพ์ชุดทดลอง</b>
              <p className="text-sm text-stone-600">กระดาษคำตอบ 10 แผ่น (แบบผสม 4 · ปรนัยล้วน 2 · อัตนัยล้วน 2 · แสดงวิธีทำล้วน 2) และใบโจทย์ที่บอกว่าแต่ละแผ่นให้ฝนอะไร</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <Link to="/teacher/scan-lab/print" className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold">
                  <Icon n="printer" /> กระดาษคำตอบ
                </Link>
                <Link to="/teacher/scan-lab/print?show=tasks" className="rounded-xl bg-board-soft text-board px-3 py-2 text-sm font-bold">
                  <Icon n="printer" /> ใบโจทย์ให้ฝน
                </Link>
              </div>
            </div>
          </li>
          <li className="flex gap-3">
            <b className="text-board">2</b>
            <div>
              <b>ฝนตามใบโจทย์</b>
              <p className="text-sm text-stone-600">ให้หลายคนช่วยฝนยิ่งดี จะได้ลายมือหลายแบบ ทั้งมือหนัก มือเบา ดินสอ และปากกา</p>
            </div>
          </li>
          <li className="flex gap-3">
            <b className="text-board">3</b>
            <div>
              <b>เปิดหน้านี้บนมือถือแล้วสแกน</b>
              <p className="text-sm text-stone-600">ให้เห็นสี่เหลี่ยมดำครบ 4 มุม ระบบจับภาพเอง</p>
              <Link to="/teacher/scan-lab/scan" className="mt-2 inline-block rounded-xl bg-board text-white px-4 py-2.5 font-bold">
                <Icon n="camera" /> เริ่มสแกน
              </Link>
            </div>
          </li>
        </ol>
      </Card>

      {list.length > 0 && (
        <>
          <Card className="p-4" data-testid="trial-summary">
            <h2 className="font-bold">
              ผลรวม {list.length}/{TRIAL_SHEETS} แผ่น · {t.total} จุด
            </h2>
            <div className="grid grid-cols-3 gap-2 mt-3 text-center">
              <div className="rounded-xl bg-green-50 text-green-900 p-3">
                <b className="text-2xl block tabular-nums">{t.right}</b>
                <span className="text-xs">อ่านถูกเอง</span>
              </div>
              <div className="rounded-xl bg-amber-50 text-amber-900 p-3">
                <b className="text-2xl block tabular-nums">{t.ask}</b>
                <span className="text-xs">ไม่แน่ใจ ถามครู</span>
              </div>
              <div className="rounded-xl bg-red-50 text-red-900 p-3">
                <b className="text-2xl block tabular-nums">{t.wrong}</b>
                <span className="text-xs">อ่านผิดโดยไม่เตือน</span>
              </div>
            </div>
            <p className="text-sm text-stone-600 mt-3">ช่องแดงต้องเป็น 0 จึงจะไว้ใจให้ลงคะแนนเองได้ · ถ้าไม่เป็น 0 ให้เปิดดูก่อนว่าคนฝนผิดเองหรือระบบอ่านผิด</p>
            <div className="flex flex-wrap gap-2 mt-3">
              <Button
                onClick={() =>
                  void navigator.clipboard.writeText(summary(list)).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกผลทดลอง'}
              </Button>
              {clearing ? (
                <>
                  <Button
                    variant="danger"
                    onClick={() => {
                      update([])
                      setClearing(false)
                    }}
                  >
                    ลบผลทั้งหมดในเครื่องนี้
                  </Button>
                  <Button variant="ghost" onClick={() => setClearing(false)}>
                    ไม่ลบ
                  </Button>
                </>
              ) : (
                <Button variant="ghost" onClick={() => setClearing(true)}>
                  เริ่มใหม่
                </Button>
              )}
            </div>
          </Card>
          {list.map((s) => {
            const n = tally([s])
            const groups = layoutOf(trialParts(s.sheet))!.groups
            const look = s.rows.filter((r) => r.verdict !== 'right')
            return (
              <Card key={s.sheet} className="p-4" data-testid={`trial-sheet-${s.sheet}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <b>แผ่นทดลองที่ {s.sheet}</b>
                  <Chip tone="green">ถูกเอง {n.right}</Chip>
                  {n.ask > 0 && <Chip tone="amber">ถามครู {n.ask}</Chip>}
                  {n.wrong > 0 && <Chip tone="red">อ่านผิด {n.wrong}</Chip>}
                  {s.image && (
                    <button type="button" className="ml-auto text-sm font-bold text-board" onClick={() => setOpen(open === s.sheet ? null : s.sheet)}>
                      {open === s.sheet ? 'ซ่อนภาพ' : 'ดูทั้งแผ่น'}
                    </button>
                  )}
                </div>
                {open === s.sheet && s.image && <img src={s.image} alt={`ภาพแผ่นทดลองที่ ${s.sheet}`} className="mt-3 w-full rounded-lg border border-line" />}
                {look.map((r) => (
                  <div key={itemName(r.item)} className={`mt-3 pt-3 border-t border-line flex flex-wrap gap-3 items-start ${r.skip ? 'opacity-50' : ''}`}>
                    {s.image && <SheetCrop image={s.image} groups={r.item.groups.map((i) => groups[i])} alt={`ภาพ${itemName(r.item)}`} />}
                    <div className="text-sm min-w-40 flex-1">
                      <p>
                        <b>{itemName(r.item)}</b> · {r.verdict === 'ask' ? <span className="text-amber-800 font-semibold">ระบบไม่แน่ใจ ถามครู</span> : <span className="text-red-700 font-semibold">อ่านไม่ตรงใบโจทย์</span>}
                      </p>
                      <p>ใบโจทย์: {r.want.replace('-', '−')}</p>
                      <p>ระบบอ่าน: {got(r)}</p>
                      <button type="button" className="mt-1 font-bold text-board underline" onClick={() => toggle(s.sheet, itemName(r.item))}>
                        {r.skip ? 'นับข้อนี้ตามเดิม' : 'คนฝนผิดเอง ไม่นับข้อนี้'}
                      </button>
                    </div>
                  </div>
                ))}
              </Card>
            )
          })}
        </>
      )}
    </TeacherLayout>
  )
}
