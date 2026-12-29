import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { addMinutes, clipUrl, EVIDENCE_MINUTES, evidenceKinds, evidenceLabel, evidenceTotal, makeupStarted, MAX_CLIPS, missingEvidence, type EvidenceKind, type MakeupReportItem } from '../../shared/makeupReport'
import { useFileViewer } from '../components/FileViewer'
import Icon from '../components/Icon'
import MakeupPdfButton from '../components/MakeupPdfButton'
import { resizeImage } from '../lib/image'
import { fileUrl, uploadImage } from '../lib/upload'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { MissedLines, ModeChip } from './TeacherMakeups'
import { useTeacherErrorHandler } from './useTeacherGuard'

const linkInput = 'min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-white px-3'

/** ออนไลน์: ลิงก์ Meet ลิงก์เดียว */
function MeetField({ saved, busy, save }: { saved: string; busy: boolean; save: (url: string) => void }) {
  const [url, setUrl] = useState(saved)
  const same = url.trim() === saved
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault()
        save(url.trim())
      }}
    >
      <label className="font-semibold" htmlFor="meet">
        ลิงก์ Google Meet
      </label>
      <div className="flex gap-2">
        <input id="meet" type="url" className={linkInput} placeholder="https://meet.google.com/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button type="submit" variant={same ? 'ghost' : 'primary'} disabled={busy || same}>
          {saved && same ? '✓' : 'บันทึก'}
        </Button>
      </div>
    </form>
  )
}

/** ออนไซต์: คลิป YouTube ที่สอนวันนั้น (เพิ่มได้หลายคลิป) */
function ClipsField({ clips, busy, save }: { clips: string[]; busy: boolean; save: (urls: string[]) => void }) {
  const [url, setUrl] = useState('')
  const value = url.trim()
  const clip = clipUrl(value)
  const problem = !value ? null : !clip ? 'ใช้ลิงก์ของคลิป YouTube เช่น https://youtu.be/…' : clips.includes(clip) ? 'เพิ่มคลิปนี้ไว้แล้ว' : null
  // บันทึกสำเร็จ = คลิปอยู่ในรายการแล้ว → ล้างช่องให้วางลิงก์ถัดไป (ไม่สำเร็จ ลิงก์ยังอยู่ในช่อง)
  useEffect(() => setUrl((u) => (clips.includes(clipUrl(u) ?? '') ? '' : u)), [clips])
  return (
    <div className="flex flex-col gap-1">
      <label className="font-semibold" htmlFor="clip">
        ลิงก์ YouTube คลิปที่สอนวันนั้น
      </label>
      {clips.length > 0 && (
        <ol className="flex flex-col" data-testid="clips">
          {clips.map((u, i) => (
            <li key={u} className="flex items-center gap-3 border-b border-line">
              <a href={u} target="_blank" rel="noreferrer" className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
                <b className="shrink-0">คลิป {i + 1}</b>
                <span className="truncate text-sm underline">{u.replace('https://', '')}</span>
              </a>
              <button type="button" aria-label={`ลบคลิป ${i + 1}`} className="min-h-11 px-2 text-sm text-rose-700 underline" disabled={busy} onClick={() => window.confirm(`ลบคลิป ${i + 1}?`) && save(clips.filter((x) => x !== u))}>
                ลบ
              </button>
            </li>
          ))}
        </ol>
      )}
      {clips.length < MAX_CLIPS ? (
        <form
          className="flex gap-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (clip && !problem) save([...clips, clip])
          }}
        >
          <input id="clip" type="url" className={linkInput} placeholder={clips.length ? 'วางลิงก์คลิปถัดไป' : 'https://youtu.be/…'} value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button type="submit" variant={value ? 'primary' : 'ghost'} disabled={busy || !clip || !!problem}>
            เพิ่ม
          </Button>
        </form>
      ) : (
        <p className="text-sm text-stone-600">ใส่ได้สูงสุด {MAX_CLIPS} คลิปต่อคาบ</p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-rose-700">
          {problem}
        </p>
      )}
    </div>
  )
}

/** หลักฐานของคาบสอนชดหนึ่งครั้ง (แจ้งเตือนเปิดมาที่หน้านี้) */
export default function TeacherMakeupDetail() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [m, setM] = useState<MakeupReportItem | null>(null)
  const [busy, setBusy] = useState<EvidenceKind | 'link' | null>(null)
  const [error, setError] = useState<string | null>(null)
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
    try {
      setM(await work())
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }
  const saveLink = (path: 'meet' | 'video', body: object) => void run('link', () => api<MakeupReportItem>(`/api/teacher/makeup-report/${id}/${path}`, { method: 'PUT', body }))
  const attach = (kind: EvidenceKind, file: File | undefined) =>
    file &&
    void run(kind, async () => {
      const key = await uploadImage(await resizeImage(file), 'evidence')
      return api<MakeupReportItem>(`/api/teacher/makeup-report/${id}/evidence/${kind}`, { method: 'PUT', body: { key } })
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
            {m.mode === 'online' ? (
              <MeetField key={m.id} saved={m.meetUrl ?? ''} busy={busy === 'link'} save={(meetUrl) => saveLink('meet', { meetUrl })} />
            ) : (
              <ClipsField key={m.id} clips={m.videoUrls} busy={busy === 'link'} save={(videoUrls) => saveLink('video', { videoUrls })} />
            )}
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
                      <label className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-2 font-bold focus-within:outline-2 focus-within:outline-offset-2 ${key ? 'border-2 border-line bg-white' : 'bg-board text-white'} ${busy ? 'opacity-60' : ''}`}>
                        <Icon n="camera" /> {busy === k ? 'กำลังแนบ…' : key ? 'เปลี่ยนรูป' : 'ถ่าย / เลือกรูป'}
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          aria-label={`แนบ ${name}`}
                          disabled={busy !== null}
                          onChange={(e) => {
                            attach(k, e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                      </label>
                      {key && (
                        <button type="button" aria-label={`ลบ ${name}`} className="min-h-11 text-sm text-rose-700 underline" disabled={busy !== null} onClick={() => remove(k)}>
                          ลบ
                        </button>
                      )}
                    </div>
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
