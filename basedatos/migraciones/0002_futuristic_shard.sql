CREATE TABLE `tokens_recuperacion` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`usuario_id` integer NOT NULL,
	`token_hash` text NOT NULL,
	`ip_solicitud` text,
	`expira_en` integer NOT NULL,
	`usado_en` integer,
	`creado_en` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tokens_recuperacion_hash_unico` ON `tokens_recuperacion` (`token_hash`);--> statement-breakpoint
CREATE INDEX `tokens_recuperacion_usuario_idx` ON `tokens_recuperacion` (`usuario_id`,`creado_en`);--> statement-breakpoint
CREATE INDEX `tokens_recuperacion_ip_idx` ON `tokens_recuperacion` (`ip_solicitud`,`creado_en`);--> statement-breakpoint
ALTER TABLE `usuarios` ADD `sesion_version` integer DEFAULT 1 NOT NULL;