import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'

type Status = { active: boolean; createdAt: number | null }
type Created = { url: string; webcal: string }
const when = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })

/** ลิงก์ปฏิทินส่วนตัวของครู: ให้ Apple Calendar (Mac/iPhone/iPad) หรือ Google Calendar ติดตามตารางสอน */
export default function TeacherCalendarFeed() {
  const handle = useTeacherErrorHandler()
  const [status, setStatus] = useState<Status | null>(null)
  const [created, setCreated] = useState<Created | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api<Status>('/api/teacher/calendar-feed').then(setStatus).catch((e) => setError(handle(e)))
  }, [handle])
  useEffect(load, [load])

  async function create() {
    if (status?.active && !window.confirm('สร้างลิงก์ใหม่? ลิงก์เดิมจะใช้ไม่ได้ทันที ต้องเพิ่มปฏิทินในเครื่องใหม่ด้วยลิงก์ใหม่')) return
    setBusy(true)
    setError(null)
    try {
      setCreated(await api<Created>('/api/teacher/calendar-feed', { method: 'POST', body: {} }))
      load()
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(false)
    }
  }

  async function revoke() {
    if (!window.confirm('ปิดลิงก์ปฏิทิน? ปฏิทินในทุกเครื่องจะหยุดอัปเดต')) return
    setBusy(true)
    try {
      await api('/api/teacher/calendar-feed', { method: 'DELETE' })
      setCreated(null)
      load()
    } catch (e) {
      setError(handle(e))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created.url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('คัดลอกไม่ได้ กรุณาเลือกข้อความแล้วคัดลอกเอง')
    }
  }

  if (!status) return <TeacherLayout>{error ? <ErrorBox message={error} /> : <Loading />}</TeacherLayout>
  return (
    <TeacherLayout>
      <h1 className="text-2xl font-extrabold">ลิงก์ปฏิทิน</h1>
      <ErrorBox message={error} />
      <Card className="p-4 flex flex-col gap-2">
        <p className="text-sm">
          ให้แอปปฏิทินบน Mac, iPhone, iPad (หรือ Google Calendar) แสดงงานของครู แล้วใช้วิดเจ็ตปฏิทินของเครื่องดูคาบถัดไปได้ทันที
        </p>
        <ul className="text-sm flex flex-col gap-1">
          <li className="text-board">✓ คาบสอนแต่ละโรงเรียน วันงดสอน สอนชดเชย นัดหมาย</li>
          <li className="text-board">✓ วันสอบ กิจกรรม วันหยุด กำหนดส่งงาน สิ่งที่ต้องทำ</li>
          <li className="text-board">✓ สอบย้อนหลัง (บอกเป็นจำนวนคน)</li>
          <li className="text-red-700">✗ ชื่อนักเรียน คะแนน ข้อความแชท</li>
        </ul>
        <p className="text-xs text-stone-500">ย้อนหลัง 14 วัน ถึงอีก 60 วัน · แอปปฏิทินดึงข้อมูลใหม่เองประมาณทุก 1 ชั่วโมง</p>
      </Card>

      {created ? (
        <Card className="p-4 flex flex-col gap-3 border-board" data-testid="feed-created">
          <h2 className="font-bold">ลิงก์ของครู (แสดงครั้งเดียว)</h2>
          <div className="flex gap-2 items-center">
            <input readOnly aria-label="ลิงก์ปฏิทิน" value={created.url} onFocus={(e) => e.currentTarget.select()} className="flex-1 min-w-0 border-2 border-line rounded-xl px-3 py-2 font-mono text-xs bg-stone-50" />
            <Button type="button" onClick={copy}>
              {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
            </Button>
          </div>
          <a href={created.webcal} className="self-start rounded-xl bg-board text-white font-bold px-4 py-2">
            เปิดใน Apple Calendar
          </a>
          <div className="text-sm flex flex-col gap-1">
            <p className="font-bold">Mac</p>
            <ol className="list-decimal pl-5 flex flex-col gap-0.5">
              <li>กด "เปิดใน Apple Calendar" หรือในแอปปฏิทิน เลือก File → New Calendar Subscription แล้ววางลิงก์</li>
              <li>ตรงตำแหน่ง (Location) เลือก iCloud — iPhone และ iPad จะได้ปฏิทินนี้ด้วยอัตโนมัติ</li>
              <li>Auto-refresh เลือก Every hour แล้วกด OK</li>
            </ol>
            <p className="font-bold mt-2">iPhone / iPad (ถ้าไม่ได้เลือก iCloud บน Mac)</p>
            <p>ตั้งค่า → แอป → ปฏิทิน → บัญชี → เพิ่มบัญชี → อื่นๆ → เพิ่มปฏิทินที่สมัครรับ → วางลิงก์</p>
            <p className="font-bold mt-2">Google Calendar</p>
            <p>ปฏิทินอื่นๆ → + → จาก URL → วางลิงก์</p>
          </div>
        </Card>
      ) : null}

      <Card className="p-4 flex flex-col gap-3" data-testid="feed-status">
        {status.active ? (
          <p className="text-sm">
            มีลิงก์ใช้งานอยู่ · สร้างเมื่อ {status.createdAt ? when.format(status.createdAt) : '-'}
            {!created && <span className="block text-stone-500 text-xs mt-1">ลิงก์แสดงครั้งเดียวตอนสร้าง ถ้าต้องการลิงก์อีกครั้ง กด "สร้างลิงก์ใหม่" (ลิงก์เดิมจะใช้ไม่ได้)</span>}
          </p>
        ) : (
          <p className="text-sm text-stone-500">ยังไม่มีลิงก์</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={create}>
            {status.active ? 'สร้างลิงก์ใหม่' : 'สร้างลิงก์ปฏิทิน'}
          </Button>
          {status.active && (
            <Button type="button" variant="danger" disabled={busy} onClick={revoke}>
              ปิดลิงก์
            </Button>
          )}
        </div>
        <p className="text-xs text-red-700">อย่าส่งลิงก์นี้ให้คนอื่น — ใครมีลิงก์จะเห็นตารางของครู</p>
      </Card>
    </TeacherLayout>
  )
}
