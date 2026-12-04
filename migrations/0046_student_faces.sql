CREATE TABLE `student_faces` (
	`student_id` text PRIMARY KEY NOT NULL,
	`approved_key` text,
	`pending_key` text,
	`pending_at` integer,
	`approved_at` integer,
	`rejected_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
