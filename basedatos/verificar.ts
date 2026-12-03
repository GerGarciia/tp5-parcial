import "dotenv/config";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./conexion";
import { clientes, movimientosCuenta, movimientosStock, negocios, productos } from "./esquema";
import { saldoDeCliente } from "@/servicios/clientes";

async function verificarConsistencia() {
  const todosLosNegocios = await db.select().from(negocios);

  const todosLosProductos = await db.select().from(productos);
  for (const prod of todosLosProductos) {
    const fila = await db
      .select({ suma: sql<number>`coalesce(sum(${movimientosStock.cantidad}), 0)` })
      .from(movimientosStock)
      .where(
        and(
          eq(movimientosStock.productoId, prod.id),
          eq(movimientosStock.negocioId, prod.negocioId),
        ),
      )
      .get();
    const sumaMovimientos = Number(fila?.suma ?? 0);
    if (prod.existencia !== sumaMovimientos || prod.existencia < 0) {
      throw new Error(
        `Inconsistencia en negocio #${prod.negocioId}, producto ${prod.codigo}: existencia=${prod.existencia}, sumaMovimientos=${sumaMovimientos}`,
      );
    }
  }

  const todosLosClientes = await db.select().from(clientes);
  for (const cli of todosLosClientes) {
    const saldo = await saldoDeCliente(db, cli.id, cli.negocioId);
    const movimientos = await db
      .select()
      .from(movimientosCuenta)
      .where(
        and(
          eq(movimientosCuenta.clienteId, cli.id),
          eq(movimientosCuenta.negocioId, cli.negocioId),
        ),
      );
    const calculado = movimientos.reduce(
      (acc, m) => acc + (m.tipo === "debito" ? m.importe : -m.importe),
      0,
    );
    if (saldo !== calculado || saldo < 0) {
      throw new Error(
        `Inconsistencia en negocio #${cli.negocioId}, cliente ${cli.nombre}: saldo=${saldo}`,
      );
    }
  }

  console.log(
    `OK: ${todosLosNegocios.length} negocios, ${todosLosProductos.length} productos y ${todosLosClientes.length} clientes verificados sin diferencias.`,
  );
}

verificarConsistencia().catch((err) => {
  console.error(err);
  process.exit(1);
});
