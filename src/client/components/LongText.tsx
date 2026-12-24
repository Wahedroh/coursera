import { useEffect, useRef, useState } from 'react'

/** ข้อความหลายบรรทัด: ยาวเกิน 4 บรรทัด (วัดจากจอจริง) ย่อไว้ มีปุ่ม "อ่านเพิ่มเติม" / "ย่อ" */
export default function LongText({ text, className = '' }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  useEffect(() => {
    const el = ref.current
    // ตอนเปิดเต็มไม่มีส่วนที่ล้น จึงวัดเฉพาะตอนย่อ
    if (!el || open) return
    let live = true
    const measure = () => live && setLong(el.scrollHeight > el.clientHeight + 1)
    measure()
    void document.fonts?.ready.then(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      live = false
      ro.disconnect()
    }
  }, [text, open])

  function toggle() {
    setOpen(!open)
    // ย่อจากท้ายข้อความยาว: พากลับมาที่ต้นข้อความ
    if (open) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'nearest' }))
  }
  return (
    <div className="flex flex-col items-start">
      <p ref={ref} className={`w-full whitespace-pre-line break-words ${open ? '' : 'line-clamp-4'} ${className}`}>
        {text}
      </p>
      {long && (
        <button type="button" aria-expanded={open} onClick={toggle} className="py-1.5 text-sm font-bold text-sky-700 underline">
          {open ? 'ย่อ' : 'อ่านเพิ่มเติม'}
        </button>
      )}
    </div>
  )
}
