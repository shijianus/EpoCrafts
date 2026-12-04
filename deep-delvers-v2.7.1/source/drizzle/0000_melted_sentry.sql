CREATE TABLE `delver_history` (
	`room` text NOT NULL,
	`round_id` text NOT NULL,
	`ended_at` integer NOT NULL,
	`summary` text NOT NULL,
	PRIMARY KEY(`room`, `round_id`)
);
--> statement-breakpoint
CREATE INDEX `delver_history_room` ON `delver_history` (`room`,`ended_at`);--> statement-breakpoint
CREATE TABLE `delver_parts` (
	`room` text NOT NULL,
	`part_key` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`room`, `part_key`)
);
--> statement-breakpoint
CREATE TABLE `delver_presence` (
	`room` text NOT NULL,
	`player_id` text NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`room`, `player_id`)
);
--> statement-breakpoint
CREATE INDEX `delver_presence_room` ON `delver_presence` (`room`);--> statement-breakpoint
CREATE TABLE `delver_receipts` (
	`room` text NOT NULL,
	`player_id` text NOT NULL,
	`request_id` text NOT NULL,
	`action_hash` text NOT NULL,
	`round_id` text NOT NULL,
	`message` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`room`, `player_id`, `request_id`)
);
--> statement-breakpoint
CREATE INDEX `delver_receipts_age` ON `delver_receipts` (`created_at`);--> statement-breakpoint
CREATE TABLE `delver_rooms` (
	`room` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`meta` text NOT NULL,
	`commit_id` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `delver_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
