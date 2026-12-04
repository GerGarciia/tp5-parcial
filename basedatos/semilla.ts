import "dotenv/config";
import { db } from "./conexion";
import {
  categorias,
  clientes,
  facturaItems,
  facturas,
  movimientosCuenta,
  movimientosStock,
  negocios,
  pagos,
  productos,
  tokensRecuperacion,
  usuarios,
} from "./esquema";

export async function limpiarBaseDatos() {
  console.log("Vaciando todas las tablas para dejar el sistema limpio...");
  await db.delete(tokensRecuperacion);
  await db.delete(movimientosCuenta);
  await db.delete(movimientosStock);
  await db.delete(facturaItems);
  await db.delete(pagos);
  await db.delete(facturas);
  await db.delete(productos);
  await db.delete(categorias);
  await db.delete(clientes);
  await db.delete(usuarios);
  await db.delete(negocios);

  console.log("Base de datos limpia (sin usuarios ni datos precargados).");
  console.log("Cada usuario debe registrar su propio negocio desde /registro.");
}

limpiarBaseDatos().catch((err) => {
  console.error("Error al limpiar la base de datos:", err);
  process.exit(1);
});
