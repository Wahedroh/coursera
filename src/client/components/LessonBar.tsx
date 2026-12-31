/** แถบความคืบหน้าของเนื้อหา */
export default function LessonBar({ done, total }: { done: number; total: number }) {
  return (
    <span className="block h-2.5 overflow-hidden rounded-full bg-stone-200" role="img" aria-label={`เรียนแล้ว ${done} จาก ${total} หัวข้อ`}>
      <span className="block h-full rounded-full bg-ok" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </span>
  )
}
