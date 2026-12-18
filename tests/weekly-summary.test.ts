import { describe, expect, it } from 'vitest'
import { summarySchools, summaryWeek, weekOf, weeklySummaryText, type DayPlan, type Stop } from '../src/shared/workload'

const stop = (name: string, periods: number, o: Partial<Stop> = {}): Stop => ({
  kind: 'school', key: name, name, start: '08:00', end: '09:00', periods, classes: [], closed: null, lat: null, lng: null, nav: '', countPeriods: true, countTrips: true, ...o,
})
const day = (date: string, stops: Stop[]): DayPlan => ({ date, weekday: 1, stops, periods: 0, closedPeriods: 0, trips: 0 })
const online = (name: string, periods: number) => stop(name, periods, { kind: 'makeup', key: `online:${name}`, countTrips: false, makeup: { id: 'm', mode: 'online', meetUrl: null, forDate: null, reason: null, note: '' } })

describe('สรุปรายสัปดาห์', () => {
  it('สัปดาห์ = เสาร์–ศุกร์ · เสาร์/อาทิตย์สรุปสัปดาห์ที่เพิ่งจบ', () => {
    expect(weekOf('2026-11-12')).toEqual({ from: '2026-11-07', to: '2026-11-13' }) // พฤ.
    expect(weekOf('2026-11-07')).toEqual({ from: '2026-11-07', to: '2026-11-13' }) // ส.
    expect(weekOf('2026-11-13')).toEqual({ from: '2026-11-07', to: '2026-11-13' }) // ศ.
    expect(summaryWeek('2026-11-14')).toEqual({ from: '2026-11-07', to: '2026-11-13' }) // ส. ถัดไป
    expect(summaryWeek('2026-11-15')).toEqual({ from: '2026-11-07', to: '2026-11-13' }) // อา.
    expect(summaryWeek('2026-11-16')).toEqual({ from: '2026-11-14', to: '2026-11-20' }) // จ.
  })

  it('ตรงกับรูปแบบที่ครูส่ง: วันละบรรทัดต่อโรงเรียนตามลำดับวัน · ชดเชยบอกห้อง+วันที่ชด · รวมคาบ · เดินทาง', () => {
    const mk = (name: string, periods: number, mode: 'online' | 'onsite', forDate: string | null, cls = 'ประสาน ชั้น 4') =>
      stop(name, periods, { kind: 'makeup', key: mode === 'online' ? `online:${name}` : name, countTrips: mode !== 'online', classes: [{ id: 'c', name: cls, periods }], makeup: { id: 'm', mode, meetUrl: null, forDate, reason: null, note: '' } })
    const days = [
      day('2026-12-01', [stop('ประสาน', 4), stop('บาเจาะ', 4)]),
      day('2026-12-02', [stop('บาเจาะ', 4)]),
      day('2026-12-03', [stop('ดรุณ', 3), stop('ดารุล', 4), stop('ดรุณ', 1, { closed: { reason: 'holiday', note: '', closureId: 'c', allSchools: false, classOnly: false, makeupNeeded: false, madeUp: [] } })]),
      day('2026-12-04', [mk('ประสาน', 2, 'online', '2026-11-22')]),
    ]
    expect(weeklySummaryText(days, 'อับดุลวาเหตุ เอียดบู')).toBe(
      [
        'อับดุลวาเหตุ เอียดบู',
        ['1/12 ประสาน 4 คาบ', '1/12 บาเจาะ 4 คาบ', '2/12 บาเจาะ 4 คาบ', '3/12 ดรุณ 3 คาบ', '3/12 ดารุล 4 คาบ', '4/12 ประสาน 2 คาบ(ชดออนไลน์ ม.4 ของ 22 พ.ย.)'].join('\n'),
        'รวม 21 คาบ\nเดินทาง 5  ประสาน1 บาเจาะ2 ดรุณ1 ดารุล1',
      ].join('\n\n'),
    )
  })

  it('โรงเรียนที่ไม่นับคาบ = มีแค่ในบรรทัดเดินทาง · ไม่นับเดินทาง = ไม่อยู่ในบรรทัดเดินทาง · ชดเชยที่โรงเรียนแยกบรรทัด · ไม่รู้วันที่ชด', () => {
    const days = [day('2026-11-09', [stop('ประทีป', 3, { countPeriods: false }), stop('ดรุณ', 2, { countTrips: false }), stop('ดรุณ', 1, { kind: 'makeup', key: 'ดรุณ2', classes: [{ id: 'x', name: 'ห้องพิเศษ', periods: 1 }], makeup: { id: 'm', mode: 'onsite', meetUrl: null, forDate: null, reason: null, note: '' } })])]
    expect(weeklySummaryText(days, '')).toBe('9/11 ดรุณ 2 คาบ\n9/11 ดรุณ 1 คาบ(ชดเชย ห้องพิเศษ)\n\nรวม 3 คาบ\nเดินทาง 2  ประทีป1 ดรุณ1')
    expect(weeklySummaryText([], 'ครู')).toBe('ครู\n\nรวม 0 คาบ')
  })

  it('เลือกโรงเรียนที่จะคัดลอก: โรงเรียนที่ไม่เลือกไม่มีบรรทัดคาบ ไม่นับรวม และไม่อยู่ในบรรทัดเดินทาง (รวมชดเชยของโรงเรียนนั้น)', () => {
    const days = [
      day('2026-12-07', [stop('ประสาน', 2), stop('ประทีป', 3), stop('ประสาน', 1)]),
      day('2026-12-08', [online('ประทีป', 2), stop('บำรุง', 4)]),
    ]
    expect(summarySchools(days)).toEqual(['ประสาน', 'ประทีป', 'บำรุง'])
    expect(weeklySummaryText(days, '', new Set(['ประสาน', 'บำรุง']))).toBe(
      '7/12 ประสาน 3 คาบ\n8/12 บำรุง 4 คาบ\n\nรวม 7 คาบ\nเดินทาง 3  ประสาน2 บำรุง1',
    )
    // ไม่ส่ง = ทุกโรงเรียน (เหมือนเดิม)
    expect(weeklySummaryText(days, '')).toContain('รวม 12 คาบ')
  })
})
