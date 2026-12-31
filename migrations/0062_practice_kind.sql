ALTER TABLE `card_quizzes` ADD `kind` text;--> statement-breakpoint
-- ชุดเดิม: ไฟล์ข้อสอบ หรือชื่อมีคำว่า จำลอง = ข้อสอบจำลอง
UPDATE `card_quizzes` SET `kind` = 'mock' WHERE `paper` IS NOT NULL OR `title` LIKE '%จำลอง%';
