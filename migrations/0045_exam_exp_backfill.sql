-- EXP จากคะแนนสอบ (ย้อนหลังครั้งเดียว): รายการของเทอมปัจจุบันที่เผยแพร่อยู่แล้ว · สูตรเดียวกับ examExp ใน src/shared/points.ts
-- สอบย่อย ≥80% +10 · ≥50% +5 · กลาง/ปลายภาค ≥80% +20 · ≥50% +10 · หมวดอื่น/ขาดสอบ/ไม่มีคะแนน = 0
INSERT OR IGNORE INTO point_events (id, student_id, delta, reason, source, ref_id, created_at)
SELECT lower(hex(randomblob(16))), x.student_id, x.delta, 'สอบ: ' || x.title, 'exam', 'exam:' || x.item_id || ':' || x.student_id, CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM (
  SELECT s.student_id, s.item_id, i.title,
    CASE
      WHEN s.score * 5 >= i.max_score * 4 THEN CASE i.category WHEN 'quiz' THEN 10 ELSE 20 END
      WHEN s.score * 2 >= i.max_score THEN CASE i.category WHEN 'quiz' THEN 5 ELSE 10 END
      ELSE 0
    END AS delta
  FROM scores s JOIN score_items i ON i.id = s.item_id
  WHERE i.published = 1 AND i.category IN ('quiz', 'midterm', 'final') AND i.max_score > 0
    AND s.score IS NOT NULL AND s.absent = 0
    AND i.created_at >= coalesce((SELECT max(started_at) FROM terms), 0)
) x
WHERE x.delta > 0;
