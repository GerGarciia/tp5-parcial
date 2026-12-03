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
  usuarios,
} from "./esquema";
import {
  iniciarSesion,
  cambiarContrasena,
  registrarNegocio,
  buscarUsuarioDeSesion,
} from "@/servicios/autenticacion";
import { editarMiPerfil } from "@/servicios/usuarios";
import { editarNegocio, obtenerEstadoNegocio } from "@/servicios/negocio";
import { listarCategorias, crearCategoria, editarCategoria } from "@/servicios/categorias";
import { listarProductos, crearProducto, editarProducto, obtenerProducto } from "@/servicios/productos";
import { registrarMovimientoManual, listarMovimientosStock } from "@/servicios/stock";
import {
  listarClientes,
  crearCliente,
  editarCliente,
  obtenerCliente,
  obtenerCuentaCorriente,
  saldoDeCliente,
} from "@/servicios/clientes";
import {
  emitirFactura,
  anularFactura,
  obtenerFactura,
  listarFacturas,
  obtenerProximoNumeroFactura,
} from "@/servicios/facturas";
import { registrarPago, obtenerPago } from "@/servicios/pagos";
import { obtenerTablero } from "@/servicios/tablero";
import { ApiError } from "@/servicios/errores";

let erroresTotales = 0;

function afirmar(condicion: boolean, mensaje: string) {
  if (!condicion) {
    console.error(`❌ FALLÓ: ${mensaje}`);
    erroresTotales++;
  } else {
    console.log(`✓ OK: ${mensaje}`);
  }
}

async function esperarError(promesa: Promise<unknown>, codigoEsperado: string, mensaje: string) {
  try {
    await promesa;
    console.error(`❌ FALLÓ (debía lanzar error ${codigoEsperado}): ${mensaje}`);
    erroresTotales++;
  } catch (error) {
    if (error instanceof ApiError && error.code === codigoEsperado) {
      console.log(`✓ OK (capturado ${codigoEsperado}): ${mensaje}`);
    } else {
      console.error(`❌ FALLÓ (código incorrecto ${(error as ApiError)?.code}): ${mensaje}`, error);
      erroresTotales++;
    }
  }
}

async function limpiarTodo() {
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
}

async function ejecutarPruebas() {
  console.log("=== INICIANDO VERIFICACIÓN MULTI-TENANT Y AISLAMIENTO ===");

  await limpiarTodo();

  console.log("\n--- 1. Registro de Usuario A + Límite de 1 cuenta por IP ---");
  const usuarioA = await registrarNegocio(
    {
      nombreNegocio: "Almacén Norte",
      cuit: "20-11111111-1",
      domicilio: "Calle 1 #100",
      telefono: "11 1111-1111",
      nombre: "Ana Norte",
      email: "ana@almacennorte.test",
      password: "password1234",
    },
    { ipRegistro: "203.0.113.10" },
  );
  afirmar(usuarioA.id > 0 && usuarioA.negocioId > 0, "Usuario A y Negocio A registrados con éxito");

  await esperarError(
    registrarNegocio(
      {
        nombreNegocio: "Segundo Intento Misma IP",
        nombre: "Otro Usuario",
        email: "otro@mismaip.test",
        password: "password1234",
      },
      { ipRegistro: "203.0.113.10" },
    ),
    "LIMITE_REGISTRO_IP",
    "Bloquea segundo registro desde la misma IP (403 LIMITE_REGISTRO_IP)",
  );

  const loginA = await iniciarSesion({ email: "ana@almacennorte.test", password: "password1234" });
  afirmar(loginA.negocioId === usuarioA.negocioId, "Login de Usuario A devuelve su negocio correcto");

  await esperarError(
    iniciarSesion({ email: "ana@almacennorte.test", password: "incorrecta" }),
    "CREDENCIALES_INVALIDAS",
    "Login con contraseña incorrecta es rechazado",
  );

  const estadoInicialA = await obtenerEstadoNegocio(usuarioA);
  afirmar(estadoInicialA.esVacio === true, "Negocio A arranca 100% vacío (sin datos precargados)");

  console.log("\n--- 2. Operaciones completas en Negocio A ---");
  const catA = await crearCategoria(usuarioA, { nombre: "Bebidas" });
  const prodA = await crearProducto(usuarioA, {
    codigo: "COD-001",
    descripcion: "Agua 2L",
    categoriaId: catA.id,
    precio: 150000,
    stockMinimo: 5,
    stockInicial: 20,
  });
  afirmar(prodA.existencia === 20, "Producto A creado con stock inicial 20");

  await registrarMovimientoManual(usuarioA, prodA.id, {
    tipo: "egreso",
    cantidad: 2,
    motivo: "Rotura",
  });
  afirmar((await obtenerProducto(usuarioA, prodA.id)).existencia === 18, "Stock A descontado a 18");

  const cliA = await crearCliente(usuarioA, {
    tipoDoc: "DNI",
    nroDoc: "30111222",
    nombre: "Cliente A",
    cuentaCorriente: true,
    limiteCredito: 500000,
  });

  const facA1 = await emitirFactura(usuarioA, {
    clienteId: cliA.id,
    items: [{ productoId: prodA.id, cantidad: 2 }],
    pago: { forma: "cuenta_corriente" },
  });
  afirmar(facA1.numeroFormateado === "0001-00000001" && facA1.total === 300000, "Factura 1 en Negocio A emitida");

  const pagoA = await registrarPago(usuarioA, cliA.id, {
    importe: 100000,
    medio: "efectivo",
  });
  afirmar(pagoA.saldoCliente === 200000 && pagoA.numeroRecibo === "R 0001-00000001", "Pago 1 en Negocio A registrado");

  const facA2 = await emitirFactura(usuarioA, {
    clienteId: null,
    items: [{ productoId: prodA.id, cantidad: 1 }],
    pago: { forma: "contado", montoRecibido: 200000 },
  });
  await anularFactura(usuarioA, facA2.id, { motivo: "Error de carga" });
  afirmar((await obtenerProducto(usuarioA, prodA.id)).existencia === 16, "Stock A consistente tras venta y anulación");

  console.log("\n--- 3. Registro de Usuario B (otra IP) y verificación de AISLAMIENTO TOTAL ---");
  const usuarioB = await registrarNegocio(
    {
      nombreNegocio: "Kiosco Sur",
      cuit: "20-22222222-2",
      domicilio: "Calle 2 #200",
      telefono: "11 2222-2222",
      nombre: "Bruno Sur",
      email: "bruno@kioscosur.test",
      password: "password5678",
    },
    { ipRegistro: "198.51.100.25" },
  );
  afirmar(usuarioB.negocioId !== usuarioA.negocioId, "Negocio B tiene su propio negocioId");

  const [catsB, prodsB, clisB, facsB, movsB, tableroB, proximoB] = await Promise.all([
    listarCategorias(usuarioB, { todas: "true" }),
    listarProductos(usuarioB, { activo: "todos" }),
    listarClientes(usuarioB, { activo: "todos" }),
    listarFacturas(usuarioB, {}),
    listarMovimientosStock(usuarioB, {}),
    obtenerTablero(usuarioB),
    obtenerProximoNumeroFactura(usuarioB),
  ]);

  afirmar(catsB.length === 0, "Negocio B ve 0 categorías de Negocio A");
  afirmar(prodsB.total === 0, "Negocio B ve 0 productos de Negocio A");
  afirmar(clisB.total === 0, "Negocio B ve 0 clientes de Negocio A");
  afirmar(facsB.total === 0, "Negocio B ve 0 facturas de Negocio A");
  afirmar(movsB.total === 0, "Negocio B ve 0 movimientos de stock de Negocio A");
  afirmar(
    tableroB.hoy.importe === 0 &&
      tableroB.mes.importe === 0 &&
      tableroB.cuentasCorrientes.totalAdeudado === 0 &&
      tableroB.masVendidos.length === 0 &&
      tableroB.negocioVacio === true,
    "Tablero de Negocio B no mezcla ninguna métrica de Negocio A",
  );
  afirmar(proximoB.numero === 1, "Numeración de Negocio B empieza en 1 independientemente");

  console.log("\n--- 4. Intentos cruzados por ID (protección IDOR) ---");
  await esperarError(obtenerProducto(usuarioB, prodA.id), "NO_ENCONTRADO", "B no puede leer producto de A");
  await esperarError(editarProducto(usuarioB, prodA.id, { descripcion: "Hack" }), "NO_ENCONTRADO", "B no puede editar producto de A");
  await esperarError(editarCategoria(usuarioB, catA.id, { nombre: "Hack" }), "NO_ENCONTRADO", "B no puede editar categoría de A");
  await esperarError(
    registrarMovimientoManual(usuarioB, prodA.id, { tipo: "ingreso", cantidad: 5, motivo: "Reposición" }),
    "NO_ENCONTRADO",
    "B no puede mover stock de un producto de A",
  );
  await esperarError(obtenerCliente(usuarioB, cliA.id), "NO_ENCONTRADO", "B no puede leer cliente de A");
  await esperarError(editarCliente(usuarioB, cliA.id, { nombre: "Hack" }), "NO_ENCONTRADO", "B no puede editar cliente de A");
  await esperarError(obtenerCuentaCorriente(usuarioB, cliA.id, {}), "NO_ENCONTRADO", "B no puede leer cuenta corriente de A");
  await esperarError(
    registrarPago(usuarioB, cliA.id, { importe: 50000, medio: "efectivo" }),
    "NO_ENCONTRADO",
    "B no puede registrar pago en cliente de A",
  );
  await esperarError(obtenerFactura(usuarioB, facA1.id), "NO_ENCONTRADO", "B no puede leer factura de A");
  await esperarError(anularFactura(usuarioB, facA1.id, { motivo: "Hack" }), "NO_ENCONTRADO", "B no puede anular factura de A");
  await esperarError(obtenerPago(usuarioB, pagoA.id), "NO_ENCONTRADO", "B no puede leer recibo de pago de A");
  await esperarError(
    emitirFactura(usuarioB, {
      clienteId: null,
      items: [{ productoId: prodA.id, cantidad: 1 }],
      pago: { forma: "contado" },
    }),
    "NO_ENCONTRADO",
    "B no puede facturar un producto perteneciente a A",
  );

  console.log("\n--- 5. Datos idénticos en Negocio B sin colisiones ni cruces ---");
  const catB = await crearCategoria(usuarioB, { nombre: "Bebidas" });
  const prodB = await crearProducto(usuarioB, {
    codigo: "COD-001",
    descripcion: "Gaseosa B",
    categoriaId: catB.id,
    precio: 220000,
    stockMinimo: 3,
    stockInicial: 10,
  });
  const cliB = await crearCliente(usuarioB, {
    tipoDoc: "DNI",
    nroDoc: "30111222",
    nombre: "Cliente B (mismo DNI)",
    cuentaCorriente: true,
    limiteCredito: 900000,
  });
  const facB1 = await emitirFactura(usuarioB, {
    clienteId: cliB.id,
    items: [{ productoId: prodB.id, cantidad: 3 }],
    pago: { forma: "cuenta_corriente" },
  });
  const pagoB1 = await registrarPago(usuarioB, cliB.id, { importe: 160000, medio: "transferencia" });

  afirmar(facB1.numeroFormateado === "0001-00000001", "Negocio B emite su propia 0001-00000001");
  afirmar(pagoB1.numeroRecibo === "R 0001-00000001", "Negocio B emite su propio recibo R 0001-00000001");

  const saldoA = await saldoDeCliente(db, cliA.id, usuarioA.negocioId);
  const saldoB = await saldoDeCliente(db, cliB.id, usuarioB.negocioId);
  afirmar(saldoA === 200000 && saldoB === 500000, "Saldos de Negocio A ($2.000) y Negocio B ($5.000) completamente aislados");

  const listaProdsA = await listarProductos(usuarioA, {});
  const listaProdsB = await listarProductos(usuarioB, {});
  afirmar(
    listaProdsA.total === 1 &&
      listaProdsA.data[0].descripcion === "Agua 2L" &&
      listaProdsB.total === 1 &&
      listaProdsB.data[0].descripcion === "Gaseosa B",
    "Cada negocio ve exclusivamente sus propios productos",
  );

  console.log("\n--- 6. Edición del propio usuario y negocio únicamente ---");
  const perfilEditado = await editarMiPerfil(usuarioA, {
    nombre: "Ana María Norte",
    email: "ana.nueva@almacennorte.test",
  });
  afirmar(perfilEditado.nombre === "Ana María Norte", "Usuario A puede editar su propio perfil");

  await esperarError(
    editarMiPerfil(usuarioB, { nombre: "Bruno", email: "ana.nueva@almacennorte.test" }),
    "EMAIL_DUPLICADO",
    "Usuario B no puede apropiarse del email de Usuario A",
  );

  await cambiarContrasena(usuarioA, { actual: "password1234", nueva: "nuevaclave9999" });
  const usuarioARecargado = await buscarUsuarioDeSesion(usuarioA.id);
  afirmar(usuarioARecargado?.email === "ana.nueva@almacennorte.test", "Sesión refleja cambio de perfil");

  const negocioEditado = await editarNegocio(usuarioA, {
    nombre: "Almacén Norte Renovado",
    cuit: "20-11111111-1",
    domicilio: "Nueva Dir 456",
    telefono: "11 9999-0000",
  });
  afirmar(
    negocioEditado.nombre === "Almacén Norte Renovado" &&
      (await obtenerEstadoNegocio(usuarioB)).negocio.nombre === "Kiosco Sur",
    "Editar Negocio A no afecta a Negocio B",
  );

  await limpiarTodo();

  console.log("\n=======================================================");
  if (erroresTotales === 0) {
    console.log("🎉 TODAS LAS VERIFICACIONES MULTI-TENANT PASARON CON ÉXITO SIN ERRORES!");
  } else {
    console.error(`💥 SE DETECTARON ${erroresTotales} ERRORES.`);
    process.exit(1);
  }
}

ejecutarPruebas().catch((err) => {
  console.error("Error inesperado en pruebas:", err);
  process.exit(1);
});
