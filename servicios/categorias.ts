import { and, asc, eq, ne, sql } from "drizzle-orm";

import { db } from "@/basedatos/conexion";

import { categorias, productos } from "@/basedatos/esquema";

import { esquemaCategoriaEdicion, esquemaCategoriaNueva } from "@/esquemas/productos";

import { ApiError, noEncontrado } from "./errores";

import { exigirAdmin, validar, type UsuarioSesion } from "./comunes";

const cantidadProductosActivos = sql<number>`(
  select count(*) from ${productos}
  where ${productos.categoriaId} = "categorias"."id"
    and ${productos.negocioId} = "categorias"."negocio_id"
    and ${productos.activo} = 1
)`;

export async function listarCategorias(usuario: UsuarioSesion, parametros: { todas?: string } = {}) {
  const verTodas = parametros.todas === "true" && usuario.rol === "admin";

  const filtro = verTodas
    ? eq(categorias.negocioId, usuario.negocioId)
    : and(eq(categorias.negocioId, usuario.negocioId), eq(categorias.activa, true));

  return db
    .select({
      id: categorias.id,
      nombre: categorias.nombre,
      activa: categorias.activa,
      cantidadProductos: cantidadProductosActivos,
    })
    .from(categorias)
    .where(filtro)
    .orderBy(asc(categorias.nombre));
}

export async function crearCategoria(usuario: UsuarioSesion, datosSinValidar: unknown) {
  exigirAdmin(usuario);

  const datos = validar(esquemaCategoriaNueva, datosSinValidar);

  await verificarNombreLibre(usuario.negocioId, datos.nombre);

  const [categoriaCreada] = await db
    .insert(categorias)
    .values({ negocioId: usuario.negocioId, nombre: datos.nombre })
    .returning();

  return categoriaCreada;
}

export async function editarCategoria(usuario: UsuarioSesion, idCategoria: number, datosSinValidar: unknown) {
  exigirAdmin(usuario);

  const datos = validar(esquemaCategoriaEdicion, datosSinValidar);

  const categoriaExistente = await db
    .select()
    .from(categorias)
    .where(and(eq(categorias.id, idCategoria), eq(categorias.negocioId, usuario.negocioId)))
    .get();
  if (!categoriaExistente) throw noEncontrado("La categoría");

  if (datos.nombre) await verificarNombreLibre(usuario.negocioId, datos.nombre, idCategoria);

  if (datos.activa === false) {
    const productoActivo = await db
      .select({ id: productos.id })
      .from(productos)
      .where(
        and(
          eq(productos.categoriaId, idCategoria),
          eq(productos.negocioId, usuario.negocioId),
          eq(productos.activo, true),
        ),
      )
      .get();

    if (productoActivo) {
      throw new ApiError(409, "CATEGORIA_EN_USO", "La categoría tiene productos activos y no se puede desactivar.");
    }
  }

  const [categoriaEditada] = await db
    .update(categorias)
    .set(datos)
    .where(and(eq(categorias.id, idCategoria), eq(categorias.negocioId, usuario.negocioId)))
    .returning();

  return categoriaEditada;
}

async function verificarNombreLibre(negocioId: number, nombre: string, idQueSeEdita?: number) {
  const condicion = idQueSeEdita
    ? and(
        eq(categorias.negocioId, negocioId),
        sql`lower(${categorias.nombre}) = lower(${nombre})`,
        ne(categorias.id, idQueSeEdita),
      )
    : and(eq(categorias.negocioId, negocioId), sql`lower(${categorias.nombre}) = lower(${nombre})`);

  const otraCategoria = await db.select({ id: categorias.id }).from(categorias).where(condicion).get();

  if (otraCategoria) {
    throw new ApiError(409, "NOMBRE_DUPLICADO", "Ya existe una categoría con ese nombre.", [
      { campo: "nombre", mensaje: "Ya existe una categoría con ese nombre." },
    ]);
  }
}
