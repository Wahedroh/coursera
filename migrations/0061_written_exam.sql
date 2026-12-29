CREATE TABLE `makeup_work` (
	`id` text PRIMARY KEY NOT NULL,
	`exam_id` text NOT NULL,
	`q` integer NOT NULL,
	`key` text NOT NULL,
	`at` integer NOT NULL,
	FOREIGN KEY (`exam_id`) REFERENCES `makeup_exams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `makeup_work_exam_idx` ON `makeup_work` (`exam_id`);--> statement-breakpoint
ALTER TABLE `exam_sets` ADD `written` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `exam_sets` ADD `choice_points` real DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `makeup_exams` ADD `texts` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `makeup_exams` ADD `written_points` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `makeup_exams` ADD `choice_correct` integer;