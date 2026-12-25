import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import type { StudentActiveGame } from '../../shared/cardgame'
import Icon from './Icon'

/** หน้าแรกนักเรียน: ครูเริ่มเกมการ์ดในห้องนี้ → แตะเพื่อตอบในเครื่องตัวเอง
 *  เช็กเองทุก 10 วินาที (เฉพาะตอนเปิดหน้าอยู่) · ปุ่ม "รีเฟรช" ของหน้าแรกโหลดใหม่ทั้งหมด */
export default function CardGameBanner() {
  const [game, setGame] = useState<StudentActiveGame>(null)
  const check = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    try {
      setGame(await api<StudentActiveGame>('/api/student/card-games/active'))
    } catch {
      // ลองใหม่รอบหน้า
    }
  }, [])
  useEffect(() => {
    const auto = () => void check()
    auto()
    const t = setInterval(auto, 10_000)
    document.addEventListener('visibilitychange', auto)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', auto)
    }
  }, [check])
  if (!game) return null
  return (
    <Link
      to={`/me/card-game/${game.id}`}
      className="mx-4 mt-4 block rounded-2xl bg-board text-white px-4 py-3 shadow-[0_5px_0_var(--board-deep)] active:translate-y-0.5 active:shadow-none"
      data-testid="card-game-banner"
    >
      <b className="text-lg"><Icon n="cards" /> ครูเริ่มเกมแล้ว!</b>
      <span className="block text-sm opacity-90">
        {game.quizTitle} · แตะเพื่ออ่านกฎ แล้วเล่นในเครื่องนี้ (ไม่ต้องชูการ์ด)
      </span>
    </Link>
  )
}
