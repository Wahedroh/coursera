CREATE TABLE `scan_keys` (
	`item_id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `score_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `scan_sheets` (
	`item_id` text NOT NULL,
	`student_id` text NOT NULL,
	`answers` text NOT NULL,
	`asks` text NOT NULL,
	`applied` real,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`item_id`, `student_id`),
	FOREIGN KEY (`item_id`) REFERENCES `score_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `scan_sheets_student_idx` ON `scan_sheets` (`student_id`);