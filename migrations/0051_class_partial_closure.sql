ALTER TABLE `school_closures` ADD `class_id` text REFERENCES classes(id);--> statement-breakpoint
ALTER TABLE `school_closures` ADD `periods` integer;