import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { addMinutes, EVIDENCE_MINUTES, evidenceKinds, evidenceLabel, evidenceTotal, makeupStarted, missingEvidence, type EvidenceKind, type MakeupReportItem } from '../../shared/makeupReport'
import { useFileViewer } from '../components/FileViewer'
import Icon from '../components/Icon'
import MakeupPdfButton from '../components/MakeupPdfButton'
import { resizeImage } from '../lib/image'
import { fileUrl, uploadImage } from '../lib/upload'
import { Button, Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import { MissedLines, ModeChip } from './TeacherMakeups'
import { useTeacherErrorHandler } from './useTeacherGuard'

/** หลักฐานของคาบสอนชดหนึ่งครั้ง (แจ้งเตือนเปิดมาที่หน้านี้) */
export default function TeacherMakeupDetail() {
  const { id = '' } = useParams()
  const handle = useTeacherErrorHandler()
  const [m, setM] = useState<MakeupReportItem | null>(null)
  const [meet, setMeet] = useState('')
  const [busy, setBusy] = useState<EvidenceKind | 'meet' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const viewer = useFileViewer()
  const fail = useCallback((e: unknown) => setError(handle(e)), [handle])
  useEffect(() => {
    setM(null)
    api<MakeupReportItem>(`/api/teacher/makeup-report/${id}`)
      .then((r) => {
        setM(r)
        setMeet(r.meetUrl ?? '')
      })
      .catch(fail)
  }, [id, fail])

  async function run(what: EvidenceKind | 'meet', work: () => Promise<MakeupReportItem>) {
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
            {m.mode === 'online' && (
              <form
                className="flex flex-col gap-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run('meet', () => api<MakeupReportItem>(`/api/teacher/makeup-report/${id}/meet`, { method: 'PUT', body: { meetUrl: meet } }))
                }}
              >
                <label className="font-semibold" htmlFor="meet">
                  ลิงก์ Google Meet
                </label>
                <div className="flex gap-2">
                  <input id="meet" type="url" className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-white px-3" placeholder="https://meet.google.com/…" value={meet} onChange={(e) => setMeet(e.target.value)} />
                  <Button type="submit" variant={meet.trim() === (m.meetUrl ?? '') ? 'ghost' : 'primary'} disabled={busy === 'meet' || meet.trim() === (m.meetUrl ?? '')}>
                    {m.meetUrl && meet.trim() === m.meetUrl ? '✓' : 'บันทึก'}
                  </Button>
                </div>
              </form>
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
