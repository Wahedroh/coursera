ALTER TABLE `card_game_leaves` ADD `appeal_at` integer;--> statement-breakpoint
ALTER TABLE `card_game_leaves` ADD `appeal_reason` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `card_game_leaves` ADD `appeal_rejected` integer DEFAULT false NOT NULL;