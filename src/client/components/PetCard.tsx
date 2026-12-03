import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { characterById, RARITY_LABEL } from '../../shared/characters'
import { BOND_STAGES, STAGE_LABEL, type Stage } from '../../shared/evolution'
import type { PetState } from '../../shared/pets'
import { Button, Card } from '../ui'
import { CharacterArt } from './PixelArt'

/** การ์ดคู่หู: ร่างปัจจุบัน · แถบความผูกพัน · หน้าต่างฉลองเมื่อวิวัฒนาการ · บัญชีทดสอบสลับดูทุกร่างได้ */
export default function PetCard({ state, onChanged }: { state: PetState | null; onChanged: () => void }) {
  const [preview, setPreview] = useState<Stage | null>(null)
  const [celebrate, setCelebrate] = useState(false)
  const c = state?.companion
  if (!state) return null
  if (!c) {
    return (
      <Card className="p-4 text-sm" data-testid="pet-card">
        <b>🐾 คู่หูสัตว์วิเศษ</b>
        <p className="mt-1 text-stone-600">
          ยังไม่มีคู่หู — <Link to="/me/progress" className="font-bold text-board underline">เปิดไข่</Link> หรือ{' '}
          <Link to="/me/avatar" className="font-bold text-board underline">เลือกสัตว์วิเศษ</Link> ให้เดินข้าง ๆ ตัวละคร แล้วจะโตไปพร้อมกับการเรียนของเรา
        </p>
      </Card>
    )
  }
  const ch = characterById(c.characterId)
  const stage = preview ?? c.stage
  const from = BOND_STAGES[c.stage - 1]
  const pct = c.nextAt === null ? 100 : Math.min(100, Math.max(0, ((c.bond - from) / (c.nextAt - from)) * 100))
  const showCelebrate = celebrate || c.stage > c.seenStage

  async function seen() {
    setCelebrate(false)
    if (c && c.stage > c.seenStage) {
      await api('/api/student/pet/seen', { body: { characterId: c.characterId } }).catch(() => {})
      onChanged()
    }
  }

  return (
    <>
      <Card className="p-4 flex items-center gap-4" data-testid="pet-card">
        <div className="flex h-24 w-24 shrink-0 items-end justify-center">
          <CharacterArt id={c.characterId} stage={stage} size={stage === 3 ? 5 : 6} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-stone-500">🐾 คู่หูของฉัน</p>
          <b className="block">
            {ch?.name} · <span data-testid="pet-stage">{STAGE_LABEL[stage]}</span>
          </b>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="ความผูกพัน" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-pink-400" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-stone-600">
            💗 ความผูกพัน {c.bond}
            {c.nextAt === null ? ' · ร่างสมบูรณ์แล้ว!' : ` · อีก ${Math.max(0, c.nextAt - c.bond)} จะวิวัฒนาการ`}
          </p>
          <p className="text-[11px] text-stone-400">ได้จากมาเรียน ส่งงาน ดูคลิป และล้มบอส ตอนที่ตัวนี้เป็นคู่หู</p>
          {state.isTest && (
            <div className="mt-2 flex flex-wrap gap-1 text-xs">
              {([1, 2, 3] as const).map((s) => (
                <button key={s} type="button" aria-label={`ดูร่าง ${s}`} onClick={() => setPreview(s)} className={`rounded-full border px-2 py-0.5 ${stage === s ? 'bg-board text-white' : 'bg-white'}`}>
                  ร่าง {s}
                </button>
              ))}
              <button type="button" onClick={() => setCelebrate(true)} className="rounded-full border px-2 py-0.5 bg-white">
                ดูฉลอง
              </button>
            </div>
          )}
        </div>
      </Card>
      {showCelebrate && ch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" role="dialog" aria-modal="true" aria-label="วิวัฒนาการ">
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-amber-100 to-white p-6 text-center shadow-xl">
            <p className="text-sm font-bold text-amber-700">✨ วิวัฒนาการ! ✨</p>
            <div className="my-4 flex items-end justify-center gap-3">
              <span className="opacity-60">
                <CharacterArt id={c.characterId} stage={Math.max(1, (celebrate ? stage : c.stage) - 1) as Stage} size={5} />
              </span>
              <span className="mb-6 text-2xl font-extrabold text-amber-500">➜</span>
              <span className="animate-hop-slow">
                <CharacterArt id={c.characterId} stage={celebrate ? stage : c.stage} size={6} />
              </span>
            </div>
            <p className="text-lg font-extrabold">
              {ch.name} กลายเป็น{STAGE_LABEL[celebrate ? stage : c.stage]}แล้ว!
            </p>
            <p className="mt-1 text-sm text-stone-600">
              {RARITY_LABEL[ch.rarity]} · ขอบคุณที่ตั้งใจเรียนด้วยกันนะ 💗
            </p>
            <Button className="mt-4 w-full" onClick={() => void seen()}>
              เย้!
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
