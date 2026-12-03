import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, ApiClientError } from '../api'
import { AvatarArt, CharacterArt } from '../components/PixelArt'
import { characterById } from '../../shared/characters'
import { DEFAULT_AVATAR, OUTFIT_COLORS, OUTFIT_COLOR_NAMES, HAIR_COLORS, HAIR_LABEL, HAIR_STYLES, HAND_IDS, HAND_ITEMS, HEADWEAR, HEADWEAR_COLORS, HEADWEAR_LABEL, isSpecialJob, JOB_IDS, JOBS, OFFHAND_IDS, OFFHAND_ITEMS, SKINS, SPECIAL_JOBS, shownPet, type AvatarConfig } from '../../shared/avatar'
import { Button, Card, ErrorBox, Loading } from '../ui'
import type { PetState } from '../../shared/pets'
import ShowcaseButton from '../components/ShowcaseButton'

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-bold mb-2">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  )
}

/** ของที่ยังไม่มี: ให้รู้ว่ามี แต่ต้องเปิดไข่ก่อน */
function Locked({ label }: { label: string }) {
  return (
    <span className="rounded-xl border-[3px] border-dashed border-line px-3 py-1.5 text-sm font-bold text-stone-400" title="เปิดไข่เพื่อปลดล็อก" aria-label={`${label} (ยังไม่มี)`}>
      🔒 {label}
    </span>
  )
}

const chip = (on: boolean) => `rounded-xl border-[3px] px-3 py-1.5 text-sm font-bold ${on ? 'border-ink ring-2 ring-amber-400' : 'border-line bg-white'}`
const swatch = (on: boolean) => `w-10 h-10 rounded-lg border-[3px] ${on ? 'border-ink ring-2 ring-amber-400' : 'border-line'}`

export default function StudentAvatar() {
  const navigate = useNavigate()
  const [cfg, setCfg] = useState<AvatarConfig | null>(null)
  const [nickname, setNickname] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [items, setItems] = useState<Set<string>>(new Set())
  const [pets, setPets] = useState<string[]>([])
  const [stages, setStages] = useState<PetState['stages']>({})

  useEffect(() => {
    // คำตอบที่มาช้าจากรอบที่ยกเลิกแล้ว ห้ามทับสิ่งที่นักเรียนกำลังแก้
    let live = true
    api<PetState>('/api/student/pet')
      .then((s) => live && setStages(s.stages))
      .catch(() => {})
    api<{ nickname: string; config: AvatarConfig; items: string[]; pets: string[] }>('/api/student/avatar')
      .then((a) => {
        if (!live) return
        setCfg(a.config)
        setNickname(a.nickname)
        setItems(new Set(a.items))
        setPets(a.pets ?? [])
      })
      .catch((e) => live && (e instanceof ApiClientError && e.status === 401 ? navigate('/', { replace: true }) : setError(e.message)))
    return () => {
      live = false
    }
  }, [navigate])

  if (!cfg) return error ? <ErrorBox message={error} /> : <Loading />
  const set = (p: Partial<AvatarConfig>) => {
    setCfg({ ...cfg, ...p })
    setSaved(false)
  }

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await api('/api/student/avatar', { method: 'PUT', body: { nickname, config: cfg } })
      setSaved(true)
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'บันทึกไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  function randomize() {
    set({
      gender: pick(['m', 'f'] as const),
      skin: Math.floor(Math.random() * SKINS.length),
      hair: pick(HAIR_STYLES),
      hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
      job: pick(JOB_IDS.filter((j) => !isSpecialJob(j) || items.has(`outfit:${j}`))),
      glasses: Math.random() < 0.25,
      headwear: Math.random() < 0.5 ? 'none' : pick(HEADWEAR),
      headwearColor: Math.floor(Math.random() * HEADWEAR_COLORS.length),
      longSkirt: Math.random() < 0.5,
      shirtColor: -1,
      pantsColor: -1,
      shoesColor: -1,
    })
  }

  return (
    <main className="min-h-screen max-w-md mx-auto pb-8">
      <header className="bg-board text-white px-5 pt-5 pb-6 rounded-b-3xl">
        <Link to="/me" className="text-sm opacity-85">
          ← งานของฉัน
        </Link>
        <h1 className="text-xl font-extrabold mt-2">แต่งตัวละครของฉัน</h1>
      </header>
      <section className="p-5 flex flex-col gap-5">
        <Card className="p-4 flex flex-col gap-5 bg-[#FDFBF3]">
          <div className="bg-[#E8DFC4] border-4 border-[#D2C9AE] flex flex-col items-center justify-center py-6 gap-2" data-testid="avatar-preview">
            <div className="flex items-end gap-1">
              <AvatarArt config={cfg} size={14} />
              {shownPet(cfg, pets) && (
                <span className="mb-1">
                  <CharacterArt id={shownPet(cfg, pets)!} size={7} stage={stages[shownPet(cfg, pets)!] ?? 1} />
                </span>
              )}
            </div>
            <span className="font-bold text-lg min-h-7">{nickname.trim()}</span>
          </div>
          <ShowcaseButton config={cfg} nickname={nickname} pets={pets} />
          <label className="font-bold flex flex-col gap-2">
            ชื่อในเกม
            <input
              className="border-[3px] border-line rounded-xl px-3 py-3 bg-[#F4F1E6] font-normal"
              placeholder="ตั้งชื่อ"
              maxLength={20}
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value)
                setSaved(false)
              }}
            />
          </label>
          <Group label="เพศ">
            {(['m', 'f'] as const).map((g) => (
              <button key={g} type="button" aria-pressed={cfg.gender === g} className={chip(cfg.gender === g)} onClick={() => set({ gender: g })}>
                {g === 'm' ? 'ชาย' : 'หญิง'}
              </button>
            ))}
          </Group>
          <Group label="สีผิว">
            {SKINS.map((c, i) => (
              <button key={c} type="button" aria-label={`สีผิว ${i + 1}`} aria-pressed={cfg.skin === i} className={swatch(cfg.skin === i)} style={{ background: c }} onClick={() => set({ skin: i })} />
            ))}
          </Group>
          <Group label={cfg.headwear === 'hijab' || cfg.headwear === 'hijab_long' ? 'ทรงผม (ซ่อนใต้ผ้าคลุม)' : 'ทรงผม'}>
            {HAIR_STYLES.map((h) => (
              <button key={h} type="button" aria-pressed={cfg.hair === h} className={chip(cfg.hair === h)} onClick={() => set({ hair: h })}>
                {HAIR_LABEL[h]}
              </button>
            ))}
          </Group>
          <Group label="สีผม">
            {HAIR_COLORS.map((c, i) => (
              <button key={c} type="button" aria-label={`สีผม ${i + 1}`} aria-pressed={cfg.hairColor === i} className={swatch(cfg.hairColor === i)} style={{ background: c }} onClick={() => set({ hairColor: i })} />
            ))}
          </Group>
          <Group label="ผ้าคลุม / หมวก">
            {HEADWEAR.map((h) => (
              <button key={h} type="button" aria-pressed={cfg.headwear === h} className={chip(cfg.headwear === h)} onClick={() => set({ headwear: h })}>
                {HEADWEAR_LABEL[h]}
              </button>
            ))}
          </Group>
          {cfg.headwear !== 'none' && (
            <Group label="สีผ้าคลุม / หมวก">
              {HEADWEAR_COLORS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`สีผ้าคลุม ${i + 1}`}
                  aria-pressed={cfg.headwearColor === i}
                  className={swatch(cfg.headwearColor === i)}
                  style={{ background: c }}
                  onClick={() => set({ headwearColor: i })}
                />
              ))}
            </Group>
          )}
          <Group label={`อาชีพ / ชุด (${JOB_IDS.length - SPECIAL_JOBS.length} แบบ)`}>
            {JOB_IDS.filter((j) => !isSpecialJob(j)).map((j) => (
              <button key={j} type="button" aria-pressed={cfg.job === j} className={chip(cfg.job === j)} onClick={() => set({ job: j })}>
                {JOBS[j].label}
              </button>
            ))}
          </Group>
          <Group label="✦ ชุดพิเศษ (ได้จากการเปิดไข่)">
            {SPECIAL_JOBS.map((j) =>
              items.has(`outfit:${j}`) ? (
                <button key={j} type="button" aria-pressed={cfg.job === j} className={chip(cfg.job === j)} onClick={() => set({ job: j })}>
                  {JOBS[j].label}
                </button>
              ) : (
                <Locked key={j} label={JOBS[j].label} />
              ),
            )}
          </Group>
          <Group label="อุปกรณ์มือขวา (ได้จากการเปิดไข่)">
            <button type="button" aria-pressed={cfg.hand === 'none'} className={chip(cfg.hand === 'none')} onClick={() => set({ hand: 'none' })}>
              ไม่ถือ
            </button>
            {HAND_IDS.map((h) =>
              items.has(`hand:${h}`) ? (
                <button key={h} type="button" aria-pressed={cfg.hand === h} className={chip(cfg.hand === h)} onClick={() => set({ hand: h })}>
                  {HAND_ITEMS[h].label}
                </button>
              ) : (
                <Locked key={h} label={HAND_ITEMS[h].label} />
              ),
            )}
          </Group>
          <Group label="สัตว์วิเศษคู่ใจ (ยืนข้างตัวละครที่หน้าแรก)">
            <button type="button" aria-pressed={cfg.pet === null} className={chip(cfg.pet === null)} onClick={() => set({ pet: null })}>
              ตัวล่าสุดที่ฟักได้
            </button>
            <button type="button" aria-pressed={cfg.pet === 'none'} className={chip(cfg.pet === 'none')} onClick={() => set({ pet: 'none' })}>
              ไม่แสดง
            </button>
            {pets.map((id) => (
              <button key={id} type="button" aria-pressed={cfg.pet === id} aria-label={characterById(id)?.name ?? id} className={`${chip(cfg.pet === id)} flex items-center gap-1`} onClick={() => set({ pet: id })}>
                <CharacterArt id={id} size={3} stage={stages[id] ?? 1} />
                {characterById(id)?.name}
              </button>
            ))}
            {!pets.length && <span className="text-sm text-stone-500">ยังไม่มีสัตว์วิเศษ — ขึ้นเลเวลได้ไข่ เปิดไข่เพื่อสะสม</span>}
          </Group>
          <Group label="อุปกรณ์มือซ้าย (ได้จากการเปิดไข่)">
            <button type="button" aria-pressed={cfg.offhand === 'none'} className={chip(cfg.offhand === 'none')} onClick={() => set({ offhand: 'none' })}>
              ไม่ถือ
            </button>
            {OFFHAND_IDS.map((h) =>
              items.has(`offhand:${h}`) ? (
                <button key={h} type="button" aria-pressed={cfg.offhand === h} className={chip(cfg.offhand === h)} onClick={() => set({ offhand: h })}>
                  {OFFHAND_ITEMS[h].label}
                </button>
              ) : (
                <Locked key={h} label={OFFHAND_ITEMS[h].label} />
              ),
            )}
          </Group>
          {(
            [
              ['shirtColor', 'สีเสื้อ'],
              ['pantsColor', cfg.gender === 'f' ? 'สีกระโปรง' : cfg.job === 'thobe' ? 'สีชุดยาว' : 'สีกางเกง'],
              ['shoesColor', 'สีรองเท้า'],
            ] as const
          ).map(([k, label]) => (
            <Group key={k} label={label}>
              <button type="button" aria-pressed={(cfg[k] ?? -1) < 0} className={chip((cfg[k] ?? -1) < 0)} onClick={() => set({ [k]: -1 })}>
                ตามชุด
              </button>
              {OUTFIT_COLORS.map((c, i) => (
                <button key={c} type="button" aria-label={`${label} ${OUTFIT_COLOR_NAMES[i]}`} aria-pressed={cfg[k] === i} className={swatch(cfg[k] === i)} style={{ background: c }} onClick={() => set({ [k]: i })} />
              ))}
            </Group>
          ))}
          <Group label="เครื่องประดับ">
            <button type="button" aria-pressed={cfg.glasses} className={chip(cfg.glasses)} onClick={() => set({ glasses: !cfg.glasses })}>
              👓 แว่นตา
            </button>
            {cfg.gender === 'f' && (
              <button type="button" aria-pressed={cfg.longSkirt} className={chip(cfg.longSkirt)} onClick={() => set({ longSkirt: !cfg.longSkirt })}>
                👗 กระโปรงยาว
              </button>
            )}
          </Group>
        </Card>
        <ErrorBox message={error} />
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button type="button" variant="ghost" onClick={randomize}>
            🎲 สุ่ม
          </Button>
          <Button type="button" onClick={save} disabled={busy}>
            {saved ? '✓ บันทึกแล้ว' : 'บันทึกตัวละคร'}
          </Button>
        </div>
        <button type="button" className="text-sm text-stone-500" onClick={() => set(DEFAULT_AVATAR)}>
          กลับเป็นค่าเริ่มต้น
        </button>
      </section>
    </main>
  )
}
