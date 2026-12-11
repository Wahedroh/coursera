import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

type Data = { url: string; clients: { id: string; clientName: string; createdAt: number }[] }
const when = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })

/** เชื่อมต่อ Claude (Duet / แอป Claude) ให้อ่านงานครูแบบตัวเลขรวม อ่านอย่างเดียว */
export default function TeacherConnectors() {
  const handle = useTeacherErrorHandler()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api<Data>('/api/teacher/connectors').then(setData).catch((e) => setError(handle(e)))
  }, [handle])
  useEffect(load, [load])

  async function copy() {
    if (!data) return
    try {
      await navigator.clipboard.writeText(data.url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('คัดลอกไม่ได้ กรุณาเลือกข้อความแล้วคัดลอกเอง')
    }
  }

  async function revokeAll() {
    if (!window.confirm('ตัดการเชื่อมต่อ Claude ทั้งหมด? Claude จะอ่านข้อมูลไม่ได้จนกว่าครูจะเชื่อมต่อใหม่')) return
    setBusy(true)
    try {
      await api('/api/teacher/connectors', { method: 'DELETE' })
      load()
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <TeacherLayout>{error ? <ErrorBox message={error} /> : <Loading />}</TeacherLayout>
  return (
    <TeacherLayout>
      <h1 className="text-2xl font-extrabold">เชื่อมต่อ Claude</h1>
      <ErrorBox message={error} />
      <Card className="p-4 flex flex-col gap-3">
        <p className="text-sm">ให้ Claude (เช่น Claude Duet) ช่วยดูงานของครู: ตารางสอน งานที่สั่ง ใครส่งแล้วกี่คน คำขอที่รอ แล้วช่วยวางแผนหรือสรุปให้</p>
        <ol className="list-decimal pl-5 text-sm flex flex-col gap-1">
          <li>ใน Claude เปิด ตั้งค่า → Connectors → เพิ่ม custom connector</li>
          <li>วางลิงก์ด้านล่าง แล้วกดเชื่อมต่อ</li>
          <li>หน้าขออนุญาตของผู้ช่วยครูจะเปิดขึ้น ใส่รหัสผ่านครูแล้วกด "อนุญาต"</li>
        </ol>
        <div className="flex gap-2 items-center">
          <input readOnly aria-label="ลิงก์ connector" value={data.url} onFocus={(e) => e.currentTarget.select()} className="flex-1 min-w-0 border-2 border-line rounded-xl px-3 py-2 font-mono text-sm bg-stone-50" />
          <Button type="button" onClick={copy}>
            {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
          </Button>
        </div>
      </Card>
      <Card className="p-4 flex flex-col gap-2">
        <h2 className="font-bold">Claude เห็นอะไรบ้าง</h2>
        <ul className="text-sm flex flex-col gap-1">
          <li className="text-board">✓ ห้องเรียน ตารางสอน คาบ วันสอบ กิจกรรม สิ่งที่ต้องทำ</li>
          <li className="text-board">✓ งานที่สั่ง และจำนวนคน ส่งแล้ว / ยังไม่ส่ง / ตรวจแล้ว · จำนวนคนขาดเรียน</li>
          <li className="text-board">✓ จำนวนคำขอสอบย้อนหลัง ใบลา รายงานแชท และการแจ้งเตือน</li>
          <li className="text-red-700">✗ ชื่อนักเรียน ชื่อเล่น รหัส คะแนนรายคน ข้อความแชท รูปภาพ</li>
          <li className="text-red-700">✗ แก้ไข ลบ หรือสั่งงานใด ๆ (อ่านอย่างเดียว)</li>
        </ul>
        <p className="text-xs text-stone-500">เปลี่ยนรหัสผ่านครูเมื่อไร การเชื่อมต่อเดิมจะใช้ไม่ได้ทันที</p>
      </Card>
      <Card className="p-4 flex flex-col gap-3" data-testid="connector-list">
        <h2 className="font-bold">ที่เชื่อมต่ออยู่</h2>
        {data.clients.length === 0 ? (
          <p className="text-sm text-stone-500">ยังไม่มี</p>
        ) : (
          <ul className="text-sm flex flex-col gap-1">
            {data.clients.map((c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span className="font-semibold break-all">{c.clientName}</span>
                <span className="text-stone-500 shrink-0">{when.format(c.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        {data.clients.length > 0 && (
          <Button type="button" variant="danger" className="self-start" disabled={busy} onClick={revokeAll}>
            ตัดการเชื่อมต่อทั้งหมด
          </Button>
        )}
      </Card>
    </TeacherLayout>
  )
}
