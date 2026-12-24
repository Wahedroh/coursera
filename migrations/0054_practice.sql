CREATE TABLE `practice_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`quiz_id` text NOT NULL,
	`student_id` text NOT NULL,
	`mode` text NOT NULL,
	`layout` text NOT NULL,
	`answers` text NOT NULL,
	`marks` text,
	`correct` integer DEFAULT 0 NOT NULL,
	`total` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ends_at` integer,
	`finished_at` integer,
	FOREIGN KEY (`quiz_id`) REFERENCES `card_quizzes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `practice_attempts_quiz_idx` ON `practice_attempts` (`quiz_id`,`student_id`);--> statement-breakpoint
CREATE INDEX `practice_attempts_student_idx` ON `practice_attempts` (`student_id`);--> statement-breakpoint
CREATE TABLE `practice_opens` (
	`id` text PRIMARY KEY NOT NULL,
	`quiz_id` text NOT NULL,
	`class_id` text NOT NULL,
	`opens_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`quiz_id`) REFERENCES `card_quizzes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_opens_once` ON `practice_opens` (`quiz_id`,`class_id`);--> statement-breakpoint
CREATE INDEX `practice_opens_class_idx` ON `practice_opens` (`class_id`,`opens_at`);