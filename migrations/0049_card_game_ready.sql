CREATE TABLE `card_game_ready` (
	`game_id` text NOT NULL,
	`student_id` text NOT NULL,
	`ready_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `card_games`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `card_game_ready_unique` ON `card_game_ready` (`game_id`,`student_id`);--> statement-breakpoint
CREATE INDEX `card_game_ready_student_idx` ON `card_game_ready` (`student_id`);