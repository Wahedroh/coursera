import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { addMinutes, clipUrl, EVIDENCE_MINUTES, evidenceKinds, evidenceLabel, evidenceTotal, makeupStarted, missingEvidence, type EvidenceKind, type MakeupReportItem } from '../../shared/makeupReport'
import { isMeetLink, MAX_LINKS, type MakeupMode } from '../../shared/workload'
import { useFileViewer } from '../components/FileViewer'
import Icon from '../components/Icon'
import MakeupPdfButton from '../components/MakeupPdfButton'
import { readPhotoInfo } from '../lib/exif'
import { currentPlace, photoTime, stampImage, stampLines, type Place } from '../lib/stamp'
import { fileUrl, uploadImage } from '../lib/upload'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { MissedLines, ModeChip } from './TeacherMakeups'
import { useTeacherErrorHandler } from './useTeacherGuard'

/** ลิงก์ของคาบ (เพิ่มได้หลายลิงก์): ออนไลน์ = Meet · ออนไซต์ = คลิป YouTube ที่สอนวันนั้น */
const LINK = {
  online: {
    label: 'ลิงก์ Google Meet',
    item: 'ลิงก์',
    placeholder: 'https://meet.google.com/…',
    clean: (u: string) => (isMeetLink(u) ? u : null),
    wrong: 'ลิงก์ต้องขึ้นต้นด้วย https:// เช่น https://meet.google.com/…',
  },
  onsite: {
    label: 'ลิงก์ YouTube คลิปที่สอนวันนั้น',
    item: 'คลิป',
    placeholder: 'https://youtu.be/…',
    clean: clipUrl,
    wrong: 'ใช้ลิงก์ของคลิป YouTube เช่น https://youtu.be/…',
  },
}
function LinksField({ mode, links, busy, save }: { mode: MakeupMode; links: string[]; busy: boolean; save: (urls: string[]) => void }) {
  const { label, item, placeholder, clean, wrong } = LINK[mode]
  const [url, setUrl] = useState('')
  const value = url.trim()
  const link = clean(value)
  const problem = !value ? null : !link ? wrong : links.includes(link) ? `เพิ่ม${item}นี้ไว้แล้ว` : null
  // บันทึกสำเร็จ = ลิงก์อยู่ในรายการแล้ว → ล้างช่องให้วางลิงก์ถัดไป (ไม่สำเร็จ ลิงก์ยังอยู่ในช่อง)
  useEffect(() => setUrl((u) => (links.includes(clean(u.trim()) ?? '') ? '' : u)), [links, clean])
  return (
    <div className="flex flex-col gap-1">
      <label className="font-semibold" htmlFor="evidence-link">
        {label}
      </label>
      {links.length > 0 && (
        <ol className="flex flex-col" data-testid="links">
          {links.map((u, i) => (
            <li key={u} className="flex items-center gap-3 border-b border-line">
              <a href={u} target="_blank" rel="noreferrer" className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
                <b className="shrink-0">
                  {item} {i + 1}
                </b>
                <span className="truncate text-sm underline">{u.replace('https://', '')}</span>
              </a>
              <button
                type="button"
                aria-label={`ลบ${item} ${i + 1}`}
                className="min-h-11 px-2 text-sm text-rose-700 underline"
                disabled={busy}
                onClick={() => window.confirm(`ลบ${item} ${i + 1}?`) && save(links.filter((x) => x !== u))}
              >
                ลบ
              </button>
            </li>
          ))}
        </ol>
      )}
      {links.length < MAX_LINKS ? (
        <form
          className="flex gap-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (link && !problem) save([...links, link])
          }}
        >
          <input
            id="evidence-link"
            type="url"
            className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-white px-3"
            placeholder={links.length ? `วาง${item === 'คลิป' ? 'ลิงก์คลิป' : item}ถัดไป` : placeholder}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button type="submit" variant={value ? 'primary' : 'ghost'} disabled={busy || !link || !!problem}>
            เพิ่ม
          </Button>
        </form>
      ) : (
        <p className="text-sm text-stone-600">
          ใส่ได้สูงสุด {MAX_LINKS} {item}ต่อคาบ
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-rose-700">
          {problem}
        </p>
      )}
    </div>
  )
}

const NO_PLACE = {
  denied: 'แนบรูปแล้ว แต่ไม่มีพิกัด เพราะยังไม่ได้อนุญาตให้เว็บนี้ใช้ตำแหน่ง เปิดที่ การตั้งค่า > ความเป็นส่วนตัว > บริการหาตำแหน่ง แล้วถ่ายใหม่',
  unavailable: 'แนบรูปแล้ว แต่ไม่มีพิกัด เพราะเครื่องหาตำแหน่งไม่เจอ ลองถ่ายใหม่ใกล้หน้าต่างหรือที่โล่ง',
  old: 'แนบรูปแล้ว แต่ไม่มีพิกัด เพราะรูปนี้ไม่มีพิกัดติดมา ถ้ากด “ถ่ายรูป” จากหน้านี้ จะใช้ตำแหน่งตอนถ่าย',
}
/** แปะเวลาถ่าย (และพิกัดตอนถ่าย เมื่อสอนที่โรงเรียน) ลงในรูป */
async function stamped(file: File, mode: MakeupMode, camera: boolean): Promise<{ blob: Blob; note: string | null }> {
  const info = await readPhotoInfo(file)
  const time = photoTime(info, file.lastModified, camera, Date.now())
  const online = mode === 'online'
  let place: Place | null = null
  let note: string | null = null
  if (!online) {
    const found = info.lat !== null && info.lng !== null ? { lat: info.lat, lng: info.lng, accuracy: null } : time.live ? await currentPlace() : 'old'
    if (typeof found === 'string') note = NO_PLACE[found]
    else place = found
  }
  return { blob: await stampImage(file, stampLines(time, online ? 'แคปเมื่อ' : 'ถ่ายเมื่อ', place), online), note }
}

function PhotoButton({ label, name, camera, primary, disabled, onPick }: { label: string; name: string; camera?: boolean; primary: boolean; disabled: boolean; onPick: (file: File) => void }) {
  return (
    <label
      className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-3 py-2 font-bold focus-within:outline-2 focus-within:outline-offset-2 ${primary ? 'bg-board text-white' : 'border-2 border-line bg-white'} ${disabled ? 'opacity-60' : ''}`}
    >
      <Icon n={camera ? 'camera' : 'image'} /> {label}
      <input
        type="file"
        accept="image/*"
        capture={camera ? 'environment' : undefined}
        className="sr-only"
        aria-label={name}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onPick(file)
        }}
      />
    </label>
  )
}

/** หลักฐานของคาบสอนชดหนึ่งครั้ง (แจ้งเตือนเปิดมาที่หน้านี้) */
export default function TeacherMakeupDetail() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [m, setM] = useState<MakeupReportItem | null>(null)
  const [busy, setBusy] = useState<EvidenceKind | 'link' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<{ kind: EvidenceKind; text: string } | null>(null)
  const viewer = useFileViewer()
  const fail = useCallback((e: unknown) => setError(handle(e)), [handle])
  useEffect(() => {
    setM(null)
    api<MakeupReportItem>(`/api/teacher/makeup-report/${id}`)
      .then(setM)
      .catch(fail)
  }, [id, fail])

  async function run(what: EvidenceKind | 'link', work: () => Promise<MakeupReportItem>) {
    setBusy(what)
    setError(null)
    setNote(null)
    try {
      setM(await work())
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }
  const saveLink = (path: 'meet' | 'video', body: object) => void run('link', () => api<MakeupReportItem>(`/api/teacher/makeup-report/${id}/${path}`, { method: 'PUT', body }))
  const attach = (kind: EvidenceKind, mode: MakeupMode, file: File, camera: boolean) =>
    void run(kind, async () => {
      const { blob, note } = await stamped(file, mode, camera)
      const key = await uploadImage(blob, 'evidence')
      const saved = await api<MakeupReportItem>(`/api/teacher/makeup-report/${id}/evidence/${kind}`, { method: 'PUT', body: { key } })
      if (note) setNote({ kind, text: note })
      return saved
    })
  const remove = (kind: EvidenceKind) => window.confirm('ลบรูปนี้?') && void run(kind, () => api<MakeupReportItem>(`/api/teacher/makeup-report/${id}/evidence/${kind}`, { method: 'DELETE' }))

  const missing = m ? missingEvidence(m) : []
  const hint = (k: EvidenceKind) =>
    !m ? '' : k === 'start' ? `ราว ${addMinutes(m.start, EVIDENCE_MINUTES)} น.` : k === 'end' ? `ราว ${addMinutes(m.end, -EVIDENCE_MINUTES)} น.` : 'แคปแชตที่ส่งลิงก์ให้นักเรียน ให้เห็นว่าสอนรวมกี่ชั่วโมง'

  return (
    <TeacherLayout>
      <Link to={m ? `/teacher/makeups?month=${m.date.slice(0, 7)}` : '/teacher/makeups'} className="inline-flex min-h-11 items-center self-start text-sm">
        ← สรุปสอนชดเชย
      </Link>
      <ErrorBox message={error} />
      {!m && !error && <Loading />}
      {m && (
        <>
          <Card className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="mr-auto text-xl font-extrabold">{m.className}</h1>
              <ModeChip m={m} />
            </div>
            <MissedLines m={m} />
          </Card>
          <Card className="flex flex-col gap-4 p-4" data-testid="evidence">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="mr-auto text-lg font-extrabold">หลักฐาน</h2>
              <b className={missing.length ? 'text-amber-800' : 'text-ok'} data-testid="evidence-count">
                {missing.length ? `${evidenceTotal(m.mode) - missing.length}/${evidenceTotal(m.mode)}` : '✓ ครบ'}
              </b>
            </div>
            <LinksField
              key={m.id}
              mode={m.mode}
              links={m.mode === 'online' ? m.meetUrls : m.videoUrls}
              busy={busy === 'link'}
              save={(urls) => (m.mode === 'online' ? saveLink('meet', { meetUrls: urls }) : saveLink('video', { videoUrls: urls }))}
            />
            <p className="text-sm text-stone-600">{m.mode === 'online' ? 'ระบบแปะวันเวลาที่แคปใต้รูปให้เอง' : 'ระบบแปะวันเวลาและพิกัดที่ถ่ายลงในรูปให้เอง'}</p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {evidenceKinds(m.mode).map((k) => {
                const key = m.evidence[k]
                const name = evidenceLabel(k, m.mode)
                return (
                  <li key={k} className="flex flex-col gap-2" data-testid={`evidence-${k}`}>
                    <div>
                      <b className="block">{name}</b>
                      <span className="text-sm text-stone-600">{hint(k)}</span>
                    </div>
                    {key ? (
                      <button type="button" aria-label={`ดูรูป ${name}`} onClick={() => viewer.open({ key, title: name })}>
                        <img src={fileUrl(key)} alt={name} className="h-48 w-full rounded-xl border-2 border-line bg-stone-100 object-contain" />
                      </button>
                    ) : null}
                    <div className="flex items-center gap-3">
                      {busy === k ? (
                        <span role="status" className="flex min-h-11 flex-1 items-center justify-center font-bold">
                          กำลังแนบ…
                        </span>
                      ) : (
                        <>
                          {m.mode === 'onsite' && (
                            <PhotoButton camera label={key ? 'ถ่ายใหม่' : 'ถ่ายรูป'} name={`ถ่าย ${name}`} primary={!key} disabled={busy !== null} onPick={(f) => attach(k, m.mode, f, true)} />
                          )}
                          <PhotoButton label={key && m.mode === 'online' ? 'เปลี่ยนรูป' : 'เลือกรูป'} name={`แนบ ${name}`} primary={!key && m.mode === 'online'} disabled={busy !== null} onPick={(f) => attach(k, m.mode, f, false)} />
                        </>
                      )}
                      {key && (
                        <button type="button" aria-label={`ลบ ${name}`} className="min-h-11 text-sm text-rose-700 underline" disabled={busy !== null} onClick={() => remove(k)}>
                          ลบ
                        </button>
                      )}
                    </div>
                    {note?.kind === k && (
                      <p role="alert" className="text-sm text-amber-800">
                        {note.text}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          </Card>
          {(makeupStarted(m) || missing.length < evidenceTotal(m.mode)) && (
            <Card className="flex flex-col gap-2 p-4">
              <h2 className="text-lg font-extrabold">ส่งผู้ดูแล</h2>
              <p className="text-sm text-stone-600">PDF หนึ่งหน้า มีรายละเอียด จำนวนนักเรียน และรูปหลักฐานอยู่ในไฟล์{missing.length ? ` ตอนนี้ยังขาด ${missing.join(', ')}` : ''}</p>
              <MakeupPdfButton items={[m]} fileName={`สอนชดเชย-${m.className}-${m.date}.pdf`.replace(/[\\/:*?"<>|]/g, ' ')} label="สร้าง PDF" />
            </Card>
          )}
        </>
      )}
      {viewer.viewer}
    </TeacherLayout>
  )
}
