import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Me } from '../api'
import type { StudentAssignment } from '../../shared/assignments'
import type { StudentFee } from '../../shared/fees'
import { shownPet, type AvatarConfig } from '../../shared/avatar'
import { AvatarArt, CharacterArt } from '../components/PixelArt'
import { EXP_PER_LEVEL } from '../../shared/points'
import ReadAnnouncements, { useAnnouncements } from '../components/StudentAnnouncements'
import StudentTodo, { TodoLink } from '../components/StudentTodo'
import StudentMenu from '../components/StudentMenu'
import WeeklyQuests from '../components/WeeklyQuests'
import AppSetupCard from '../components/AppSetupCard'
import CardGameBanner from '../components/CardGameBanner'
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
import type { PetState } from '../../shared/pets'
import type { PracticeSet } from '../../shared/practice'
import type { StudentHomeCards as HomeCards } from '../../shared/studentHome'
import { practiceRow, practiceWaiting, todoRows } from '../../shared/studentTodo'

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
  const [cards, setCards] = useState<HomeCards | null>(null)
  const [practice, setPractice] = useState<PracticeSet[]>([])
  const [streakOpen, setStreakOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { items: announcements, ack } = useAnnouncements()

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
    api<HomeCards>('/api/student/home-cards')
      .then(setCards)
      .catch(() => {})
    api<PracticeSet[]>('/api/student/practice')
      .then(setPractice)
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

  // รองานกับประกาศมาก่อน จะได้ไม่ขึ้น "ไม่มีอะไรค้าง" ทั้งที่ยังโหลดไม่เสร็จ
  const todo = useMemo(
    () => (items && announcements ? todoRows({ assignments: items, announcements, practice, feeOwed, cards }, Date.now()) : null),
    [items, announcements, practice, feeOwed, cards],
  )
  const shown = useMemo(() => new Set((todo ?? []).map((r) => r.key)), [todo])

  if (!me) return <Loading />
  const s = me.student
  const againPractice = practice.length > 0 && !practiceWaiting(practice) ? practiceRow(practice) : null

  return (
    <main className="min-h-screen max-w-md mx-auto pb-32">
      <header className="relative overflow-hidden rounded-b-3xl bg-gradient-to-b from-board to-board-2 px-5 pt-4 pb-4 text-white">
        <NotificationBell />
        {avatar && (
          <Link to="/me/avatar" aria-label="แต่งตัวละคร" className="absolute top-4 right-4 z-10 rounded-full bg-amber-400 px-3 py-2 text-xs font-extrabold text-amber-950 shadow">
            <Icon n="edit" /> แต่งตัว
          </Link>
        )}
        <div className="flex items-end justify-between gap-1">
          <div className="min-w-0 flex-1 pt-14 pb-2">
            <h1 className="text-xl font-extrabold leading-snug break-words">
              สวัสดี <span className="block">{s.firstName}</span>
            </h1>
            {avatar?.nickname && <p className="font-bold leading-snug break-words text-amber-200">“{avatar.nickname}”</p>}
            <p className="text-xs opacity-85">รหัส {s.zipgradeId}</p>
          </div>
          {/* เวทีตัวละคร (เงาอยู่ในภาพตัวละคร) */}
          <Link to="/me/avatar" tabIndex={-1} aria-hidden className="flex h-48 shrink-0 items-end justify-end pr-1" data-testid="avatar-stage">
            {avatar && (
              <span className="flex items-end gap-1">
                <span className="animate-hop-slow">
                  <AvatarArt config={avatar.config} size={8} label="ตัวละครของฉัน" />
                </span>
                {/* สัตว์วิเศษคู่ใจยืนข้าง ๆ (กระโดดสลับจังหวะกับตัวละคร) */}
                {(() => {
                  const p = shownPet(avatar.config, avatar.pets ?? [])
                  return p ? (
                    <span className="animate-hop-slow [animation-delay:1.2s]" data-testid="home-pet">
                      <CharacterArt id={p} size={4.5} stage={pet?.stages[p] ?? 1} />
                    </span>
                  ) : null
                })()}
              </span>
            )}
          </Link>
        </div>
        {exp && (
          <Link to="/me/progress" className="mt-2 flex items-center gap-2 py-1 text-xs" aria-label={`เลเวล ${exp.level} · ${exp.exp} EXP`}>
            <span className="rounded-lg bg-amber-400 px-2 py-0.5 font-extrabold text-amber-950">Lv {exp.level}</span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-white/25">
              <span className="block h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, Math.max(0, ((exp.exp - (exp.nextLevelAt - EXP_PER_LEVEL)) / EXP_PER_LEVEL) * 100))}%` }} />
            </span>
            <span className="tabular-nums">
              {Math.max(0, exp.exp - (exp.nextLevelAt - EXP_PER_LEVEL))}/{EXP_PER_LEVEL} EXP
            </span>
          </Link>
        )}
        <div className="mt-2 flex flex-wrap gap-2 text-sm font-semibold">
          {streak && streak.best > 0 && (
            <button type="button" aria-expanded={streakOpen} aria-label={`มาเรียนต่อเนื่อง ${streak.current} คาบ`} onClick={() => setStreakOpen(!streakOpen)} className="rounded-full bg-white/15 px-3 py-1.5" data-testid="streak">
              🔥 {streak.current} คาบติดต่อกัน
            </button>
          )}
          <Link to="/me/progress" aria-label={`ตัวละครและแต้มของฉัน เหรียญตรา ${badges.length} เหรียญ`} className="rounded-full bg-white/15 px-3 py-1.5" data-testid="home-badges">
            🥚 ไข่{badges.length > 0 ? ` และ ${badges.length} เหรียญ` : 'และเหรียญ'}
          </Link>
        </div>
        {streak && streakOpen && (
          <p className="mt-2 text-xs" data-testid="streak-detail">
            {streak.next ? `อีก ${streak.next.at - streak.current} คาบ ได้ +${streak.next.exp} EXP` : 'ได้รางวัลสตรีคครบทุกขั้นแล้ว 🎉'}
            {streak.shieldsLeft > 0 && ' · 🛡️ มีโล่ 1 อัน'}
          </p>
        )}
        {avatar?.isDefault && (
          <Link to="/me/avatar" className="mt-3 block rounded-xl bg-amber-400 text-amber-950 px-3 py-2 text-sm font-bold">
            ✨ แต่งตัวละครของคุณเองได้แล้ว! แตะเพื่อเริ่ม
          </Link>
        )}
      </header>
      <CardGameBanner />
      <StudentPollCard />
      <div className="flex flex-col gap-4 px-4 pt-4">
        <section className="flex flex-col gap-2" aria-labelledby="todo-title">
          <div className="flex items-center gap-2">
            <h2 id="todo-title" className="flex-1 text-lg font-extrabold">
              วันนี้ต้องทำ
            </h2>
            {refreshedAt && (
              <span role="status" className="text-xs text-stone-500">
                อัปเดตแล้ว {new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }).format(refreshedAt)}
              </span>
            )}
            <button type="button" onClick={onRefresh} className="rounded-full border-2 border-line bg-white px-3 py-1.5 text-xs font-semibold text-stone-600" aria-label="รีเฟรช" title="โหลดงานใหม่ เกมการ์ด ประกาศ และคะแนนล่าสุด">
              ⟳ รีเฟรช
            </button>
          </div>
          <StudentTodo rows={todo} onAck={(id) => void ack(id)} />
        </section>
        <StudentMakeupCards actionable />
        <ReportReadyCard />
        <StudentMenu chat={chat} />
        <StudentTotals exp={exp} />
        <StudentHomeCards data={cards} shown={shown} />
        <WeeklyQuests onClaimed={loadExp} />
        <PetCard state={pet} onChanged={loadPet} />
        {againPractice && (
          <Card className="px-3.5" data-testid="practice-again">
            <TodoLink row={againPractice} />
          </Card>
        )}
        <ReadAnnouncements items={(announcements ?? []).filter((a) => a.read)} />
        <AppSetupCard />
        <Card>
          <button type="button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(!settingsOpen)} className="flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold">
            <Icon n="settings" />
            <span className="flex-1">ธีม สี และออกจากระบบ</span>
            <span aria-hidden className={`text-stone-400 transition-transform ${settingsOpen ? 'rotate-90' : ''}`}>
              ›
            </span>
          </button>
          {settingsOpen && (
            <div className="flex flex-col gap-3 px-4 pb-4">
              <ThemeToggle className="items-center text-stone-600" />
              <p className="text-center text-xs text-stone-500">
                {s.className} · รหัส {s.zipgradeId}
              </p>
              <Button variant="ghost" onClick={logout}>
                ออกจากระบบ
              </Button>
            </div>
          )}
        </Card>
        <IconCredit className="text-center text-stone-400" />
      </div>
      <AssignmentSheet items={items} />
    </main>
  )
}
