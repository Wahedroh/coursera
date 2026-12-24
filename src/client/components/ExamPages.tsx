import { resizeImage } from '../lib/image'
import { pdfToImages } from '../lib/pdfPages'
import { fileUrl, uploadImage, type UploadKind } from '../lib/upload'
import Icon from './Icon'

/** หน้าข้อสอบจากไฟล์ PDF/รูป (PDF แปลงเป็นรูปในเครื่องครู) */
export function ExamPageFiles({ pageKeys, kind, note, onAdd, onRemove, onBusy, onError }: { pageKeys: string[]; kind: UploadKind; note: string; onAdd: (keys: string[]) => void; onRemove: (key: string) => void; onBusy: (msg: string | null) => void; onError: (e: unknown) => void }) {
  async function add(files: File[]) {
    if (!files.length) return
    try {
      const keys: string[] = []
      for (const f of files) {
        const blobs = f.type === 'application/pdf' ? (onBusy('กำลังแปลง PDF เป็นรูป…'), await pdfToImages(f)) : [await resizeImage(f, 1600, 0.85)]
        for (const b of blobs) {
          onBusy(`กำลังอัปโหลดหน้า ${keys.length + 1}${blobs.length > 1 ? `/${blobs.length}` : ''}…`)
          keys.push(await uploadImage(b, kind))
        }
      }
      onAdd(keys)
    } catch (e) {
      onError(e)
    } finally {
      onBusy(null)
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <label className="rounded-xl border-2 border-line bg-white px-3 py-1.5 text-sm font-semibold cursor-pointer">
          <Icon n="import" /> เพิ่มหน้าข้อสอบ (PDF หรือรูป)
          <input
            type="file"
            accept="application/pdf,image/*"
            multiple
            className="sr-only"
            aria-label="ไฟล์ข้อสอบ"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ''
              void add(files)
            }}
          />
        </label>
        <span className="text-xs text-stone-500">
          {pageKeys.length} หน้า · {note}
        </span>
      </div>
      <div className="flex gap-2 overflow-x-auto pt-2">
        {pageKeys.map((k, i) => (
          <div key={k} className="relative shrink-0">
            <img src={fileUrl(k)} alt={`หน้า ${i + 1}`} className="h-32 rounded border border-line" />
            <button type="button" aria-label={`ลบหน้า ${i + 1}`} className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-red-600 text-xs text-white" onClick={() => onRemove(k)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </>
  )
}

/** ตารางแตะเฉลย (-1 = ยังไม่ใส่) · free = ข้อที่ไม่ใส่ให้คะแนนฟรี */
export function AnswerKeyGrid({ answers, letters, free, onChange }: { answers: number[]; letters: readonly string[]; free?: boolean; onChange: (answers: number[]) => void }) {
  return (
    <fieldset className="grid gap-1 sm:grid-cols-2 lg:grid-cols-4" aria-label="เฉลย">
      {answers.map((a, i) => (
        <div key={i} className="flex items-center gap-1 text-sm">
          <b className="w-7 text-right">{i + 1}</b>
          {letters.map((l, k) => (
            <button key={l} type="button" aria-label={`เฉลยข้อ ${i + 1} ${l}`} aria-pressed={a === k} onClick={() => onChange(answers.map((x, j) => (j === i ? (x === k ? -1 : k) : x)))} className={`h-7 w-7 rounded-full border-2 text-xs font-bold ${a === k ? 'border-board bg-board text-white' : 'border-line bg-white'}`}>
              {l}
            </button>
          ))}
          {a < 0 && free && <span className="text-xs font-bold text-amber-800">🎁 ฟรี</span>}
          {a < 0 && !free && <span className="text-xs font-bold text-red-700">ยังไม่ใส่</span>}
        </div>
      ))}
    </fieldset>
  )
}
