import { and, asc, count, eq, like, lt, ne, or } from "drizzle-orm";

import { db } from "@/basedatos/conexion";

import { categorias, productos } from "@/basedatos/esquema";

import { esquemaProductoEdicion, esquemaProductoNuevo } from "@/esquemas/productos";

import { ApiError, noEncontrado } from "./errores";

import { exigirAdmin, leerPaginacion, respuestaPaginada, validar, type UsuarioSesion } from "./comunes";

import { moverStock } from "./stock";

type FiltrosProductos = {
  q?: string;
  categoriaId?: string;
  bajoMinimo?: string;
  activo?: string;
  page?: string;
  pageSize?: string;
};

export async function listarProductos(usuario: UsuarioSesion, parametros: FiltrosProductos) {
  const { pagina, tamanoPagina, salto } = leerPaginacion(parametros);

  const condiciones = [eq(productos.negocioId, usuario.negocioId)];

  if (parametros.q) {
    const textoBuscado = `%${parametros.q}%`;
    condiciones.push(or(like(productos.codigo, textoBuscado), like(productos.descripcion, textoBuscado))!);
  }

  if (parametros.categoriaId) condiciones.push(eq(productos.categoriaId, Number(parametros.categoriaId)));

  if (parametros.bajoMinimo === "true") condiciones.push(lt(productos.existencia, productos.stockMinimo));

  const filtroActivo = usuario.rol === "admin" ? (parametros.activo ?? "true") : "true";
  if (filtroActivo === "true") condiciones.push(eq(productos.activo, true));
  if (filtroActivo === "false") condiciones.push(eq(productos.activo, false));

  const filtro = and(...condiciones);

  const filas = await consultaProductos()
    .where(filtro)
    .orderBy(asc(productos.codigo))
    .limit(tamanoPagina)
    .offset(salto);

  const [{ total }] = await db.select({ total: count() }).from(productos).where(filtro);

  return respuestaPaginada(filas.map(aProductoPublico), pagina, tamanoPagina, total);
}

export async function obtenerProducto(usuario: UsuarioSesion, idProducto: number) {
  const fila = await consultaProductos()
    .where(and(eq(productos.id, idProducto), eq(productos.negocioId, usuario.negocioId)))
    .get();
  if (!fila) throw noEncontrado("El producto");
  return aProductoPublico(fila);
}

export async function crearProducto(
  usuario: UsuarioSesion,
  datosSinValidar: unknown,
  opciones: { fecha?: Date } = {},
) {
  exigirAdmin(usuario);

  const datos = validar(esquemaProductoNuevo, datosSinValidar);

  await verificarCodigoLibre(usuario.negocioId, datos.codigo);

  await verificarCategoriaActiva(usuario.negocioId, datos.categoriaId);

  const idProductoCreado = await db.transaction(async (tx) => {
    const [productoCreado] = await tx
      .insert(productos)
      .values({
        negocioId: usuario.negocioId,
        codigo: datos.codigo.toUpperCase(),
        descripcion: datos.descripcion,
        categoriaId: datos.categoriaId,
        precio: datos.precio,
        stockMinimo: datos.stockMinimo,
        existencia: 0,
      })
      .returning();

    if (datos.stockInicial && datos.stockInicial > 0) {
      await moverStock(tx, {
        negocioId: usuario.negocioId,
        productoId: productoCreado.id,
        cantidad: datos.stockInicial,
        tipo: "ingreso",
        motivo: "Stock inicial",
        usuarioId: usuario.id,
        fecha: opciones.fecha,
      });
    }

    return productoCreado.id;
  });

  return obtenerProducto(usuario, idProductoCreado);
}

export async function editarProducto(usuario: UsuarioSesion, idProducto: number, datosSinValidar: unknown) {
  exigirAdmin(usuario);

  const datos = validar(esquemaProductoEdicion, datosSinValidar);

  const productoExistente = await db
    .select()
    .from(productos)
    .where(and(eq(productos.id, idProducto), eq(productos.negocioId, usuario.negocioId)))
    .get();
  if (!productoExistente) throw noEncontrado("El producto");

  if (datos.codigo) {
    datos.codigo = datos.codigo.toUpperCase();
    await verificarCodigoLibre(usuario.negocioId, datos.codigo, idProducto);
  }

  if (datos.categoriaId) await verificarCategoriaActiva(usuario.negocioId, datos.categoriaId);

  await db
    .update(productos)
    .set(datos)
    .where(and(eq(productos.id, idProducto), eq(productos.negocioId, usuario.negocioId)));

  return obtenerProducto(usuario, idProducto);
}

function consultaProductos() {
  return db
    .select({ producto: productos, categoriaNombre: categorias.nombre })
    .from(productos)
    .innerJoin(categorias, eq(productos.categoriaId, categorias.id));
}

type FilaProducto = NonNullable<Awaited<ReturnType<ReturnType<typeof consultaProductos>["get"]>>>;

function aProductoPublico(fila: FilaProducto) {
  const { producto } = fila;
  return {
    id: producto.id,
    codigo: producto.codigo,
    descripcion: producto.descripcion,
    categoria: { id: producto.categoriaId, nombre: fila.categoriaNombre },
    precio: producto.precio,
    existencia: producto.existencia,
    stockMinimo: producto.stockMinimo,
    bajoMinimo: producto.existencia < producto.stockMinimo,
    activo: producto.activo,
  };
}

export type ProductoPublico = ReturnType<typeof aProductoPublico>;

async function verificarCodigoLibre(negocioId: number, codigo: string, idQueSeEdita?: number) {
  const condicion = idQueSeEdita
    ? and(
        eq(productos.negocioId, negocioId),
        eq(productos.codigo, codigo.toUpperCase()),
        ne(productos.id, idQueSeEdita),
      )
    : and(eq(productos.negocioId, negocioId), eq(productos.codigo, codigo.toUpperCase()));

  const otroProducto = await db.select({ id: productos.id }).from(productos).where(condicion).get();

  if (otroProducto) {
    throw new ApiError(409, "CODIGO_DUPLICADO", "Ya existe un producto con ese código.", [
      { campo: "codigo", mensaje: "Ya existe un producto con ese código." },
    ]);
  }
}

async function verificarCategoriaActiva(negocioId: number, idCategoria: number) {
  const categoria = await db
    .select()
    .from(categorias)
    .where(and(eq(categorias.id, idCategoria), eq(categorias.negocioId, negocioId)))
    .get();
  if (!categoria || !categoria.activa) {
    throw new ApiError(422, "VALIDACION", "Hay campos con errores.", [
      { campo: "categoriaId", mensaje: "La categoría no existe o está inactiva." },
    ]);
  }
}
