import { and, asc, count, desc, eq, gt, like, lt, ne, or, sql, sum } from "drizzle-orm";

import { db, type Conexion } from "@/basedatos/conexion";

import { clientes, facturas, movimientosCuenta, type Cliente } from "@/basedatos/esquema";

import { esquemaClienteEdicion, esquemaClienteNuevo } from "@/esquemas/clientes";

import { formatearDocumento, formatearNumeroFactura, inicioDelDia, finDelDia } from "@/lib/formato";

import { ApiError, noEncontrado } from "./errores";

import { leerPaginacion, respuestaPaginada, validar, type UsuarioSesion } from "./comunes";

const saldoCalculado = sql<number>`coalesce((
  select sum(case when ${movimientosCuenta.tipo} = 'debito' then ${movimientosCuenta.importe} else -${movimientosCuenta.importe} end)
  from ${movimientosCuenta}
  where ${movimientosCuenta.clienteId} = "clientes"."id"
    and ${movimientosCuenta.negocioId} = "clientes"."negocio_id"
), 0)`;

export async function saldoDeCliente(
  conexion: Conexion,
  idCliente: number,
  negocioId: number,
): Promise<number> {
  const fila = await conexion
    .select({
      debitos: sum(sql`case when ${movimientosCuenta.tipo} = 'debito' then ${movimientosCuenta.importe} else 0 end`),
      creditos: sum(sql`case when ${movimientosCuenta.tipo} = 'credito' then ${movimientosCuenta.importe} else 0 end`),
    })
    .from(movimientosCuenta)
    .where(
      and(eq(movimientosCuenta.clienteId, idCliente), eq(movimientosCuenta.negocioId, negocioId)),
    )
    .get();

  return Number(fila?.debitos ?? 0) - Number(fila?.creditos ?? 0);
}

type FiltrosClientes = {
  q?: string;
  conDeuda?: string;
  orden?: string;
  activo?: string;
  page?: string;
  pageSize?: string;
};

export async function listarClientes(usuario: UsuarioSesion, parametros: FiltrosClientes) {
  const { pagina, tamanoPagina, salto } = leerPaginacion(parametros);

  const condiciones = [eq(clientes.negocioId, usuario.negocioId)];

  if (parametros.q) {
    const textoBuscado = `%${parametros.q}%`;
    const soloDigitos = parametros.q.replace(/\D/g, "");
    condiciones.push(
      soloDigitos
        ? or(like(clientes.nombre, textoBuscado), like(clientes.nroDoc, `%${soloDigitos}%`))!
        : like(clientes.nombre, textoBuscado),
    );
  }

  if (parametros.activo !== "todos") condiciones.push(eq(clientes.activo, true));

  if (parametros.conDeuda === "true") condiciones.push(gt(saldoCalculado, 0));

  const filtro = and(...condiciones);

  const orden =
    parametros.orden === "saldo" || parametros.conDeuda === "true"
      ? [desc(saldoCalculado), asc(clientes.nombre)]
      : [asc(clientes.nombre)];

  const filas = await db
    .select({ cliente: clientes, saldo: saldoCalculado })
    .from(clientes)
    .where(filtro)
    .orderBy(...orden)
    .limit(tamanoPagina)
    .offset(salto);

  const [{ total }] = await db.select({ total: count() }).from(clientes).where(filtro);

  const respuesta = respuestaPaginada(
    filas.map((fila) => aClientePublico(fila.cliente, Number(fila.saldo))),
    pagina,
    tamanoPagina,
    total,
  );

  if (parametros.conDeuda === "true") {
    const [{ totalAdeudado }] = await db
      .select({ totalAdeudado: sql<number>`coalesce(sum(${saldoCalculado}), 0)` })
      .from(clientes)
      .where(filtro);
    return { ...respuesta, totalAdeudado: Number(totalAdeudado) };
  }

  return respuesta;
}

export async function obtenerCliente(usuario: UsuarioSesion, idCliente: number) {
  const clienteEncontrado = await db
    .select()
    .from(clientes)
    .where(and(eq(clientes.id, idCliente), eq(clientes.negocioId, usuario.negocioId)))
    .get();

  if (!clienteEncontrado) throw noEncontrado("El cliente");

  const saldo = await saldoDeCliente(db, idCliente, usuario.negocioId);

  const filasFacturas = await db
    .select()
    .from(facturas)
    .where(and(eq(facturas.clienteId, idCliente), eq(facturas.negocioId, usuario.negocioId)))
    .orderBy(desc(facturas.fecha))
    .limit(6);

  const ultimasFacturas = filasFacturas.map((factura) => ({
    id: factura.id,
    numeroFormateado: formatearNumeroFactura(factura.puntoVenta, factura.numero),
    fecha: factura.fecha.toISOString(),
    total: factura.total,
    formaPago: factura.formaPago,
    estado: factura.estado,
  }));

  return { ...aClientePublico(clienteEncontrado, saldo), ultimasFacturas };
}

export async function crearCliente(usuario: UsuarioSesion, datosSinValidar: unknown) {
  const datos = validar(esquemaClienteNuevo, datosSinValidar);

  const documentoNuevo = datos.nroDoc.replace(/\D/g, "");

  await verificarDocumentoLibre(usuario.negocioId, documentoNuevo);

  const [clienteCreado] = await db
    .insert(clientes)
    .values({
      negocioId: usuario.negocioId,
      tipoDoc: datos.tipoDoc,
      nroDoc: documentoNuevo,
      nombre: datos.nombre,
      domicilio: datos.domicilio || null,
      telefono: datos.telefono || null,
      email: datos.email || null,
      cuentaCorriente: datos.cuentaCorriente ?? false,
      limiteCredito: datos.cuentaCorriente ? (datos.limiteCredito ?? null) : null,
    })
    .returning();

  return obtenerCliente(usuario, clienteCreado.id);
}

export async function editarCliente(usuario: UsuarioSesion, idCliente: number, datosSinValidar: unknown) {
  const datos = validar(esquemaClienteEdicion, datosSinValidar);

  const clienteExistente = await db
    .select()
    .from(clientes)
    .where(and(eq(clientes.id, idCliente), eq(clientes.negocioId, usuario.negocioId)))
    .get();
  if (!clienteExistente) throw noEncontrado("El cliente");

  const saldo = await saldoDeCliente(db, idCliente, usuario.negocioId);

  const quiereDesactivar = datos.activo === false;
  const quiereQuitarCuenta = datos.cuentaCorriente === false && clienteExistente.cuentaCorriente;

  if ((quiereDesactivar || quiereQuitarCuenta) && saldo !== 0) {
    throw new ApiError(422, "SALDO_PENDIENTE", "El cliente tiene saldo pendiente en su cuenta corriente.");
  }

  const cambios: Partial<Cliente> = {};
  if (datos.tipoDoc !== undefined) cambios.tipoDoc = datos.tipoDoc;
  if (datos.nroDoc !== undefined) {
    cambios.nroDoc = datos.nroDoc.replace(/\D/g, "");
    if (cambios.nroDoc !== clienteExistente.nroDoc) {
      await verificarDocumentoLibre(usuario.negocioId, cambios.nroDoc, idCliente);
    }
  }
  if (datos.nombre !== undefined) cambios.nombre = datos.nombre;
  if (datos.domicilio !== undefined) cambios.domicilio = datos.domicilio || null;
  if (datos.telefono !== undefined) cambios.telefono = datos.telefono || null;
  if (datos.email !== undefined) cambios.email = datos.email || null;
  if (datos.cuentaCorriente !== undefined) cambios.cuentaCorriente = datos.cuentaCorriente;
  if (datos.limiteCredito !== undefined) cambios.limiteCredito = datos.limiteCredito;
  if (datos.activo !== undefined) cambios.activo = datos.activo;

  await db
    .update(clientes)
    .set(cambios)
    .where(and(eq(clientes.id, idCliente), eq(clientes.negocioId, usuario.negocioId)));

  return obtenerCliente(usuario, idCliente);
}

export async function obtenerCuentaCorriente(
  usuario: UsuarioSesion,
  idCliente: number,
  parametros: { desde?: string; hasta?: string },
) {
  const clienteEncontrado = await db
    .select()
    .from(clientes)
    .where(and(eq(clientes.id, idCliente), eq(clientes.negocioId, usuario.negocioId)))
    .get();
  if (!clienteEncontrado) throw noEncontrado("El cliente");

  let saldoAnterior = 0;
  if (parametros.desde) {
    const fila = await db
      .select({
        saldo: sql<number>`coalesce(sum(case when ${movimientosCuenta.tipo} = 'debito' then ${movimientosCuenta.importe} else -${movimientosCuenta.importe} end), 0)`,
      })
      .from(movimientosCuenta)
      .where(
        and(
          eq(movimientosCuenta.clienteId, idCliente),
          eq(movimientosCuenta.negocioId, usuario.negocioId),
          lt(movimientosCuenta.fecha, inicioDelDia(parametros.desde)),
        ),
      )
      .get();
    saldoAnterior = Number(fila?.saldo ?? 0);
  }

  const condiciones = [
    eq(movimientosCuenta.clienteId, idCliente),
    eq(movimientosCuenta.negocioId, usuario.negocioId),
  ];
  if (parametros.desde) {
    condiciones.push(sql`${movimientosCuenta.fecha} >= ${inicioDelDia(parametros.desde).getTime()}`);
  }
  if (parametros.hasta) {
    condiciones.push(sql`${movimientosCuenta.fecha} <= ${finDelDia(parametros.hasta).getTime()}`);
  }

  const filas = await db
    .select()
    .from(movimientosCuenta)
    .where(and(...condiciones))
    .orderBy(asc(movimientosCuenta.fecha), asc(movimientosCuenta.id));

  let saldoAcumulado = saldoAnterior;
  const movimientos = filas.map((movimiento) => {
    saldoAcumulado += movimiento.tipo === "debito" ? movimiento.importe : -movimiento.importe;
    return {
      fecha: movimiento.fecha.toISOString(),
      tipo: movimiento.tipo,
      importe: movimiento.importe,
      descripcion: movimiento.descripcion,
      facturaId: movimiento.facturaId,
      pagoId: movimiento.pagoId,
      saldo: saldoAcumulado,
    };
  });

  return {
    cliente: { id: clienteEncontrado.id, nombre: clienteEncontrado.nombre },
    saldoAnterior,
    movimientos,
    saldo: saldoAcumulado,
  };
}

export function aClientePublico(cliente: Cliente, saldo: number) {
  return {
    id: cliente.id,
    tipoDoc: cliente.tipoDoc,
    nroDoc: formatearDocumento(cliente.tipoDoc, cliente.nroDoc),
    nombre: cliente.nombre,
    domicilio: cliente.domicilio,
    telefono: cliente.telefono,
    email: cliente.email,
    cuentaCorriente: cliente.cuentaCorriente,
    limiteCredito: cliente.limiteCredito,
    saldo,
    disponible: cliente.limiteCredito === null ? null : cliente.limiteCredito - saldo,
    activo: cliente.activo,
  };
}

export type ClientePublico = ReturnType<typeof aClientePublico>;

async function verificarDocumentoLibre(negocioId: number, nroDoc: string, idQueSeEdita?: number) {
  const condicion = idQueSeEdita
    ? and(
        eq(clientes.negocioId, negocioId),
        eq(clientes.nroDoc, nroDoc),
        ne(clientes.id, idQueSeEdita),
      )
    : and(eq(clientes.negocioId, negocioId), eq(clientes.nroDoc, nroDoc));

  const otroCliente = await db.select({ id: clientes.id }).from(clientes).where(condicion).get();

  if (otroCliente) {
    throw new ApiError(409, "DOCUMENTO_DUPLICADO", "Ya existe un cliente con ese documento.", [
      { campo: "nroDoc", mensaje: "Ya existe un cliente con ese documento." },
    ]);
  }
}
