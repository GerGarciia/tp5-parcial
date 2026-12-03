import { and, eq, sql } from "drizzle-orm";

import { db } from "@/basedatos/conexion";

import { clientes, movimientosCuenta, pagos, usuarios } from "@/basedatos/esquema";

import { esquemaPagoNuevo } from "@/esquemas/clientes";

import { formatearNumeroRecibo, PUNTO_DE_VENTA } from "@/lib/formato";

import { ApiError, noEncontrado } from "./errores";

import { validar, type UsuarioSesion } from "./comunes";

import { saldoDeCliente } from "./clientes";

export async function registrarPago(
  usuario: UsuarioSesion,
  idCliente: number,
  datosSinValidar: unknown,
  opciones: { fecha?: Date } = {},
) {
  const datos = validar(esquemaPagoNuevo, datosSinValidar);
  const negocioId = usuario.negocioId;

  const idPagoCreado = await db.transaction(async (tx) => {
    const clienteEncontrado = await tx
      .select()
      .from(clientes)
      .where(and(eq(clientes.id, idCliente), eq(clientes.negocioId, negocioId)))
      .get();

    if (!clienteEncontrado || !clienteEncontrado.activo) throw noEncontrado("El cliente");

    if (!clienteEncontrado.cuentaCorriente) {
      throw new ApiError(
        422,
        "CUENTA_CORRIENTE_NO_HABILITADA",
        "El cliente no tiene cuenta corriente habilitada.",
      );
    }

    const saldoActual = await saldoDeCliente(tx, idCliente, negocioId);

    if (datos.importe > saldoActual) {
      throw new ApiError(
        422,
        "PAGO_SUPERA_DEUDA",
        "El importe del pago no puede superar el saldo adeudado.",
        [{ campo: "importe", mensaje: "El importe supera el saldo adeudado." }],
      );
    }

    const filaUltimo = await tx
      .select({ ultimo: sql<number>`coalesce(max(${pagos.numeroRecibo}), 0)` })
      .from(pagos)
      .where(and(eq(pagos.negocioId, negocioId), eq(pagos.puntoVenta, PUNTO_DE_VENTA)))
      .get();

    const proximoNumero = Number(filaUltimo?.ultimo ?? 0) + 1;
    const fechaPago = opciones.fecha ?? new Date();

    const [pagoCreado] = await tx
      .insert(pagos)
      .values({
        negocioId,
        puntoVenta: PUNTO_DE_VENTA,
        numeroRecibo: proximoNumero,
        fecha: fechaPago,
        clienteId: idCliente,
        usuarioId: usuario.id,
        importe: datos.importe,
        medio: datos.medio,
        observacion: datos.observacion || null,
      })
      .returning();

    const numeroReciboTexto = formatearNumeroRecibo(PUNTO_DE_VENTA, proximoNumero);

    await tx.insert(movimientosCuenta).values({
      negocioId,
      clienteId: idCliente,
      facturaId: null,
      pagoId: pagoCreado.id,
      tipo: "credito",
      importe: datos.importe,
      descripcion: `Recibo ${numeroReciboTexto}`,
      fecha: fechaPago,
    });

    return pagoCreado.id;
  });

  return obtenerPago(usuario, idPagoCreado);
}

export async function obtenerPago(usuario: UsuarioSesion, idPago: number) {
  const fila = await db
    .select({
      pago: pagos,
      nombreCliente: clientes.nombre,
      tipoDocCliente: clientes.tipoDoc,
      nroDocCliente: clientes.nroDoc,
      domicilioCliente: clientes.domicilio,
      nombreUsuario: usuarios.nombre,
    })
    .from(pagos)
    .innerJoin(clientes, eq(pagos.clienteId, clientes.id))
    .innerJoin(usuarios, eq(pagos.usuarioId, usuarios.id))
    .where(and(eq(pagos.id, idPago), eq(pagos.negocioId, usuario.negocioId)))
    .get();

  if (!fila) throw noEncontrado("El recibo de pago");

  const { pago } = fila;

  const saldoCliente = await saldoDeCliente(db, pago.clienteId, usuario.negocioId);

  return {
    id: pago.id,
    puntoVenta: pago.puntoVenta,
    numero: pago.numeroRecibo,
    numeroRecibo: formatearNumeroRecibo(pago.puntoVenta, pago.numeroRecibo),
    fecha: pago.fecha.toISOString(),
    cliente: {
      id: pago.clienteId,
      nombre: fila.nombreCliente,
      tipoDoc: fila.tipoDocCliente,
      nroDoc: fila.nroDocCliente,
      domicilio: fila.domicilioCliente,
    },
    importe: pago.importe,
    medio: pago.medio,
    observacion: pago.observacion,
    usuario: { id: pago.usuarioId, nombre: fila.nombreUsuario },
    saldoCliente,
  };
}

export type PagoPublico = Awaited<ReturnType<typeof obtenerPago>>;
