import type { StudentProfile } from './studentProfile'

const dmy = (d: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(`${d}T00:00:00Z`))

/**
 * ข้อความสรุปรายบุคคลถึงผู้ปกครอง (ครูคัดลอกไปส่งเอง — ระบบไม่ส่งออกไปไหน)
 * ไม่ใส่ข้อมูลเกม/EXP · ใส่เฉพาะการมาเรียน งาน สอบ คะแนนรวม และข้อแนะนำ
 */
export function parentSummaryText(p: StudentProfile, teacher: string): string {
  const a = p.attendance
  const lines: string[] = [`เรียนผู้ปกครองของ ${p.student.name} (${p.student.className})`, `สรุปการเรียน เทอม ${p.term.name}`, '']
  if (a.records) {
    const extra = [a.late && `สาย ${a.late}`, a.sick && `ป่วย ${a.sick}`, a.leave && `ลา ${a.leave}`, a.absent && `ขาด ${a.absent}`].filter(Boolean).join(' · ')
    lines.push(`• การมาเรียน: มา ${a.present + a.late}/${a.records} ครั้ง${a.pct !== null ? ` (${a.pct}%)` : ''}${extra ? ` · ${extra}` : ''}`)
    if (a.absentDates.length) lines.push(`  ขาดวันที่ ${a.absentDates.slice(-5).map(dmy).join(', ')}${a.absentDates.length > 5 ? ' …' : ''}`)
  }
  if (p.assignments.due) {
    lines.push(`• งาน: ส่งแล้ว ${p.assignments.done}/${p.assignments.due} ชิ้น${p.assignments.late ? ` (ส่งช้า ${p.assignments.late})` : ''}`)
    if (p.assignments.missing.length) lines.push(`  ยังค้างส่ง: ${p.assignments.missing.slice(0, 5).map((m) => m.title).join(', ')}${p.assignments.missing.length > 5 ? ` และอีก ${p.assignments.missing.length - 5} ชิ้น` : ''}`)
  }
  const exams = p.exams.list.filter((e) => e.score !== null || e.absent)
  if (exams.length) {
    lines.push(`• สอบ: ${exams.length} ครั้ง${p.exams.avgPct !== null ? ` · เฉลี่ย ${p.exams.avgPct}%` : ''}${p.exams.absent ? ` · ขาดสอบ ${p.exams.absent} ครั้ง` : ''}`)
    for (const e of exams.slice(-3)) lines.push(`  ${e.title}: ${e.absent ? 'ขาดสอบ' : `${e.score}/${e.maxScore}`}`)
  }
  if (p.grade && p.grade.maxTotal > 0) lines.push(`• คะแนนสะสมตอนนี้: ${p.grade.total}/${p.grade.maxTotal}${p.grade.grade ? ` (เกรดประมาณ ${p.grade.grade})` : ''}`)

  const tips: string[] = []
  if (p.assignments.missing.length) tips.push('ช่วยกำกับให้ส่งงานที่ค้าง')
  if (a.absent >= 3) tips.push('ช่วยดูแลให้มาเรียนสม่ำเสมอ')
  if (p.exams.absent) tips.push('ขาดสอบสามารถขอสอบย้อนหลังในแอปได้')
  if (p.exams.avgPct !== null && p.exams.avgPct < 50) tips.push('ควรทบทวนเพิ่มเติมที่บ้าน')
  lines.push('')
  lines.push(tips.length ? `ข้อแนะนำ: ${tips.join(' · ')}` : 'โดยรวมตั้งใจเรียนดี ขอบคุณผู้ปกครองที่ช่วยสนับสนุนครับ')
  if (teacher.trim()) lines.push('', teacher.trim())
  return lines.join('\n')
}
