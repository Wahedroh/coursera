import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { closeParens, FILL_ERROR, FILL_TEXT_MAX, isPlain, parseAnswer, prettyAnswer, prettyUnit } from '../../shared/mathAnswer'
import MathText from './MathText'

/** แป้นคณิต: [ข้อความที่ใส่, ชื่อปุ่ม, หน้าปุ่ม (ไม่ใส่ = ข้อความที่ใส่)] */
const KEYS: [string, string, ReactNode?][] = [
  ['7', '7'], ['8', '8'], ['9', '9'],
  ['/', 'เศษส่วน', <span className="flex flex-col items-center text-sm italic leading-none"><span className="border-b-2 border-current px-1 pb-0.5">a</span><span className="pt-0.5">b</span></span>],
  ['√(', 'ราก', <span>√<i>x</i></span>],
  ['4', '4'], ['5', '5'], ['6', '6'],
  ['^', 'ยกกำลัง', <span><i>x</i><sup className="text-xs italic">n</sup></span>],
  ['π', 'พาย'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['(', 'วงเล็บเปิด'], [')', 'วงเล็บปิด'],
  ['0', '0'], ['.', 'จุดทศนิยม'], ['-', 'ลบ', '−'], ['×', 'คูณ'], [',', 'จุลภาค'],
]
const key = 'grid h-12 place-items-center rounded-xl border-2 border-line text-lg font-bold active:bg-board-soft disabled:opacity-50'

/** ช่องเติมคำตอบ + แป้นคณิต · พิมพ์จากคีย์บอร์ดคอมได้ (มือถือไม่เด้งคีย์บอร์ดของเครื่องมาบัง) */
export default function FillAnswer({ label, value, unit, plain, disabled, mark, onChange, onEnter }: { label: string; value: string; unit?: string; plain?: boolean; disabled: boolean; /** ถูก/ผิด (หลังส่ง) */ mark: boolean | null; onChange: (v: string) => void; onEnter?: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (caret.current === null) return
    ref.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [value])
  const range = () => [ref.current?.selectionStart ?? value.length, ref.current?.selectionEnd ?? value.length]
  function insert(t: string) {
    const [s, e] = range()
    if (value.length - (e - s) + t.length > FILL_TEXT_MAX) return
    caret.current = s + t.length
    onChange(value.slice(0, s) + t + value.slice(e))
  }
  function back() {
    const [s, e] = range()
    if (s === e && s === 0) return
    // "√(" ลบทีเดียว
    const from = s !== e ? s : value.slice(0, s).endsWith('√(') ? s - 2 : s - 1
    caret.current = from
    onChange(value.slice(0, from) + value.slice(e))
  }
  function move(by: number) {
    const [s] = range()
    ref.current?.focus()
    ref.current?.setSelectionRange(Math.max(0, s + by), Math.max(0, s + by))
  }
  const text = closeParens(value)
  const got = parseAnswer(text)
  const warn = !got ? FILL_ERROR.unreadable : plain && !isPlain(got) ? FILL_ERROR.not_plain : null
  const tone = mark === null ? 'border-board bg-white' : mark ? 'border-board bg-board-soft' : 'border-red-400 bg-red-50'
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex items-center gap-2 rounded-2xl border-3 px-4 py-2 ${tone}`}>
        <input
          ref={ref}
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent text-2xl font-bold outline-none"
          inputMode="none"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={FILL_TEXT_MAX}
          placeholder="คำตอบ"
          value={value}
          readOnly={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onEnter?.()
          }}
        />
        {unit && (
          <b className="shrink-0 text-stone-600" data-testid="fill-unit">
            <MathText text={prettyUnit(unit)} />
          </b>
        )}
        {mark !== null && <b className={`shrink-0 ${mark ? 'text-board' : 'text-red-700'}`}>{mark ? '✓ ถูก' : '✗ ผิด'}</b>}
      </div>
      {!disabled && (
        <>
          <p className="min-h-10 text-center text-lg" data-testid="fill-preview" aria-live="polite">
            {!value.trim() ? (
              <span className="text-sm text-stone-500">{plain ? 'คิดให้เป็นตัวเลข แล้วพิมพ์คำตอบ' : 'พิมพ์คำตอบ'}{unit ? ' (ไม่ต้องพิมพ์หน่วย)' : ''}</span>
            ) : warn ? (
              <span className="text-sm text-amber-800">{warn}</span>
            ) : (
              <MathText text={prettyAnswer(text)} />
            )}
          </p>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="แป้นคณิต">
            {KEYS.map(([t, name, face]) => (
              <button key={name} type="button" aria-label={name} className={`${key} ${/\d/.test(t) ? 'bg-white' : 'bg-stone-100'}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(t)}>
                {face ?? t}
              </button>
            ))}
            {(
              [
                ['+', 'บวก', () => insert('+')],
                ['◀', 'เลื่อนไปซ้าย', () => move(-1)],
                ['▶', 'เลื่อนไปขวา', () => move(1)],
                ['ล้าง', 'ล้างคำตอบ', () => onChange('')],
                ['⌫', 'ลบทีละตัว', back],
              ] as const
            ).map(([show, name, run]) => (
              <button key={name} type="button" aria-label={name} className={`${key} bg-stone-100 ${show === 'ล้าง' ? 'text-sm' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={run}>
                {show}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** คำตอบเป็นสูตร + หน่วย */
export function FillText({ text, unit }: { text: string; unit?: string }) {
  return (
    <>
      <MathText text={prettyAnswer(text)} />
      {unit && (
        <>
          {' '}
          <MathText text={prettyUnit(unit)} />
        </>
      )}
    </>
  )
}
