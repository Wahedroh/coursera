import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { Card, ErrorBox, Loading } from '../ui'
import { OverviewMenu } from '../components/ClassMenu'
import TeacherToday from '../components/TeacherToday'
import TeacherWeek from '../components/TeacherWeek'
import TermCard from '../components/TermCard'
import NowCard from '../components/NowCard'
import TeacherInsightRows from '../components/TeacherInsightRows'
import TeacherLayout from './TeacherLayout'
import { useTeacherErrorHandler } from './useTeacherGuard'
import Icon from '../components/Icon'
import type { OwedMakeups } from '../../shared/workload'

type School = {
  schoolId: string
  schoolName: string
  classes: { id: string; name: string; grade: number | null; joinCode: string; studentCount: number; pinSetCount: number }[]
}

/** ปุ่ม "รีเฟรช" = โหลดหน้าแรกครูใหม่ทั้งหมด (งานรอตรวจ · ใบลา · สอบย้อนหลัง · ปฏิทิน · แจ้งเตือน) */
export default function TeacherHomePage() {
  const [round, setRound] = useState(0)
  const [at, setAt] = useState<number | null>(null)
  return (
    <TeacherHome
      key={round}
      refreshedAt={at}
      onRefresh={() => {
        setRound((n) => n + 1)
        setAt(Date.now())
      }}
    />
  )
}

function TeacherHome({ onRefresh, refreshedAt }: { onRefresh: () => void; refreshedAt: number | null }) {
  const handle = useTeacherErrorHandler()
  const [schools, setSchools] = useState<School[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [storage, setStorage] = useState<{ bytes: number; freeBytes: number } | null>(null)
  useEffect(() => {
    api<{ bytes: number; freeBytes: number }>('/api/teacher/storage/usage').then(setStorage).catch(() => {})
  }, [])

  useEffect(() => {
    api<School[]>('/api/teacher/classes')
      .then(setSchools)
      .catch((e) => setError(handle(e)))
  }, [handle])

  const total = schools?.reduce((n, s) => n + s.classes.reduce((m, c) => m + c.studentCount, 0), 0) ?? 0
  const pinSet = schools?.reduce((n, s) => n + s.classes.reduce((m, c) => m + c.pinSetCount, 0), 0) ?? 0
  const classCount = schools?.reduce((n, s) => n + s.classes.length, 0) ?? 0

  return (
    <TeacherLayout>
      <div className="relative flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">สวัสดีครับครู 👋</h1>
          {schools && (
            <p className="text-sm text-stone-500">
              {schools.length} โรงเรียน · {classCount} ห้อง · {total} คน · ตั้ง PIN แล้ว {pinSet}/{total}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {refreshedAt && (
            <span role="status" className="text-xs text-stone-500">
              อัปเดตแล้ว {new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }).format(refreshedAt)}
            </span>
          )}
          <button type="button" onClick={onRefresh} aria-label="รีเฟรช" className="rounded-2xl border-2 border-line bg-white px-4 py-2.5 font-bold">
            ⟳ รีเฟรช
          </button>
          {classCount > 0 && <OverviewMenu />}
          <Link to="/teacher/import" className="rounded-2xl border-2 border-line bg-white px-4 py-2.5 font-bold">
            นำเข้ารายชื่อ
          </Link>
        </div>
      </div>
      <ErrorBox message={error} />
      {storage && storage.bytes / storage.freeBytes >= 0.75 && (
        <Link to="/teacher/storage" className="block">
          <Card className="p-3 bg-amber-50 border-amber-200 text-sm">
            <Icon n="warning" /> <b>พื้นที่เก็บไฟล์ใช้ไป {Math.round((storage.bytes / storage.freeBytes) * 100)}%</b> (รูปงาน + เอกสารเรียน + ไฟล์อื่น) · แตะเพื่อดูและลบรูปงานที่ตรวจแล้ว
          </Card>
        </Link>
      )}
      {classCount > 0 && <OwedMakeupBanner />}
      {classCount > 0 && <NowCard classes={schools!.flatMap((s) => s.classes)} />}
      {classCount > 0 && <TeacherWeek />}
      {classCount > 0 && <TeacherInsightRows />}
      {classCount > 0 && <TeacherToday />}
      {!schools && !error && <Loading />}
      {schools && schools.length === 0 && (
        <Card className="p-6 text-center">
          <p className="font-bold">ยังไม่มีรายชื่อนักเรียน</p>
          <p className="text-sm text-stone-500">เริ่มจากนำเข้าไฟล์ CSV ที่ export จาก ZipGrade</p>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {schools?.map((s) => (
          <Card key={s.schoolId} className="p-4">
            <div className="flex justify-between items-baseline">
              <h2 className="font-bold">{s.schoolName}</h2>
              <span className="text-xs text-stone-500">{s.classes.length} ห้อง</span>
            </div>
            {s.classes.map((c) => (
              <Link key={c.id} to={`/teacher/classes/${c.id}`} aria-label={c.name} className="block border-t border-stone-100 mt-3 pt-3">
                <div className="flex justify-between items-baseline">
                  <b>{c.grade !== null ? `ชั้น ${c.grade}` : c.name}</b>
                  <span className="text-xs text-stone-500 tracking-widest">{c.joinCode}</span>
                </div>
                <div className="text-xs text-stone-500 mt-1">
                  {c.studentCount} คน · PIN {c.pinSetCount}/{c.studentCount}
                </div>
                <div className="h-1.5 rounded-full bg-line mt-1.5 overflow-hidden">
                  <div className="h-full bg-board" style={{ width: `${c.studentCount ? (c.pinSetCount / c.studentCount) * 100 : 0}%` }} />
                </div>
              </Link>
            ))}
          </Card>
        ))}
      </div>
      {classCount > 0 && <TermCard />}
    </TeacherLayout>
  )
}

/** แถบเตือนคาบค้างสอนชดเชย (ทั้งเทอม) → หน้าเส้นทาง & ปิดโรงเรียน */
function OwedMakeupBanner() {
  const [o, setO] = useState<OwedMakeups | null>(null)
  useEffect(() => {
    api<OwedMakeups>('/api/teacher/makeups/owed').then(setO).catch(() => {})
  }, [])
  if (!o?.total) return null
  return (
    <Link to="/teacher/route" className="block" data-testid="owed-makeup-banner">
      <Card className="p-3 bg-amber-50 border-amber-200 text-sm">
        ↺ <b>ยังต้องสอนชดเชย {o.total} คาบ</b> · {o.schools.map((s) => `${s.name} ${s.owed}`).join(' · ')} · แตะเพื่อดูและนัดชดเชย
      </Card>
    </Link>
  )
}
