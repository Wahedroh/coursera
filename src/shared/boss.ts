/** บอสประจำสัปดาห์ของห้อง — ทั้งห้องช่วยกันลดเลือดด้วย EXP ที่ได้ในสัปดาห์ (ไม่นับวงล้อนำโชค) */
export const BOSS_HP_PER_STUDENT = 12
/** รางวัลล้มบอส: ความผูกพันของคู่หู (ไม่ให้ EXP — EXP ผูกกับเกณฑ์เกรดของครู) */
export const BOSS_BOND_REWARD = 20

export type Boss = { id: string; name: string; rows: readonly string[]; palette: Record<string, string> }

export const BOSSES: Boss[] = [
  {
    id: 'slime',
    name: 'สไลม์ขี้เกียจ',
    palette: { k: '#1d4d1f', b: '#6CC15A', c: '#A6E58F', w: '#ffffff', y: '#7EC8E3', p: '#F7B5C0' },
    rows: [
      '................',
      '.......kk.......',
      '......kbbk......',
      '.....kbbbbk.....',
      '....kbccbbbk....',
      '...kbccbbbbbk...',
      '..kbcbbbbbbbbk..',
      '..kbbkkkbbkkkbk.',
      '.kbbbbbbbbbbbbk.',
      '.kbbbbbbbbbbbbbk',
      'kbbbbbkkkkbbbbbk',
      'kbbbbbbbbykbbbbk',
      'kbbbbbbbbybbbbbk',
      'kbbbbbbbbbbbbbbk',
      '.kkbbbbbbbbbbkk.',
      '...kkkkkkkkkk...',
    ],
  },
  {
    id: 'forget',
    name: 'ปีศาจลืมส่งงาน',
    palette: { k: '#2a0f3d', b: '#8E44AD', c: '#C39BD3', w: '#ffffff', y: '#F4D03F', p: '#E74C3C' },
    rows: [
      '.k............k.',
      '.kk..........kk.',
      '.kck........kck.',
      '..kck.kkkk.kck..',
      '...kkkbbbbkkk...',
      '...kbbbbbbbbk...',
      '..kbwwkbbkwwbk..',
      '..kbwkkbbkkwbk..',
      '..kbbbbbbbbbbk..',
      '..kbkpkpkpkpbk..',
      '...kbbbbbbbbk...',
      '.kkkkbbbbbbkkwww',
      'kbbbkbbbbbbkkwkw',
      '.kk.kbbbbbbk.www',
      '....kbbkkbbk....',
      '....kkk..kkk....',
    ],
  },
  {
    id: 'bat',
    name: 'ค้างคาวง่วงนอน',
    palette: { k: '#1a1a2e', b: '#4A4E69', c: '#9A8C98', w: '#ffffff', y: '#FFE08A', p: '#F7B5C0' },
    rows: [
      '.............yy.',
      '..........yy..y.',
      '.k....k..y..yy..',
      '.kk..kk...yy....',
      '.kbkkbk.........',
      'kccbbbbk.....kk.',
      'kccbbbbbk..kkck.',
      'kcbkkbkkbkkccck.',
      'kcbbbbbbbbccccck',
      'kcbbpbbpbbcccck.',
      '.kcbbbbbbbccck..',
      '..kbwkkwbkkck...',
      '...kbbbbbk.kk...',
      '....kbbbk.......',
      '.....kbk........',
      '......k.........',
    ],
  },
  {
    id: 'robot',
    name: 'หุ่นยนต์โดดเรียน',
    palette: { k: '#1f2a33', b: '#95A5A6', c: '#5D6D7E', w: '#ffffff', y: '#F1C40F', p: '#E74C3C' },
    rows: [
      '.......y........',
      '.......k........',
      '....kkkkkkkk....',
      '...kbbbbbbbbk...',
      '...kbwwbbwwbk...',
      '...kbwkbbkwbk...',
      '...kbbbbbbbbk...',
      '...kbkkkkkkbk...',
      '....kkkkkkkk....',
      '..kkkccccccckk..',
      '.kbkcpcyccccbk..',
      '.kbkccccccckbk..',
      '.kbkcccccccbkb..',
      '.kkkkkkkkkkkkk..',
      '....kck..kck....',
      '...kkkk..kkkk...',
    ],
  },
  {
    id: 'ghost',
    name: 'ผีดองงาน',
    palette: { k: '#3d3d5c', b: '#F4F6F7', c: '#D5D8DC', w: '#ffffff', y: '#F5CBA7', p: '#F7B5C0' },
    rows: [
      '.....kkkkkk.....',
      '....kbbbbbbk....',
      '...kbbbbbbbbk...',
      '..kbbkkbbkkbbk..',
      '..kbbkkbbkkbbk..',
      '..kbbbbbbbbbbk..',
      '..kbbbbkkbbbbk..',
      '.kkbbbbbbbbbbk..',
      'kbbkbbbbbbbbbbk.',
      '.kbkyyyyyykbbbk.',
      '..kykkkkkkykbbk.',
      '..kyyyyyyyykbbk.',
      '..kykkkkkkykbbk.',
      '..kyyyyyyyykbk..',
      '..kbkbbkbbkbbk..',
      '..k..kk..kk..k..',
    ],
  },
  {
    id: 'phone',
    name: 'ราชามือถือ',
    palette: { k: '#111827', b: '#374151', c: '#60A5FA', w: '#ffffff', y: '#FBBF24', p: '#F472B6' },
    rows: [
      '....y..y..y.....',
      '....yyyyyyy.....',
      '....ykyykyy.....',
      '...kkkkkkkkk....',
      '...kbbbbbbbk....',
      '...kbccccccbk...',
      '...kbcwwcwwck...',
      '...kbcwkcwkck...',
      '...kbccccccck...',
      '...kbcpccpcck...',
      '...kbcckkccck...',
      '...kbccccccck...',
      '...kbccccccck...',
      '...kbbbbybbbk...',
      '...kkkkkkkkkk...',
      '................',
    ],
  },
]

/** บอสของห้องในสัปดาห์นั้น (คงที่ ไม่ต้องเก็บ) — FNV-1a ของ classId:weekStart */
export function bossOf(classId: string, weekStart: number): Boss {
  let h = 0x811c9dc5
  for (const ch of `${classId}:${weekStart}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return BOSSES[h % BOSSES.length]
}

export const bossById = (id: string) => BOSSES.find((b) => b.id === id)

/** บอสของห้องในสัปดาห์หนึ่ง · mine = ข้อมูลของนักเรียนที่ดู (ครูดู = null) */
export type ClassBoss = {
  week: number
  endsAt: number
  boss: { id: string; name: string }
  hp: number
  damage: number
  defeated: boolean
  /** จำนวนคนที่ช่วยตีแล้ว / ยังไม่ได้ช่วย */
  helpers: number
  notHelped: number
  /** 5 อันดับคนช่วยตี (ชื่อเล่นเท่านั้น) */
  top: { nickname: string; damage: number; mine: boolean }[]
  mine: { damage: number; claimed: boolean; canClaim: boolean } | null
}
