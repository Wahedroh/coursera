import { useEffect, useRef, useState } from 'react'
import { hasShareSheet, shareFile } from '../lib/saveFile'
import Icon from './Icon'

/** สร้าง PDF แล้วให้ครูเปิดไฟล์ไปพิมพ์ · version เปลี่ยน (เลือกคน/จำนวนข้อใหม่) = ไฟล์เดิมใช้ไม่ได้แล้ว */
export default function SheetPdfButton({ version, pages, make }: { version: string; pages: number; make: (onPage: (done: number, total: number) => void) => Promise<File> }) {
  const [progress, setProgress] = useState<string | null>(null)
  const [file, setFile] = useState<{ file: File; url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef(0)
  useEffect(() => {
    run.current++
    setProgress(null)
    setFile(null)
    setError(null)
  }, [version])
  useEffect(() => () => void run.current++, [])
  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file])

  async function start() {
    const me = ++run.current
    setError(null)
    setProgress('')
    try {
      const f = await make((i, n) => me === run.current && setProgress(n > 1 ? ` ${i + 1}/${n}` : ''))
      if (me === run.current) setFile({ file: f, url: URL.createObjectURL(f) })
    } catch (e) {
      console.error(e)
      if (me === run.current) setError('สร้าง PDF ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่')
    } finally {
      if (me === run.current) setProgress(null)
    }
  }

  const main = 'inline-flex min-h-11 items-center gap-1 rounded-xl bg-board text-white px-4 py-2 font-bold disabled:opacity-40'
  return (
    <>
      {!file && (
        <button type="button" className={main} disabled={!pages || progress !== null} onClick={() => void start()}>
          {progress !== null ? (
            `กำลังสร้าง PDF${progress}…`
          ) : (
            <>
              <Icon n="printer" /> สร้าง PDF เพื่อพิมพ์{pages > 0 && ` ${pages} แผ่น`}
            </>
          )}
        </button>
      )}
      {file &&
        (hasShareSheet() ? (
          <button type="button" className={main} onClick={() => void shareFile(file.file).then((ok) => !ok && setError('เปิดเมนูแชร์ไม่ได้ ลองอีกครั้ง'))}>
            <Icon n="printer" /> พิมพ์ / บันทึก PDF
          </button>
        ) : (
          <a href={file.url} download={file.file.name} className={main}>
            <Icon n="download" /> ดาวน์โหลด PDF
          </a>
        ))}
      {file && (
        <p role="status" className="w-full text-sm font-semibold text-board">
          ✓ PDF {pages} แผ่นพร้อมแล้ว · {hasShareSheet() ? 'แตะปุ่มแล้วเลือก “พิมพ์”' : 'ดาวน์โหลด เปิดไฟล์ แล้วสั่งพิมพ์จากไฟล์นั้น'}
        </p>
      )}
      {error && (
        <p role="alert" className="w-full text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
    </>
  )
}
