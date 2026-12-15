/**
 * แยกสูตร LaTeX ออกจากข้อความโจทย์/ตัวเลือก (แสดงด้วย KaTeX ฝั่งหน้าเว็บ)
 * - `$...$` หรือ `\(...\)` = สูตรในบรรทัด · `$$...$$` หรือ `\[...\]` = สูตรแยกบรรทัด
 * - `\$` = เครื่องหมาย $ ธรรมดา
 * - กันราคาเงิน ($5 และ $10): `$` เปิดต้องไม่ตามด้วยช่องว่าง · `$` ปิดต้องไม่อยู่หลังช่องว่างและไม่ตามด้วยตัวเลข
 */
export type MathPart = { type: 'text'; value: string } | { type: 'math'; value: string; display: boolean }

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c)

/** หา `$` ปิดของสูตรในบรรทัดที่เปิดที่ตำแหน่ง i (ชี้ที่ `$`) · ไม่เจอ = -1 */
function closeInline(s: string, i: number): number {
  if (isSpace(s[i + 1]) || s[i + 1] === '$') return -1
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') {
      j++
      continue
    }
    if (s[j] !== '$') continue
    if (!isSpace(s[j - 1]) && !/[0-9]/.test(s[j + 1] ?? '')) return j
    return -1
  }
  return -1
}

export function splitMath(s: string): MathPart[] {
  const out: MathPart[] = []
  let text = ''
  const pushMath = (value: string, display: boolean) => {
    if (text) out.push({ type: 'text', value: text })
    text = ''
    out.push({ type: 'math', value, display })
  }
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (c === '\\' && s[i + 1] === '$') {
      text += '$'
      i += 2
      continue
    }
    if (c === '\\' && (s[i + 1] === '(' || s[i + 1] === '[')) {
      const end = s.indexOf(s[i + 1] === '(' ? '\\)' : '\\]', i + 2)
      if (end > i + 2) {
        pushMath(s.slice(i + 2, end).trim(), s[i + 1] === '[')
        i = end + 2
        continue
      }
    }
    if (c === '$' && s[i + 1] === '$') {
      const end = s.indexOf('$$', i + 2)
      if (end > i + 2) {
        pushMath(s.slice(i + 2, end).trim(), true)
        i = end + 2
        continue
      }
    }
    if (c === '$') {
      const end = closeInline(s, i)
      if (end > 0) {
        pushMath(s.slice(i + 1, end), false)
        i = end + 1
        continue
      }
    }
    text += c
    i++
  }
  if (text || out.length === 0) out.push({ type: 'text', value: text })
  return out
}

export const hasMath = (s: string) => splitMath(s).some((p) => p.type === 'math')
