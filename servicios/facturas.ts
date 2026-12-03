import { and, count, desc, eq, gte, inArray, like, lte, or, sql } from "drizzle-orm";
import { db, type Conexion } from "@/basedatos/conexion";
import {
  clientes,
  facturaItems,
  facturas,
  movimientosCuenta,
  productos,
  usuarios,
} from "@/basedatos/esquema";
import { esquemaAnulacion, esquemaFacturaNueva } from "@/esquemas/facturas";
import {
  finDelDia,
  formatearDocumento,
  formatearNumeroFactura,
  inicioDelDia,
  PUNTO_DE_VENTA,
} from "@/lib/formato";
import { ApiError, noEncontrado } from "./errores";
import {
  exigirAdmin,
  leerPaginacion,
  respuestaPaginada,
  validar,
  type UsuarioSesion,
} from "./comunes";
import { moverStock } from "./stock";
import { saldoDeCliente } from "./clientes";

export async function obtenerProximoNumeroFactura(usuario: UsuarioSesion) {
  const proximo = await calcularProximoNumero(db, usuario.negocioId);

  return {
    puntoVenta: PUNTO_DE_VENTA,
    numero: proximo,
    numeroFormateado: formatearNumeroFactura(PUNTO_DE_VENTA, proximo),
  };
}

export async function emitirFactura(
  usuarioVendedor: UsuarioSesion,
  datosSinValidar: unknown,
  opciones: { fecha?: Date } = {},
) {
  const compraCliente = validar(esquemaFacturaNueva, datosSinValidar);
  const negocioId = usuarioVendedor.negocioId;

  const idFacturaCreada = await db.transaction(async (tx) => {
    const idsProductosPedidos = compraCliente.items.map((item) => item.productoId);
    const productosEncontrados = await tx
      .select()
      .from(productos)
      .where(
        and(inArray(productos.id, idsProductosPedidos), eq(productos.negocioId, negocioId)),
      );

    const mapaProductos = new Map(productosEncontrados.map((prod) => [prod.id, prod]));

    for (const itemPedido of compraCliente.items) {
      const productoCatalogo = mapaProductos.get(itemPedido.productoId);
      if (!productoCatalogo) throw noEncontrado(`El producto #${itemPedido.productoId}`);

      if (!productoCatalogo.activo) {
        throw new ApiError(
          422,
          "PRODUCTO_INACTIVO",
          `El producto "${productoCatalogo.descripcion}" está dado de baja y no se puede vender.`,
        );
      }
    }

    let clienteComprador = null;
    if (compraCliente.clienteId !== null) {
      clienteComprador = await tx
        .select()
        .from(clientes)
        .where(and(eq(clientes.id, compraCliente.clienteId), eq(clientes.negocioId, negocioId)))
        .get();

      if (!clienteComprador || !clienteComprador.activo) {
        throw noEncontrado("El cliente");
      }
    }

    if (compraCliente.pago.forma === "cuenta_corriente") {
      if (!clienteComprador || !clienteComprador.cuentaCorriente) {
        throw new ApiError(
          422,
          "CUENTA_CORRIENTE_NO_HABILITADA",
          "Para vender en cuenta corriente el comprador debe ser un cliente registrado y habilitado.",
        );
      }
    }

    const faltantesDeStock = [];
    for (const itemPedido of compraCliente.items) {
      const productoCatalogo = mapaProductos.get(itemPedido.productoId)!;
      if (productoCatalogo.existencia < itemPedido.cantidad) {
        faltantesDeStock.push({
          productoId: productoCatalogo.id,
          codigo: productoCatalogo.codigo,
          descripcion: productoCatalogo.descripcion,
          solicitado: itemPedido.cantidad,
          disponible: productoCatalogo.existencia,
        });
      }
    }

    if (faltantesDeStock.length > 0) {
      throw new ApiError(
        409,
        "STOCK_INSUFICIENTE",
        "No hay existencia suficiente para completar la venta.",
        faltantesDeStock,
      );
    }

    const renglonesCalculados = compraCliente.items.map((itemPedido) => {
      const productoCatalogo = mapaProductos.get(itemPedido.productoId)!;
      const precioUnitario = productoCatalogo.precio;
      const subtotalRenglon = precioUnitario * itemPedido.cantidad;
      return {
        productoId: productoCatalogo.id,
        codigo: productoCatalogo.codigo,
        descripcion: productoCatalogo.descripcion,
        cantidad: itemPedido.cantidad,
        precioUnitario,
        subtotal: subtotalRenglon,
      };
    });

    const totalFactura = renglonesCalculados.reduce((suma, r) => suma + r.subtotal, 0);

    let montoRecibidoContado: number | null = null;
    if (compraCliente.pago.forma === "contado") {
      montoRecibidoContado = compraCliente.pago.montoRecibido ?? totalFactura;
      if (montoRecibidoContado < totalFactura) {
        throw new ApiError(
          422,
          "MONTO_INSUFICIENTE",
          "El monto recibido no alcanza para cubrir el total de la venta.",
        );
      }
    }

    if (compraCliente.pago.forma === "cuenta_corriente" && clienteComprador) {
      const saldoActualCliente = await saldoDeCliente(tx, clienteComprador.id, negocioId);
      const nuevoSaldoCliente = saldoActualCliente + totalFactura;

      if (
        clienteComprador.limiteCredito !== null &&
        nuevoSaldoCliente > clienteComprador.limiteCredito
      ) {
        const excedente = nuevoSaldoCliente - clienteComprador.limiteCredito;
        throw new ApiError(
          422,
          "LIMITE_CREDITO_EXCEDIDO",
          "La venta supera el límite de crédito disponible del cliente.",
          [
            {
              saldoActual: saldoActualCliente,
              limite: clienteComprador.limiteCredito,
              excedente,
            },
          ],
        );
      }
    }

    const numeroAsignado = await calcularProximoNumero(tx, negocioId);
    const fechaEmision = opciones.fecha ?? new Date();
    const numeroFormateado = formatearNumeroFactura(PUNTO_DE_VENTA, numeroAsignado);

    const datosTarjeta =
      compraCliente.pago.forma === "tarjeta" ? compraCliente.pago.tarjeta : null;

    const [facturaInsertada] = await tx
      .insert(facturas)
      .values({
        negocioId,
        puntoVenta: PUNTO_DE_VENTA,
        numero: numeroAsignado,
        fecha: fechaEmision,
        clienteId: compraCliente.clienteId,
        usuarioId: usuarioVendedor.id,
        total: totalFactura,
        formaPago: compraCliente.pago.forma,
        montoRecibido: montoRecibidoContado,
        tarjetaTipo: datosTarjeta ? datosTarjeta.tipo : null,
        tarjetaMarca: datosTarjeta ? datosTarjeta.marca : null,
        tarjetaUltimos4: datosTarjeta ? datosTarjeta.ultimos4 : null,
        estado: "emitida",
      })
      .returning();

    await tx.insert(facturaItems).values(
      renglonesCalculados.map((renglon) => ({
        facturaId: facturaInsertada.id,
        productoId: renglon.productoId,
        codigo: renglon.codigo,
        descripcion: renglon.descripcion,
        cantidad: renglon.cantidad,
        precioUnitario: renglon.precioUnitario,
        subtotal: renglon.subtotal,
      })),
    );

    for (const renglon of renglonesCalculados) {
      await moverStock(tx, {
        negocioId,
        productoId: renglon.productoId,
        cantidad: -renglon.cantidad,
        tipo: "venta",
        motivo: `Venta ${numeroFormateado}`,
        usuarioId: usuarioVendedor.id,
        facturaId: facturaInsertada.id,
        fecha: fechaEmision,
      });
    }

    if (compraCliente.pago.forma === "cuenta_corriente" && clienteComprador) {
      await tx.insert(movimientosCuenta).values({
        negocioId,
        clienteId: clienteComprador.id,
        facturaId: facturaInsertada.id,
        pagoId: null,
        tipo: "debito",
        importe: totalFactura,
        descripcion: `Factura ${numeroFormateado}`,
        fecha: fechaEmision,
      });
    }

    return facturaInsertada.id;
  });

  return obtenerFactura(usuarioVendedor, idFacturaCreada);
}

export async function anularFactura(
  usuarioAdmin: UsuarioSesion,
  idFactura: number,
  datosSinValidar: unknown,
  opciones: { fecha?: Date } = {},
) {
  exigirAdmin(usuarioAdmin);

  const datosAnulacion = validar(esquemaAnulacion, datosSinValidar);
  const negocioId = usuarioAdmin.negocioId;

  await db.transaction(async (tx) => {
    const facturaExistente = await tx
      .select()
      .from(facturas)
      .where(and(eq(facturas.id, idFactura), eq(facturas.negocioId, negocioId)))
      .get();

    if (!facturaExistente) throw noEncontrado("La factura");

    if (facturaExistente.estado === "anulada") {
      throw new ApiError(409, "FACTURA_ANULADA", "La factura ya se encuentra anulada.");
    }

    const fechaAnulacion = opciones.fecha ?? new Date();
    const numeroFormateado = formatearNumeroFactura(
      facturaExistente.puntoVenta,
      facturaExistente.numero,
    );

    await tx
      .update(facturas)
      .set({
        estado: "anulada",
        motivoAnulacion: datosAnulacion.motivo,
        fechaAnulacion,
        usuarioAnulacionId: usuarioAdmin.id,
      })
      .where(and(eq(facturas.id, idFactura), eq(facturas.negocioId, negocioId)));

    const renglones = await tx
      .select()
      .from(facturaItems)
      .where(eq(facturaItems.facturaId, idFactura));

    for (const renglon of renglones) {
      await moverStock(tx, {
        negocioId,
        productoId: renglon.productoId,
        cantidad: renglon.cantidad,
        tipo: "anulacion",
        motivo: `Anulación ${numeroFormateado}: ${datosAnulacion.motivo}`,
        usuarioId: usuarioAdmin.id,
        facturaId: idFactura,
        fecha: fechaAnulacion,
      });
    }

    if (
      facturaExistente.formaPago === "cuenta_corriente" &&
      facturaExistente.clienteId !== null
    ) {
      await tx.insert(movimientosCuenta).values({
        negocioId,
        clienteId: facturaExistente.clienteId,
        facturaId: idFactura,
        pagoId: null,
        tipo: "credito",
        importe: facturaExistente.total,
        descripcion: `Anulación factura ${numeroFormateado}`,
        fecha: fechaAnulacion,
      });
    }
  });

  return obtenerFactura(usuarioAdmin, idFactura);
}

type FiltrosFacturas = {
  q?: string;
  desde?: string;
  hasta?: string;
  clienteId?: string;
  vendedorId?: string;
  forma?: string;
  estado?: string;
  page?: string;
  pageSize?: string;
};

export async function listarFacturas(usuario: UsuarioSesion, parametros: FiltrosFacturas) {
  const { pagina, tamanoPagina, salto } = leerPaginacion(parametros);

  const condiciones = [eq(facturas.negocioId, usuario.negocioId)];

  if (parametros.desde) condiciones.push(gte(facturas.fecha, inicioDelDia(parametros.desde)));

  if (parametros.hasta) condiciones.push(lte(facturas.fecha, finDelDia(parametros.hasta)));

  if (parametros.clienteId) condiciones.push(eq(facturas.clienteId, Number(parametros.clienteId)));

  if (parametros.vendedorId) condiciones.push(eq(facturas.usuarioId, Number(parametros.vendedorId)));

  if (
    parametros.forma === "contado" ||
    parametros.forma === "tarjeta" ||
    parametros.forma === "cuenta_corriente"
  ) {
    condiciones.push(eq(facturas.formaPago, parametros.forma));
  }

  if (parametros.estado === "emitida" || parametros.estado === "anulada") {
    condiciones.push(eq(facturas.estado, parametros.estado));
  }

  if (parametros.q) {
    const textoBuscado = parametros.q.trim();
    const soloDigitos = Number(textoBuscado.replace(/\D/g, ""));
    if (!Number.isNaN(soloDigitos) && soloDigitos > 0) {
      condiciones.push(
        or(eq(facturas.numero, soloDigitos), like(clientes.nombre, `%${textoBuscado}%`))!,
      );
    } else {
      condiciones.push(like(clientes.nombre, `%${textoBuscado}%`));
    }
  }

  const filtro = and(...condiciones);

  const filas = await db
    .select({
      factura: facturas,
      nombreCliente: clientes.nombre,
      tipoDocCliente: clientes.tipoDoc,
      nroDocCliente: clientes.nroDoc,
      nombreVendedor: usuarios.nombre,
    })
    .from(facturas)
    .leftJoin(clientes, eq(facturas.clienteId, clientes.id))
    .innerJoin(usuarios, eq(facturas.usuarioId, usuarios.id))
    .where(filtro)
    .orderBy(desc(facturas.fecha), desc(facturas.id))
    .limit(tamanoPagina)
    .offset(salto);

  const [{ total }] = await db
    .select({ total: count() })
    .from(facturas)
    .leftJoin(clientes, eq(facturas.clienteId, clientes.id))
    .where(filtro);

  const filtroEmitidas = and(filtro, eq(facturas.estado, "emitida"));
  const [{ totalEmitido }] = await db
    .select({ totalEmitido: sql<number>`coalesce(sum(${facturas.total}), 0)` })
    .from(facturas)
    .leftJoin(clientes, eq(facturas.clienteId, clientes.id))
    .where(filtroEmitidas);

  const datos = filas.map((fila) => ({
    id: fila.factura.id,
    puntoVenta: fila.factura.puntoVenta,
    numero: fila.factura.numero,
    numeroFormateado: formatearNumeroFactura(fila.factura.puntoVenta, fila.factura.numero),
    fecha: fila.factura.fecha.toISOString(),
    estado: fila.factura.estado,
    cliente:
      fila.factura.clienteId && fila.nombreCliente
        ? {
            id: fila.factura.clienteId,
            nombre: fila.nombreCliente,
            tipoDoc: fila.tipoDocCliente!,
            nroDoc: formatearDocumento(fila.tipoDocCliente!, fila.nroDocCliente!),
          }
        : null,
    vendedor: { id: fila.factura.usuarioId, nombre: fila.nombreVendedor },
    total: fila.factura.total,
    formaPago: fila.factura.formaPago,
  }));

  return {
    ...respuestaPaginada(datos, pagina, tamanoPagina, total),
    totalEmitido: Number(totalEmitido),
  };
}

export async function obtenerFactura(usuario: UsuarioSesion, idFactura: number) {
  const fila = await db
    .select({
      factura: facturas,
      nombreCliente: clientes.nombre,
      tipoDocCliente: clientes.tipoDoc,
      nroDocCliente: clientes.nroDoc,
      domicilioCliente: clientes.domicilio,
      nombreVendedor: usuarios.nombre,
    })
    .from(facturas)
    .leftJoin(clientes, eq(facturas.clienteId, clientes.id))
    .innerJoin(usuarios, eq(facturas.usuarioId, usuarios.id))
    .where(and(eq(facturas.id, idFactura), eq(facturas.negocioId, usuario.negocioId)))
    .get();

  if (!fila) throw noEncontrado("La factura");

  const { factura } = fila;

  const renglones = await db
    .select()
    .from(facturaItems)
    .where(eq(facturaItems.facturaId, idFactura));

  let detallePago:
    | { forma: "contado"; montoRecibido: number; vuelto: number }
    | {
        forma: "tarjeta";
        tarjeta: { tipo: "debito" | "credito"; marca: string; ultimos4: string };
      }
    | { forma: "cuenta_corriente" };

  if (factura.formaPago === "contado") {
    const recibido = factura.montoRecibido ?? factura.total;
    detallePago = {
      forma: "contado",
      montoRecibido: recibido,
      vuelto: recibido - factura.total,
    };
  } else if (factura.formaPago === "tarjeta") {
    detallePago = {
      forma: "tarjeta",
      tarjeta: {
        tipo: factura.tarjetaTipo ?? "debito",
        marca: factura.tarjetaMarca ?? "Visa",
        ultimos4: factura.tarjetaUltimos4 ?? "0000",
      },
    };
  } else {
    detallePago = { forma: "cuenta_corriente" };
  }

  let datosAnulacion = null;
  if (factura.estado === "anulada") {
    let usuarioAnulacion = null;
    if (factura.usuarioAnulacionId) {
      const filaAdmin = await db
        .select({ id: usuarios.id, nombre: usuarios.nombre })
        .from(usuarios)
        .where(
          and(
            eq(usuarios.id, factura.usuarioAnulacionId),
            eq(usuarios.negocioId, usuario.negocioId),
          ),
        )
        .get();
      if (filaAdmin) usuarioAnulacion = filaAdmin;
    }
    datosAnulacion = {
      fecha: (factura.fechaAnulacion ?? factura.fecha).toISOString(),
      motivo: factura.motivoAnulacion ?? "",
      usuario: usuarioAnulacion,
    };
  }

  const respuestaBase = {
    id: factura.id,
    puntoVenta: factura.puntoVenta,
    numero: factura.numero,
    numeroFormateado: formatearNumeroFactura(factura.puntoVenta, factura.numero),
    fecha: factura.fecha.toISOString(),
    estado: factura.estado,
    cliente:
      factura.clienteId && fila.nombreCliente
        ? {
            id: factura.clienteId,
            nombre: fila.nombreCliente,
            tipoDoc: fila.tipoDocCliente!,
            nroDoc: formatearDocumento(fila.tipoDocCliente!, fila.nroDocCliente!),
            domicilio: fila.domicilioCliente,
          }
        : null,
    vendedor: { id: factura.usuarioId, nombre: fila.nombreVendedor },
    items: renglones.map((r) => ({
      productoId: r.productoId,
      codigo: r.codigo,
      descripcion: r.descripcion,
      cantidad: r.cantidad,
      precioUnitario: r.precioUnitario,
      subtotal: r.subtotal,
    })),
    total: factura.total,
    pago: detallePago,
    ...(datosAnulacion ? { anulacion: datosAnulacion } : {}),
  };

  if (factura.formaPago === "cuenta_corriente" && factura.clienteId) {
    const saldoCliente = await saldoDeCliente(db, factura.clienteId, usuario.negocioId);
    return { ...respuestaBase, saldoCliente };
  }

  return respuestaBase;
}

export type FacturaCompleta = Awaited<ReturnType<typeof obtenerFactura>>;

async function calcularProximoNumero(conexion: Conexion, negocioId: number): Promise<number> {
  const fila = await conexion
    .select({ ultimo: sql<number>`coalesce(max(${facturas.numero}), 0)` })
    .from(facturas)
    .where(and(eq(facturas.negocioId, negocioId), eq(facturas.puntoVenta, PUNTO_DE_VENTA)))
    .get();
  return Number(fila?.ultimo ?? 0) + 1;
}
