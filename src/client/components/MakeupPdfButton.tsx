import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MakeupReportItem } from '../../shared/makeupReport'
import { buildMakeupPdf } from '../lib/makeupPdf'
import { isIos } from '../lib/pwa'
import { shareFile } from '../lib/saveFile'
import { Button } from '../ui'
import Icon from './Icon'
import MakeupSheets from './MakeupSheets'

const teacherName = () => {
  try {
    return (localStorage.getItem('weeklySummaryName') ?? '').trim()
  } catch {
    return ''
  }
}
const canShare = (f: File) => typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })

/** สร้าง PDF (มีรูปหลักฐานในไฟล์) → ส่งต่อทางแอปอื่น เช่น LINE หรือบันทึกลงเครื่อง */
export default function MakeupPdfButton({ items, title, fileName, label, variant }: { items: MakeupReportItem[]; title?: string; fileName: string; label: string; variant?: 'primary' | 'ghost' }) {
  const [building, setBuilding] = useState(false)
  const [progress, setProgress] = useState('')
  const [file, setFile] = useState<{ file: File; url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sheets = useRef<HTMLDivElement>(null)
  // ข้อมูลเปลี่ยน (แนบรูปเพิ่ม/เปลี่ยนเดือน) → ไฟล์เดิมใช้ไม่ได้แล้ว
  const version = JSON.stringify(items)
  useEffect(() => {
    setFile(null)
    setError(null)
  }, [version])
  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file])
  useEffect(() => {
    if (!building || !sheets.current) return
    let live = true
    buildMakeupPdf(sheets.current, fileName, (i, n) => live && setProgress(n > 1 ? ` หน้า ${i + 1}/${n}` : ''))
      .then((f) => live && setFile({ file: f, url: URL.createObjectURL(f) }))
      .catch((e: unknown) => {
        console.error(e)
        if (live) setError('สร้าง PDF ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่')
      })
      .finally(() => live && setBuilding(false))
    return () => {
      live = false
    }
    // สร้างครั้งเดียวต่อการกด
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [building])

  return (
    <div className="flex flex-col gap-2">
      {file ? (
        <div className="flex flex-wrap items-center gap-2" role="status">
          <b className="text-sm text-ok">✓ PDF พร้อมแล้ว</b>
          {canShare(file.file) && (
            <Button type="button" onClick={() => void shareFile(file.file).then((ok) => !ok && setError('เปิดเมนูแชร์ไม่ได้ ลองอีกครั้ง'))}>
              ส่งต่อ / บันทึก PDF
            </Button>
          )}
          {!(isIos() && canShare(file.file)) && (
            <a href={file.url} download={fileName} className="inline-flex min-h-11 items-center rounded-2xl border-2 border-line bg-white px-4 font-bold">
              ดาวน์โหลด PDF
            </a>
          )}
        </div>
      ) : (
        <Button type="button" variant={variant} disabled={building || !items.length} onClick={() => (setError(null), setProgress(''), setBuilding(true))}>
          {building ? (
            `กำลังสร้าง PDF${progress}…`
          ) : (
            <>
              <Icon n="download" /> {label}
            </>
          )}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      {building &&
        createPortal(
          <div aria-hidden style={{ position: 'fixed', top: 0, left: -10000 }}>
            <MakeupSheets ref={sheets} items={items} title={title} teacher={teacherName()} />
          </div>,
          document.body,
        )}
    </div>
  )
}
