ALTER TABLE `video_progress` ADD `seen` text;--> statement-breakpoint
ALTER TABLE `video_progress` ADD `position` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` ADD `taught_on` text;--> statement-breakpoint
ALTER TABLE `videos` ADD `audience` text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` ADD `due_on` text;