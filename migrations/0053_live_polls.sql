CREATE TABLE `live_polls` (
	`id` text PRIMARY KEY NOT NULL,
	`class_id` text NOT NULL,
	`question` text NOT NULL,
	`choices` text NOT NULL,
	`correct` integer,
	`open` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `live_polls_class_idx` ON `live_polls` (`class_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `poll_answers` (
	`id` text PRIMARY KEY NOT NULL,
	`poll_id` text NOT NULL,
	`student_id` text NOT NULL,
	`choice` integer NOT NULL,
	`answered_at` integer NOT NULL,
	FOREIGN KEY (`poll_id`) REFERENCES `live_polls`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `poll_answers_once` ON `poll_answers` (`poll_id`,`student_id`);