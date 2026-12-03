import { and, eq, ne } from "drizzle-orm";
import { db } from "@/basedatos/conexion";
import { usuarios } from "@/basedatos/esquema";
import { esquemaMiPerfil } from "@/esquemas/usuarios";
import { ApiError, noEncontrado } from "./errores";
import { validar, type UsuarioSesion } from "./comunes";

export async function editarMiPerfil(usuario: UsuarioSesion, datosSinValidar: unknown) {
  const datos = validar(esquemaMiPerfil, datosSinValidar);
  const emailNormalizado = datos.email.toLowerCase();

  const otroUsuario = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.email, emailNormalizado), ne(usuarios.id, usuario.id)))
    .get();

  if (otroUsuario) {
    throw new ApiError(409, "EMAIL_DUPLICADO", "Ya existe una cuenta registrada con ese email.", [
      { campo: "email", mensaje: "Ya existe una cuenta registrada con ese email." },
    ]);
  }

  const [actualizado] = await db
    .update(usuarios)
    .set({ nombre: datos.nombre, email: emailNormalizado })
    .where(and(eq(usuarios.id, usuario.id), eq(usuarios.negocioId, usuario.negocioId)))
    .returning();

  if (!actualizado) throw noEncontrado("El usuario");

  return {
    id: actualizado.id,
    nombre: actualizado.nombre,
    email: actualizado.email,
    rol: actualizado.rol,
  };
}
