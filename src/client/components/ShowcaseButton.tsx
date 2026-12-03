import { useEffect, useState } from 'react'
import { api } from '../api'
import { shownPet, type AvatarConfig } from '../../shared/avatar'
import type { StudentBadge } from '../../shared/badges'
import type { PetState } from '../../shared/pets'
import { drawShowcase, shareShowcase } from '../lib/showcase'
import { Button } from '../ui'

/** ปุ่มสร้างการ์ดโชว์ตัวละคร (รูปขนาดสตอรี่) แล้วแชร์/บันทึก — ใช้ตัวละครที่กำลังแต่งอยู่ */
export default function ShowcaseButton({ config, nickname, pets }: { config: AvatarConfig; nickname: string; pets: string[] }) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])

  async function make() {
    setBusy(true)
    setNote(null)
    try {
      const [pet, exp, badges] = await Promise.all([
        api<PetState>('/api/student/pet'),
        api<{ level: number }>('/api/student/exp'),
        api<StudentBadge[]>('/api/student/badges').catch(() => [] as StudentBadge[]),
      ])
      const id = shownPet(config, pets)
      setBlob(
        await drawShowcase({
          nickname,
          avatar: config,
          pet: id ? { characterId: id, stage: pet.stages[id] ?? 1 } : null,
          level: exp.level,
          badges: badges.filter((b) => b.earned).map((b) => ({ icon: b.icon, title: b.title })),
          bossWins: pet.bossWins,
          collected: pets.length,
        }),
      )
    } catch {
      setNote('สร้างการ์ดไม่สำเร็จ ลองใหม่อีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  function close() {
    setBlob(null)
    setUrl(null)
  }

  return (
    <>
      <Button type="button" variant="ghost" onClick={() => void make()} disabled={busy}>
        {busy ? 'กำลังสร้างการ์ด…' : '📸 แชร์การ์ดตัวละคร'}
      </Button>
      {note && !blob && <p className="text-sm text-red-600">{note}</p>}
      {blob && url && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="การ์ดโชว์ตัวละคร">
          <div className="flex max-h-full w-full max-w-sm flex-col items-center gap-3">
            <img src={url} alt="การ์ดโชว์ตัวละคร" className="max-h-[70vh] w-auto rounded-2xl shadow-xl" />
            <p className="text-center text-xs text-white/80">การ์ดนี้ไม่มีชื่อจริง ห้อง หรือรหัสนักเรียน แชร์ได้อย่างปลอดภัย</p>
            <div className="grid w-full grid-cols-2 gap-2">
              <Button type="button" variant="ghost" className="bg-white" onClick={close}>
                ปิด
              </Button>
              <Button type="button" onClick={() => void shareShowcase(blob).then((r) => setNote(r === 'downloaded' ? 'บันทึกรูปแล้ว' : null))}>
                แชร์ / บันทึกรูป
              </Button>
            </div>
            {note && <p className="text-sm font-semibold text-white" role="status">{note}</p>}
          </div>
        </div>
      )}
    </>
  )
}
