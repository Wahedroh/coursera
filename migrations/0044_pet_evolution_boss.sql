CREATE TABLE `boss_claims` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`class_id` text NOT NULL,
	`week_start` integer NOT NULL,
	`character_id` text,
	`claimed_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `boss_claims_student_week_unique` ON `boss_claims` (`student_id`,`week_start`);--> statement-breakpoint
CREATE TABLE `pet_spans` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`character_id` text,
	`from_at` integer NOT NULL,
	`to_at` integer,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `pet_spans_student_idx` ON `pet_spans` (`student_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `pet_spans_open_unique` ON `pet_spans` (`student_id`) WHERE to_at IS NULL;--> statement-breakpoint
CREATE TABLE `pet_stages` (
	`student_id` text NOT NULL,
	`character_id` text NOT NULL,
	`max_stage` integer DEFAULT 1 NOT NULL,
	`seen_stage` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pet_stages_student_character_unique` ON `pet_stages` (`student_id`,`character_id`);