/**
 * จัดกลุ่มคละความสามารถ: เรียงจากเก่ง → อ่อน แล้วแจกแบบงู (1→n แล้ว n→1)
 * ทุกกลุ่มได้คนเก่ง/กลาง/อ่อนพอ ๆ กัน และขนาดต่างกันไม่เกิน 1 คน
 * คะแนนเท่ากันหรือไม่มีคะแนน สุ่มลำดับ (กดสุ่มใหม่ได้กลุ่มใหม่)
 */
export function mixedGroups<T extends { id: string; score: number | null }>(people: T[], groups: number, rand: () => number = Math.random): T[][] {
  const n = Math.max(1, Math.min(Math.floor(groups), people.length || 1))
  const known = people.filter((p) => p.score !== null)
  const mid = known.length ? [...known].sort((a, b) => b.score! - a.score!)[Math.floor(known.length / 2)].score! : 0
  const ranked = people
    .map((p) => ({ p, s: p.score ?? mid, r: rand() }))
    .sort((a, b) => b.s - a.s || a.r - b.r)
    .map((x) => x.p)
  const out: T[][] = Array.from({ length: n }, () => [])
  ranked.forEach((p, i) => {
    const round = Math.floor(i / n)
    const k = i % n
    out[round % 2 === 0 ? k : n - 1 - k].push(p)
  })
  return out
}

/** จำนวนกลุ่มจาก "กลุ่มละกี่คน" */
export const groupsForSize = (count: number, size: number) => Math.max(1, Math.round(count / Math.max(1, size)))
