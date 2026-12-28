CREATE TABLE `companion_trips` (
	`companion_id` text NOT NULL,
	`date` text NOT NULL,
	`place_key` text NOT NULL,
	`visit` integer DEFAULT 1 NOT NULL,
	`place_name` text NOT NULL,
	`amount` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`companion_id`, `date`, `place_key`, `visit`),
	FOREIGN KEY (`companion_id`) REFERENCES `companions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `companion_trips_date_idx` ON `companion_trips` (`date`);--> statement-breakpoint
CREATE TABLE `companions` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`rate` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `lesson_topics` ADD `chapter` text;