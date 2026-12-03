import { useCallback, useEffect, useState } from 'react'
import { api, ApiClientError } from '../api'
import { BOSS_BOND_REWARD, type ClassBoss } from '../../shared/boss'
import { Button, Card } from '../ui'
import { BossArt } from './PixelArt'

const DAY = 86400_000
const daysLeft = (endsAt: number) => Math.max(0, Math.ceil((endsAt - Date.now()) / DAY))

function HpBar({ b }: { b: ClassBoss }) {
  const left = Math.max(0, b.hp - b.damage)
  const pct = (left / b.hp) * 100
  return (
    <div>
      <div className="h-4 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-label="เลือดบอส" aria-valuenow={left} aria-valuemin={0} aria-valuemax={b.hp}>
        <div className={`h-full rounded-full transition-all ${pct > 50 ? 'bg-red-500' : pct > 20 ? 'bg-orange-400' : 'bg-amber-300'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-stone-600 tabular-nums">
        ❤️ {left}/{b.hp} · ทั้งห้องตีไปแล้ว {b.damage}
      </p>
    </div>
  )
}

/** บอสของห้องสัปดาห์นี้ (หน้าแรกนักเรียน) + ปุ่มรับรางวัลเมื่อล้มได้ */
export function StudentBossCard({ onClaimed }: { onClaimed: () => void }) {
  const [data, setData] = useState<{ current: ClassBoss | null; previous: ClassBoss | null } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => {
    api<{ current: ClassBoss | null; previous: ClassBoss | null }>('/api/student/boss')
      .then(setData)
      .catch(() => {})
  }, [])
  useEffect(load, [load])

  async function claim(week: number) {
    try {
      await api('/api/student/boss/claim', { body: { week } })
      setMsg(`🎉 รับรางวัลแล้ว! คู่หูได้ความผูกพัน +${BOSS_BOND_REWARD}`)
      load()
      onClaimed()
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.message : 'รับรางวัลไม่สำเร็จ')
    }
  }

  if (!data?.current) return null
  const b = data.current
  return (
    <Card className="overflow-hidden" data-testid="boss-card">
      {data.previous && (
        <div className="flex items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm">
          <span>🏆 สัปดาห์ที่แล้วล้ม{data.previous.boss.name}ได้!</span>
          <Button className="!px-3 !py-1 text-xs" onClick={() => void claim(data.previous!.week)}>
            รับรางวัล
          </Button>
        </div>
      )}
      <div className="flex items-center gap-3 p-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center">
          <BossArt id={b.boss.id} size={5} defeated={b.defeated} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-stone-500">⚔️ บอสประจำสัปดาห์ของห้อง · {b.defeated ? 'ล้มแล้ว!' : `เหลือ ${daysLeft(b.endsAt)} วัน`}</p>
          <b className="block">{b.boss.name}</b>
          <HpBar b={b} />
          {b.mine && <p className="text-xs font-semibold text-board">ฉันช่วยตีไป {b.mine.damage}</p>}
        </div>
      </div>
      <div className="border-t border-line px-4 py-2 text-xs text-stone-600">
        {b.top.length ? (
          <p>
            นักสู้ตัวท็อป:{' '}
            {b.top.map((t, i) => (
              <span key={i} className={t.mine ? 'font-bold text-board' : ''}>
                {i > 0 ? ' · ' : ''}
                {t.nickname} ({t.damage})
              </span>
            ))}
          </p>
        ) : (
          <p>ยังไม่มีใครตีบอส — มาเรียน ส่งงาน ดูคลิป ทำให้บอสเจ็บ!</p>
        )}
        {!b.defeated && <p className="mt-0.5 text-stone-400">ล้มได้ก่อนวันอาทิตย์ ทุกคนที่ช่วยตีได้ความผูกพันคู่หู +{BOSS_BOND_REWARD}</p>}
      </div>
      {b.mine?.canClaim && (
        <div className="px-4 pb-3">
          <Button className="w-full" onClick={() => void claim(b.week)}>
            🎁 รับรางวัล (+{BOSS_BOND_REWARD} ความผูกพัน)
          </Button>
        </div>
      )}
      {b.defeated && b.mine && !b.mine.canClaim && !b.mine.claimed && b.mine.damage === 0 && (
        <p className="px-4 pb-3 text-xs text-stone-500">บอสล้มแล้ว แต่สัปดาห์นี้เรายังไม่ได้ช่วยตี — สัปดาห์หน้ามาช่วยกันนะ</p>
      )}
      {msg && (
        <p className="px-4 pb-3 text-sm font-semibold text-board" role="status">
          {msg}
        </p>
      )}
    </Card>
  )
}

/** บอสของห้อง (หน้าครู · ใหญ่พอฉายขึ้นจอ · ไม่แสดงชื่อคนที่ยังไม่ช่วย) */
export function TeacherBossCard({ classId }: { classId: string }) {
  const [b, setB] = useState<ClassBoss | null>(null)
  useEffect(() => {
    api<ClassBoss | null>(`/api/teacher/classes/${classId}/boss`)
      .then(setB)
      .catch(() => {})
  }, [classId])
  if (!b) return null
  return (
    <Card className="p-4" data-testid="boss-card">
      <div className="flex flex-wrap items-center gap-4">
        <BossArt id={b.boss.id} size={7} defeated={b.defeated} />
        <div className="min-w-[12rem] flex-1">
          <p className="text-xs text-stone-500">⚔️ บอสประจำสัปดาห์ · {b.defeated ? 'ล้มแล้ว! 🎉' : `เหลือ ${daysLeft(b.endsAt)} วัน`}</p>
          <b className="text-xl">{b.boss.name}</b>
          <HpBar b={b} />
          <p className="mt-1 text-sm">
            ช่วยตีแล้ว <b>{b.helpers}</b> คน · ยังไม่ได้ช่วย <b>{b.notHelped}</b> คน
          </p>
          {b.top.length > 0 && <p className="text-xs text-stone-500">นักสู้ตัวท็อป: {b.top.map((t) => `${t.nickname} (${t.damage})`).join(' · ')}</p>}
        </div>
      </div>
    </Card>
  )
}
