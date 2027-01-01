ALTER TABLE `scan_keys` ADD `share` text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE `scan_sheets` ADD `variant` text DEFAULT 'A' NOT NULL;--> statement-breakpoint
ALTER TABLE `scan_sheets` ADD `photo` text;