DROP TABLE `invite`;--> statement-breakpoint
ALTER TABLE `user` ADD `oidc_sub` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_oidcSub_unique` ON `user` (`oidc_sub`);