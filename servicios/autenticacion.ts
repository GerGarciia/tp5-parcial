import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/basedatos/conexion";
import { negocios, usuarios, type Negocio, type Usuario } from "@/basedatos/esquema";
import {
  esquemaCambioContrasena,
  esquemaLogin,
  esquemaRegistroNegocio,
} from "@/esquemas/usuarios";
import { ApiError } from "./errores";
import { validar, type NegocioSesion, type UsuarioSesion } from "./comunes";

export function aNegocioPublico(negocio: Negocio): NegocioSesion {
  return {
    id: negocio.id,
    nombre: negocio.nombre,
    cuit: negocio.cuit,
    domicilio: negocio.domicilio,
    telefono: negocio.telefono,
  };
}

export function aUsuarioPublico(fila: Usuario, negocio: Negocio): UsuarioSesion {
  return {
    id: fila.id,
    nombre: fila.nombre,
    email: fila.email,
    rol: fila.rol,
    sesionVersion: fila.sesionVersion,
    negocioId: fila.negocioId,
    negocio: aNegocioPublico(negocio),
  };
}

export async function existeRegistroParaIp(ipRegistro: string): Promise<boolean> {
  const existente = await db
    .select({ id: negocios.id })
    .from(negocios)
    .where(eq(negocios.ipRegistro, ipRegistro))
    .get();
  return existente !== undefined;
}

export async function iniciarSesion(datosSinValidar: unknown): Promise<UsuarioSesion> {
  const datos = validar(esquemaLogin, datosSinValidar);

  const emailBuscado = datos.email.toLowerCase();

  const resultado = await db
    .select({ usuario: usuarios, negocio: negocios })
    .from(usuarios)
    .innerJoin(negocios, eq(usuarios.negocioId, negocios.id))
    .where(eq(usuarios.email, emailBuscado))
    .get();

  const contrasenaCorrecta =
    resultado !== undefined &&
    (await bcrypt.compare(datos.password, resultado.usuario.hashContrasena));

  if (!resultado || !contrasenaCorrecta || !resultado.usuario.activo || !resultado.negocio.activo) {
    throw new ApiError(401, "CREDENCIALES_INVALIDAS", "El email o la contraseña son incorrectos.");
  }

  return aUsuarioPublico(resultado.usuario, resultado.negocio);
}

export async function registrarNegocio(
  datosSinValidar: unknown,
  opciones: { ipRegistro: string },
): Promise<UsuarioSesion> {
  const datos = validar(esquemaRegistroNegocio, datosSinValidar);
  const emailNormalizado = datos.email.toLowerCase();
  const ipRegistro = opciones.ipRegistro.trim() || "local";

  const yaRegistradoEnIp = await existeRegistroParaIp(ipRegistro);
  if (yaRegistradoEnIp) {
    throw new ApiError(
      403,
      "LIMITE_REGISTRO_IP",
      "Ya existe una cuenta registrada desde esta IP o dispositivo. Solo se permite un usuario por IP.",
    );
  }

  const existente = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(eq(usuarios.email, emailNormalizado))
    .get();

  if (existente) {
    throw new ApiError(409, "EMAIL_DUPLICADO", "Ya existe una cuenta registrada con ese email.", [
      { campo: "email", mensaje: "Ya existe una cuenta registrada con ese email." },
    ]);
  }

  const hashContrasena = await bcrypt.hash(datos.password, 10);

  try {
    return await db.transaction(async (tx) => {
      const [negocioCreado] = await tx
        .insert(negocios)
        .values({
          nombre: datos.nombreNegocio,
          cuit: datos.cuit ? datos.cuit : null,
          domicilio: datos.domicilio ? datos.domicilio : null,
          telefono: datos.telefono ? datos.telefono : null,
          ipRegistro,
          activo: true,
        })
        .returning();

      const [usuarioCreado] = await tx
        .insert(usuarios)
        .values({
          negocioId: negocioCreado.id,
          nombre: datos.nombre,
          email: emailNormalizado,
          hashContrasena,
          rol: "admin",
          sesionVersion: 1,
          activo: true,
        })
        .returning();

      return aUsuarioPublico(usuarioCreado, negocioCreado);
    });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : "";
    if (mensaje.includes("negocios_ip_registro_unico") || mensaje.includes("negocios.ip_registro")) {
      throw new ApiError(
        403,
        "LIMITE_REGISTRO_IP",
        "Ya existe una cuenta registrada desde esta IP o dispositivo. Solo se permite un usuario por IP.",
      );
    }
    if (mensaje.includes("usuarios_email_unique") || mensaje.includes("usuarios.email")) {
      throw new ApiError(409, "EMAIL_DUPLICADO", "Ya existe una cuenta registrada con ese email.", [
        { campo: "email", mensaje: "Ya existe una cuenta registrada con ese email." },
      ]);
    }
    throw error;
  }
}

export async function buscarUsuarioDeSesion(
  idUsuario: number,
  sesionVersion?: number,
): Promise<UsuarioSesion | null> {
  const resultado = await db
    .select({ usuario: usuarios, negocio: negocios })
    .from(usuarios)
    .innerJoin(negocios, eq(usuarios.negocioId, negocios.id))
    .where(eq(usuarios.id, idUsuario))
    .get();

  if (!resultado || !resultado.usuario.activo || !resultado.negocio.activo) return null;

  if (sesionVersion !== undefined && resultado.usuario.sesionVersion !== sesionVersion) {
    return null;
  }

  return aUsuarioPublico(resultado.usuario, resultado.negocio);
}

export async function cambiarContrasena(
  usuario: UsuarioSesion,
  datosSinValidar: unknown,
): Promise<{ nuevaSesionVersion: number }> {
  const datos = validar(esquemaCambioContrasena, datosSinValidar);

  const filaUsuario = await db
    .select()
    .from(usuarios)
    .where(and(eq(usuarios.id, usuario.id), eq(usuarios.negocioId, usuario.negocioId)))
    .get();

  const actualCorrecta =
    filaUsuario && (await bcrypt.compare(datos.actual, filaUsuario.hashContrasena));

  if (!actualCorrecta) {
    throw new ApiError(
      422,
      "CONTRASENA_ACTUAL_INCORRECTA",
      "La contraseña actual no es correcta.",
      [{ campo: "actual", mensaje: "La contraseña actual no es correcta." }],
    );
  }

  const hashNuevo = await bcrypt.hash(datos.nueva, 10);

  const [actualizado] = await db
    .update(usuarios)
    .set({
      hashContrasena: hashNuevo,
      sesionVersion: sql`${usuarios.sesionVersion} + 1`,
    })
    .where(and(eq(usuarios.id, usuario.id), eq(usuarios.negocioId, usuario.negocioId)))
    .returning({ sesionVersion: usuarios.sesionVersion });

  return { nuevaSesionVersion: actualizado.sesionVersion };
}
