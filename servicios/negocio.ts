import { count, eq } from "drizzle-orm";
import { db } from "@/basedatos/conexion";
import { categorias, clientes, facturas, negocios, productos } from "@/basedatos/esquema";
import { esquemaNegocioEdicion } from "@/esquemas/usuarios";
import { aNegocioPublico } from "./autenticacion";
import { exigirAdmin, validar, type UsuarioSesion } from "./comunes";
import { noEncontrado } from "./errores";

export async function obtenerEstadoNegocio(usuario: UsuarioSesion) {
  const negocio = await db
    .select()
    .from(negocios)
    .where(eq(negocios.id, usuario.negocioId))
    .get();

  if (!negocio) throw noEncontrado("El negocio");

  const [[{ totalProd }], [{ totalCat }], [{ totalCli }], [{ totalFac }]] = await Promise.all([
    db.select({ totalProd: count() }).from(productos).where(eq(productos.negocioId, usuario.negocioId)),
    db.select({ totalCat: count() }).from(categorias).where(eq(categorias.negocioId, usuario.negocioId)),
    db.select({ totalCli: count() }).from(clientes).where(eq(clientes.negocioId, usuario.negocioId)),
    db.select({ totalFac: count() }).from(facturas).where(eq(facturas.negocioId, usuario.negocioId)),
  ]);

  const esVacio =
    Number(totalProd) === 0 &&
    Number(totalCat) === 0 &&
    Number(totalCli) === 0 &&
    Number(totalFac) === 0;

  return {
    negocio: aNegocioPublico(negocio),
    esVacio,
    totales: {
      productos: Number(totalProd),
      categorias: Number(totalCat),
      clientes: Number(totalCli),
      facturas: Number(totalFac),
    },
  };
}

export async function editarNegocio(usuario: UsuarioSesion, datosSinValidar: unknown) {
  exigirAdmin(usuario);

  const datos = validar(esquemaNegocioEdicion, datosSinValidar);

  const [negocioEditado] = await db
    .update(negocios)
    .set({
      nombre: datos.nombre,
      cuit: datos.cuit ? datos.cuit : null,
      domicilio: datos.domicilio ? datos.domicilio : null,
      telefono: datos.telefono ? datos.telefono : null,
    })
    .where(eq(negocios.id, usuario.negocioId))
    .returning();

  if (!negocioEditado) throw noEncontrado("El negocio");

  return aNegocioPublico(negocioEditado);
}
