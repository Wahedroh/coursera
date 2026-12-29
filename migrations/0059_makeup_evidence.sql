CREATE TABLE `makeup_evidence` (
	`makeup_id` text NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`makeup_id`, `kind`),
	FOREIGN KEY (`makeup_id`) REFERENCES `makeup_classes`(`id`) ON UPDATE no action ON DELETE no action
);
