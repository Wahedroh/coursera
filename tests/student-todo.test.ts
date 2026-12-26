import { describe, expect, it } from 'vitest'
import type { StudentAssignment } from '../src/shared/assignments'
import type { PracticeSet } from '../src/shared/practice'
import { announcedText, dueText, practiceRow, todoRows, type TodoInput } from '../src/shared/studentTodo'

const now = Date.parse('2026-12-26T18:43:00+07:00')
const at = (s: string) => Date.parse(`${s}:00+07:00`)
const work = (id: string, x: Partial<StudentAssignment> = {}): StudentAssignment => ({ id, title: id, instructions: '', attachmentKeys: [], dueAt: null, maxScore: 10, submitMode: 'both', status: 'missing', closed: false, submission: null, ...x })
const set = (id: string, x: Partial<PracticeSet> = {}): PracticeSet => ({ id, title: id, count: 3, examMinutes: 10, paper: null, tries: 0, first: null, best: null, unfinished: null, ...x })
const base: TodoInput = { assignments: [], announcements: [], practice: [], feeOwed: 0, cards: null }
const keys = (x: Partial<TodoInput>) => todoRows({ ...base, ...x }, now).map((r) => r.key)

describe('วันนี้ต้องทำ', () => {
  it('ไม่มีอะไรค้าง = ว่าง', () => {
    expect(keys({})).toEqual([])
    expect(keys({ assignments: [work('a', { status: 'submitted' }), work('b', { closed: true })], practice: [set('p', { tries: 2 })] })).toEqual([])
  })

  it('เรียงตามความเร่ง: สอบ → งาน → ส่งกลับ → งานซ่อม → ประกาศ → ลองทำ → ค่าเอกสาร', () => {
    const up = { at: null, maxScore: 20, detail: '' }
    expect(
      keys({
        assignments: [work('later', { dueAt: at('2027-01-05T16:30') }), work('soon', { dueAt: at('2026-12-27T16:30') }), work('late', { dueAt: at('2026-12-20T16:30') }), work('back', { status: 'returned' })],
        announcements: [
          { id: 'n1', title: 'ใหม่', body: '', pinned: false, createdAt: now, read: false },
          { id: 'n2', title: 'อ่านแล้ว', body: '', pinned: false, createdAt: now, read: true },
        ],
        practice: [set('p')],
        feeOwed: 25,
        cards: {
          remedials: [{ id: 'r1', title: 'ซ่อม', status: 'assigned', dueAt: null }, { id: 'r2', title: 'ผ่าน', status: 'passed', dueAt: null }],
          upcoming: [
            { kind: 'exam', id: 'e1', title: 'สอบพรุ่งนี้', date: '2026-12-27', ...up },
            { kind: 'exam', id: 'e2', title: 'สอบมะรืน', date: '2026-12-28', ...up },
            { kind: 'holiday', id: 'h', title: 'หยุด', date: '2026-12-27', ...up },
          ],
        },
      }),
    ).toEqual(['exam-e1', 'assignment-soon', 'returned-back', 'remedial-r1', 'announcement-n1', 'practice', 'fee'])
  })

  it('เหลือแต่งานเลยกำหนด: ขึ้นชิ้นที่เพิ่งเลยล่าสุด', () => {
    expect(keys({ assignments: [work('old', { dueAt: at('2026-12-01T16:30') }), work('new', { dueAt: at('2026-12-25T16:30') })] })).toEqual(['assignment-new'])
  })

  it('คำบอกกำหนดส่งนับตามวันไทย', () => {
    expect(dueText(at('2026-12-26T23:59'), now)).toEqual({ text: 'ส่งวันนี้ 23:59 น.', hot: true })
    expect(dueText(at('2026-12-27T00:01'), now)).toEqual({ text: 'ส่งพรุ่งนี้ 00:01 น.', hot: true })
    expect(dueText(at('2026-12-28T08:00'), now)).toEqual({ text: 'ส่งภายใน 28 ธ.ค. (อีก 2 วัน)', hot: false })
    expect(dueText(now - 1, now).hot).toBe(true)
    expect(dueText(null, now)).toEqual({ text: 'ไม่มีกำหนดส่ง', hot: false })
    expect(announcedText(at('2026-12-26T00:05'), now)).toBe('ครูประกาศวันนี้')
    expect(announcedText(at('2026-12-25T23:55'), now)).toBe('ครูประกาศเมื่อวาน')
    expect(announcedText(at('2026-12-20T10:00'), now)).toBe('ครูประกาศเมื่อ 20 ธ.ค.')
  })

  it('ลองทำ: ทำค้าง → ทำต่อ · ทำครบแล้ว → ทำอีกรอบ', () => {
    expect(practiceRow([set('p')])).toMatchObject({ action: 'เริ่ม' })
    expect(practiceRow([set('p', { tries: 1, unfinished: { id: 'x', mode: 'step', answered: 1 } })])).toMatchObject({ action: 'ทำต่อ' })
    expect(practiceRow([set('p', { tries: 1 })])).toMatchObject({ action: 'ทำอีกรอบ' })
  })
})
