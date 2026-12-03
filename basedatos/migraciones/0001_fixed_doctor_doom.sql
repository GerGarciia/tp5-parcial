DELETE FROM `movimientos_cuenta`;--> statement-breakpoint
DELETE FROM `movimientos_stock`;--> statement-breakpoint
DELETE FROM `factura_items`;--> statement-breakpoint
DELETE FROM `pagos`;--> statement-breakpoint
DELETE FROM `facturas`;--> statement-breakpoint
DELETE FROM `productos`;--> statement-breakpoint
DELETE FROM `categorias`;--> statement-breakpoint
DELETE FROM `clientes`;--> statement-breakpoint
DELETE FROM `usuarios`;--> statement-breakpoint
CREATE TABLE `negocios` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`cuit` text,
	`domicilio` text,
	`telefono` text,
	`ip_registro` text,
	`activo` integer DEFAULT true NOT NULL,
	`creado_en` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `negocios_ip_registro_unico` ON `negocios` (`ip_registro`);--> statement-breakpoint
DROP INDEX `categorias_nombre_unique`;--> statement-breakpoint
ALTER TABLE `categorias` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE UNIQUE INDEX `categorias_negocio_nombre_unico` ON `categorias` (`negocio_id`,`nombre`);--> statement-breakpoint
DROP INDEX `clientes_nro_doc_unique`;--> statement-breakpoint
ALTER TABLE `clientes` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE UNIQUE INDEX `clientes_negocio_doc_unico` ON `clientes` (`negocio_id`,`nro_doc`);--> statement-breakpoint
CREATE INDEX `clientes_negocio_idx` ON `clientes` (`negocio_id`);--> statement-breakpoint
DROP INDEX `facturas_numero_unico`;--> statement-breakpoint
ALTER TABLE `facturas` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE UNIQUE INDEX `facturas_negocio_numero_unico` ON `facturas` (`negocio_id`,`punto_venta`,`numero`);--> statement-breakpoint
CREATE INDEX `facturas_negocio_fecha_idx` ON `facturas` (`negocio_id`,`fecha`);--> statement-breakpoint
DROP INDEX `pagos_numero_unico`;--> statement-breakpoint
ALTER TABLE `pagos` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE UNIQUE INDEX `pagos_negocio_numero_unico` ON `pagos` (`negocio_id`,`punto_venta`,`numero_recibo`);--> statement-breakpoint
CREATE INDEX `pagos_negocio_idx` ON `pagos` (`negocio_id`);--> statement-breakpoint
DROP INDEX `productos_codigo_unique`;--> statement-breakpoint
ALTER TABLE `productos` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE UNIQUE INDEX `productos_negocio_codigo_unico` ON `productos` (`negocio_id`,`codigo`);--> statement-breakpoint
CREATE INDEX `productos_negocio_idx` ON `productos` (`negocio_id`);--> statement-breakpoint
ALTER TABLE `movimientos_cuenta` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE INDEX `movimientos_cuenta_negocio_idx` ON `movimientos_cuenta` (`negocio_id`,`cliente_id`);--> statement-breakpoint
ALTER TABLE `movimientos_stock` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE INDEX `movimientos_stock_negocio_idx` ON `movimientos_stock` (`negocio_id`,`fecha`);--> statement-breakpoint
ALTER TABLE `usuarios` ADD `negocio_id` integer NOT NULL REFERENCES negocios(id);--> statement-breakpoint
CREATE INDEX `usuarios_negocio_idx` ON `usuarios` (`negocio_id`);
