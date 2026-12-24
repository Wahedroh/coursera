import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Me } from '../api'
import type { StudentAssignment } from '../../shared/assignments'
import { baht, type StudentFee } from '../../shared/fees'
import { shownPet, type AvatarConfig } from '../../shared/avatar'
import { AvatarArt, CharacterArt } from '../components/PixelArt'
import { EXP_PER_LEVEL } from '../../shared/points'
import StudentAnnouncements from '../components/StudentAnnouncements'
import WeeklyQuests from '../components/WeeklyQuests'
import AppSetupCard from '../components/AppSetupCard'
import CardGameBanner from '../components/CardGameBanner'
import StudentPracticeCard from '../components/StudentPracticeCard'
import StudentPollCard from '../components/StudentPollCard'
import StudentTotals from '../components/StudentTotals'
import NotificationBell from '../components/NotificationBell'
import ReportReadyCard from '../components/ReportReadyCard'
import type { StudentBadge } from '../../shared/badges'
import type { Streak } from '../../shared/quests'
import AssignmentSheet from '../components/AssignmentSheet'
import { clearDrafts } from '../lib/session'
import { Button, Card, Loading } from '../ui'
import Icon from '../components/Icon'
import ThemeToggle from '../components/ThemeToggle'
import IconCredit from '../components/IconCredit'
import StudentHomeCards from '../components/StudentHomeCards'
import StudentMakeupCards from '../components/StudentMakeupCards'
import PetCard from '../components/PetCard'
import { StudentBossCard } from '../components/BossCard'
import type { PetState } from '../../shared/pets'

type StudentMe = Extract<Me, { kind: 'student' }>

/** ปุ่ม "รีเฟรช" = โหลดหน้าแรกใหม่ทั้งหมด (งานใหม่ · เกมการ์ด · ประกาศ · คะแนน …) โดยไม่ต้องปิดแอป */
export default function StudentHomePage() {
  const [round, setRound] = useState(0)
  const [at, setAt] = useState<number | null>(null)
  return (
    <StudentHome
      key={round}
      refreshedAt={at}
      onRefresh={() => {
        setRound((n) => n + 1)
        setAt(Date.now())
      }}
    />
  )
}

function StudentHome({ onRefresh, refreshedAt }: { onRefresh: () => void; refreshedAt: number | null }) {
  const navigate = useNavigate()
  const [me, setMe] = useState<StudentMe | null>(null)
  const [items, setItems] = useState<StudentAssignment[] | null>(null)
  const [feeOwed, setFeeOwed] = useState(0)
  const [exp, setExp] = useState<{ exp: number; level: number; nextLevelAt: number } | null>(null)
  const [badges, setBadges] = useState<StudentBadge[]>([])
  const [streak, setStreak] = useState<Streak | null>(null)
  const [avatar, setAvatar] = useState<{ nickname: string; config: AvatarConfig; isDefault: boolean; pets: string[] } | null>(null)
  const [pet, setPet] = useState<PetState | null>(null)
  const [chat, setChat] = useState<{ enabled: boolean; unread: number } | null>(null)

  useEffect(() => {
    api<Me>('/api/me')
      .then((m) => (m.kind === 'student' ? setMe(m) : navigate('/teacher', { replace: true })))
      .catch(() => navigate('/', { replace: true }))
    api<StudentAssignment[]>('/api/student/assignments')
      .then(setItems)
      .catch(() => setItems([]))
    api<{ nickname: string; config: AvatarConfig; isDefault: boolean; pets: string[] }>('/api/student/avatar')
      .then(setAvatar)
      .catch(() => {})
    loadExp()
    loadPet()
    // โหลดสตรีค (ระบบให้รางวัลขั้นที่ถึงแล้วตอนนี้) แล้วโหลด EXP ใหม่
    api<Streak>('/api/student/quests/streak')
      .then((s) => {
        setStreak(s)
        loadExp()
      })
      .catch(() => {})
    api<StudentBadge[]>('/api/student/badges')
      .then((b) => setBadges(b.filter((x) => x.earned)))
      .catch(() => {})
    api<{ enabled: boolean; unread: number }>('/api/student/chat/unread')
      .then(setChat)
      .catch(() => {})
    api<StudentFee[]>('/api/student/fees')
      .then((fs) => setFeeOwed(fs.reduce((n, f) => n + f.outstanding, 0)))
      .catch(() => {})
  }, [navigate])

  function loadPet() {
    api<PetState>('/api/student/pet')
      .then(setPet)
      .catch(() => {})
  }

  function loadExp() {
    api<{ exp: number; level: number; nextLevelAt: number }>('/api/student/exp')
      .then(setExp)
      .catch(() => {})
  }

  async function logout() {
    await api('/api/logout', { body: {} }).catch(() => {})
    clearDrafts()
    navigate('/', { replace: true })
  }

  if (!me) return <Loading />
  const s = me.student

  return (
    <main className="min-h-screen max-w-md mx-auto pb-32">
      <header className="relative overflow-hidden bg-gradient-to-b from-board to-[#2c7a5c] text-white px-5 pt-5 pb-5 rounded-b-3xl">
        <NotificationBell />
        {avatar && (
          <Link to="/me/avatar" aria-label="แต่งตัวละคร" className="absolute top-4 right-4 z-10 rounded-full bg-amber-400 text-amber-950 px-3 py-1 text-xs font-extrabold shadow">
            <Icon n="edit" /> แต่งตัว
          </Link>
        )}
        {/* เวทีตัวละคร: ตัวใหญ่ มีเงาใต้เท้าและประกาย */}
        <Link to="/me/avatar" tabIndex={-1} aria-hidden className="relative flex h-56 items-end justify-center" data-testid="avatar-stage">
          <span className="absolute bottom-1 left-1/2 h-6 w-40 -translate-x-1/2 rounded-[50%] bg-black/25" />
          <span className="absolute left-[22%] top-6 text-amber-200 animate-pulse">✦</span>
          <span className="absolute right-[24%] top-16 text-amber-200 animate-pulse [animation-delay:600ms]">✧</span>
          <span className="absolute left-[30%] top-32 text-amber-100/70">·</span>
          {avatar ? (
            <span className="relative flex items-end gap-1">
              <span className="relative drop-shadow-[0_4px_0_rgba(0,0,0,0.15)] animate-hop-slow">
                <AvatarArt config={avatar.config} size={11} label="ตัวละครของฉัน" />
              </span>
              {/* สัตว์วิเศษคู่ใจยืนข้าง ๆ (กระโดดสลับจังหวะกับตัวละคร) */}
              {(() => {
                const p = shownPet(avatar.config, avatar.pets ?? [])
                return p ? (
                  <span className="relative mb-1 drop-shadow-[0_3px_0_rgba(0,0,0,0.15)] animate-hop-slow [animation-delay:1.2s]" data-testid="home-pet">
                    <CharacterArt id={p} size={6} stage={pet?.stages[p] ?? 1} />
                  </span>
                ) : null
              })()}
            </span>
          ) : (
            <span className="h-48" />
          )}
        </Link>
        <h1 className="mt-2 text-center text-2xl font-extrabold">สวัสดี {s.firstName} 👋</h1>
        {avatar?.nickname && <p className="text-center font-bold text-amber-200">“{avatar.nickname}”</p>}
        <p className="text-center text-sm opacity-85">
          {s.className} · รหัส {s.zipgradeId}
        </p>
        {exp && (
          <Link to="/me/progress" className="mt-3 flex items-center gap-2 text-xs" aria-label={`เลเวล ${exp.level} · ${exp.exp} EXP`}>
            <span className="rounded-lg bg-amber-400 px-2 py-0.5 font-extrabold text-amber-950">Lv {exp.level}</span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-white/25">
              <span className="block h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, Math.max(0, ((exp.exp - (exp.nextLevelAt - EXP_PER_LEVEL)) / EXP_PER_LEVEL) * 100))}%` }} />
            </span>
            <span className="tabular-nums">
              {Math.max(0, exp.exp - (exp.nextLevelAt - EXP_PER_LEVEL))}/{EXP_PER_LEVEL} EXP
            </span>
          </Link>
        )}
        {streak && streak.best > 0 && (
          <div className="mt-2 mx-auto flex w-fit items-center gap-2 rounded-2xl bg-white/15 px-3 py-1.5" data-testid="streak">
            <span className={`text-2xl ${streak.current >= 5 ? 'animate-pulse' : ''}`} aria-hidden>
              🔥
            </span>
            <span className="text-left leading-tight">
              <b className="text-lg">มาเรียนต่อเนื่อง {streak.current} คาบ</b>
              <span className="block text-[11px] opacity-90">
                {streak.next ? `อีก ${streak.next.at - streak.current} คาบ ได้ +${streak.next.exp} EXP` : 'ได้รางวัลสตรีคครบทุกขั้นแล้ว 🎉'}
                {streak.shieldsLeft > 0 ? ' · 🛡️ โล่ 1' : ''}
              </span>
            </span>
          </div>
        )}
        {badges.length > 0 && (
          <Link to="/me/progress" className="mt-2 flex items-center justify-center gap-1" aria-label={`เหรียญตรา ${badges.length} เหรียญ`} data-testid="home-badges">
            {badges.map((b) => (
              <span key={b.id} title={b.title} className="rounded-full bg-white/20 w-8 h-8 flex items-center justify-center text-lg">
                {b.icon}
              </span>
            ))}
          </Link>
        )}
        {avatar?.isDefault && (
          <Link to="/me/avatar" className="mt-3 block rounded-xl bg-amber-400 text-amber-950 px-3 py-2 text-sm font-bold">
            ✨ แต่งตัวละครของคุณเองได้แล้ว! แตะเพื่อเริ่ม
          </Link>
        )}
        <div className="flex flex-wrap gap-2 mt-3">
          {chat?.enabled && (
            <Link to="/me/chat" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold" data-testid="home-chat">
              💬 แชทห้อง{chat.unread > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-xs text-white">{chat.unread > 99 ? '99+' : chat.unread}</span>}
            </Link>
          )}
          <Link to="/me/progress" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            ⭐ ตัวละครและแต้มของฉัน
          </Link>
          <Link to="/me/scores" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            <Icon n="chart" /> คะแนนสอบ
          </Link>
          <Link to="/me/videos" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            <Icon n="clip" /> คลิปย้อนหลัง
          </Link>
          <Link to="/me/materials" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            <Icon n="doc" /> เอกสารเรียน
          </Link>
          <Link to="/me/fees" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            <Icon n="receipt" /> ค่าเอกสาร
          </Link>
          <Link to="/me/calendar" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            <Icon n="calendar" /> ปฏิทิน
          </Link>
          <Link to="/me/stats" className="rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold">
            <Icon n="trend" /> สถิติของฉัน
          </Link>
        </div>
      </header>
      <div className="mx-4 mt-3 flex items-center justify-end gap-2 text-xs text-stone-500">
        {refreshedAt && (
          <span role="status">
            อัปเดตแล้ว {new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }).format(refreshedAt)}
          </span>
        )}
        <button type="button" onClick={onRefresh} className="rounded-full border-2 border-line bg-white px-3 py-1 font-semibold text-stone-600" aria-label="รีเฟรช" title="โหลดงานใหม่ เกมการ์ด ประกาศ และคะแนนล่าสุด">
          ⟳ รีเฟรช
        </button>
      </div>
      <CardGameBanner />
      <StudentPollCard />
      <StudentTotals exp={exp} />
      <section className="p-5 flex flex-col gap-3">
        <StudentAnnouncements />
        <StudentPracticeCard />
        <ReportReadyCard />
        <StudentMakeupCards actionable />
        <StudentHomeCards />
        <StudentBossCard onClaimed={loadPet} />
        <PetCard state={pet} onChanged={loadPet} />
        <WeeklyQuests onClaimed={loadExp} />
        <AppSetupCard />
        <Link to="/me/leave" className="self-center rounded-xl border-2 border-board text-board px-4 py-1.5 text-sm font-bold">
          <Icon n="doc" /> ขอลาป่วย / ลากิจ
        </Link>
        {feeOwed > 0 && (
          <Link to="/me/fees" className="block">
            <Card className="p-3 flex gap-2 items-center bg-amber-50 border-amber-200">
              <span className="text-xl" aria-hidden>
                <Icon n="receipt" />
              </span>
              <p className="text-sm">
                <b>ค้างค่าเอกสาร {baht(feeOwed)}</b> · แตะเพื่อดูรายละเอียด
              </p>
            </Card>
          </Link>
        )}
        <ThemeToggle className="mt-4 items-center text-stone-600" />
        <Button variant="ghost" onClick={logout} className="mt-1">
          ออกจากระบบ
        </Button>
        <IconCredit className="text-center text-stone-400" />
      </section>
      <AssignmentSheet items={items} />
    </main>
  )
}
