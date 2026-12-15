import { useEffect, useState } from 'react'
import { hasMath, splitMath } from '../../shared/math'

type Katex = typeof import('katex').default
let katexPromise: Promise<Katex> | null = null
/** โหลด KaTeX (และ CSS/ฟอนต์) เฉพาะตอนมีสูตรจริง — หน้าอื่นไม่ต้องโหลด */
function loadKatex(): Promise<Katex> {
  katexPromise ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => m.default)
  return katexPromise
}

/** แสดงข้อความที่มีสูตร LaTeX ($...$, $$...$$, \(...\), \[...\]) · ไม่มีสูตร = ข้อความธรรมดา */
export default function MathText({ text }: { text: string }) {
  const math = hasMath(text)
  const [katex, setKatex] = useState<Katex | null>(null)
  useEffect(() => {
    if (!math || katex) return
    let alive = true
    loadKatex().then((k) => alive && setKatex(() => k), () => {})
    return () => {
      alive = false
    }
  }, [math, katex])
  if (!math) return <>{text}</>
  return (
    <>
      {splitMath(text).map((p, i) => {
        if (p.type === 'text') return <span key={i}>{p.value}</span>
        if (!katex) return <span key={i}>{p.display ? `$$${p.value}$$` : `$${p.value}$`}</span>
        const html = katex.renderToString(p.value, { displayMode: p.display, throwOnError: false, trust: false, strict: 'ignore', output: 'htmlAndMathml' })
        return <span key={i} data-testid="math" className={p.display ? 'block max-w-full overflow-x-auto' : undefined} dangerouslySetInnerHTML={{ __html: html }} />
      })}
    </>
  )
}
