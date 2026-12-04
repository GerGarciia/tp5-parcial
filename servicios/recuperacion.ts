import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/basedatos/conexion";
import { negocios, tokensRecuperacion, usuarios } from "@/basedatos/esquema";
import {
  esquemaRestablecerContrasena,
  esquemaSolicitarRecuperacion,
} from "@/esquemas/usuarios";
import { enviarCorreoRecuperacion, obtenerUrlBasePublica } from "@/lib/correo";
import { validar } from "./comunes";
import { ApiError } from "./errores";

const DURACION_TOKEN_MINUTOS = 30;
const VENTANA_LIMITE_MS = 15 * 60 * 1000;
const MAX_SOLICITUDES_IP_VENTANA = 5;
const MAX_SOLICITUDES_USUARIO_VENTANA = 3;

const solicitudesPorIpMemoria = new Map<string, number[]>();

export const MENSAJE_SOLICITUD_GENERICO =
  "Si existe una cuenta asociada a ese correo, te enviamos un enlace para restablecer tu contraseña. Revisá tu bandeja de entrada y la carpeta de spam.";

export function hashTokenRecuperacion(tokenPlano: string): string {
  return createHash("sha256").update(tokenPlano.trim().toLowerCase()).digest("hex");
}

function verificarLimiteIpMemoria(ip: string, ahoraMs: number): boolean {
  const limiteInicio = ahoraMs - VENTANA_LIMITE_MS;
  const previos = (solicitudesPorIpMemoria.get(ip) ?? []).filter((t) => t > limiteInicio);
  if (previos.length >= MAX_SOLICITUDES_IP_VENTANA) {
    solicitudesPorIpMemoria.set(ip, previos);
    return false;
  }
  previos.push(ahoraMs);
  solicitudesPorIpMemoria.set(ip, previos);
  return true;
}

export async function solicitarRecuperacionContrasena(
  datosSinValidar: unknown,
  opciones: {
    ipSolicitud: string;
    omitirEnvioCorreo?: boolean;
    capturarTokenParaPrueba?: (tokenPlano: string) => void;
  },
) {
  const datos = validar(esquemaSolicitarRecuperacion, datosSinValidar);
  const emailNormalizado = datos.email.toLowerCase();
  const ip = opciones.ipSolicitud.trim() || "local";
  const ahoraMs = Date.now();
  const inicioVentana = new Date(ahoraMs - VENTANA_LIMITE_MS);

  if (!verificarLimiteIpMemoria(ip, ahoraMs)) {
    throw new ApiError(
      429,
      "DEMASIADOS_INTENTOS",
      "Realizaste demasiadas solicitudes de recuperación. Esperá unos minutos antes de volver a intentar.",
    );
  }

  const [{ cantidadIpBd }] = await db
    .select({ cantidadIpBd: count() })
    .from(tokensRecuperacion)
    .where(
      and(
        eq(tokensRecuperacion.ipSolicitud, ip),
        gte(tokensRecuperacion.creadoEn, inicioVentana),
      ),
    );

  if (Number(cantidadIpBd) >= MAX_SOLICITUDES_IP_VENTANA) {
    throw new ApiError(
      429,
      "DEMASIADOS_INTENTOS",
      "Realizaste demasiadas solicitudes de recuperación. Esperá unos minutos antes de volver a intentar.",
    );
  }

  const encontrado = await db
    .select({ usuario: usuarios, negocio: negocios })
    .from(usuarios)
    .innerJoin(negocios, eq(usuarios.negocioId, negocios.id))
    .where(eq(usuarios.email, emailNormalizado))
    .get();

  if (!encontrado || !encontrado.usuario.activo || !encontrado.negocio.activo) {
    // Mismo mensaje y código 200 para evitar enumeración de usuarios
    return { mensaje: MENSAJE_SOLICITUD_GENERICO };
  }

  const [{ cantidadUsuario }] = await db
    .select({ cantidadUsuario: count() })
    .from(tokensRecuperacion)
    .where(
      and(
        eq(tokensRecuperacion.usuarioId, encontrado.usuario.id),
        gte(tokensRecuperacion.creadoEn, inicioVentana),
      ),
    );

  if (Number(cantidadUsuario) >= MAX_SOLICITUDES_USUARIO_VENTANA) {
    // No revela si el correo existe ni genera spam
    return { mensaje: MENSAJE_SOLICITUD_GENERICO };
  }

  const tokenPlano = randomBytes(32).toString("hex");
  const tokenHash = hashTokenRecuperacion(tokenPlano);
  const ahora = new Date(ahoraMs);
  const expiraEn = new Date(ahoraMs + DURACION_TOKEN_MINUTOS * 60 * 1000);

  await db.transaction(async (tx) => {
    await tx
      .update(tokensRecuperacion)
      .set({ usadoEn: ahora })
      .where(
        and(
          eq(tokensRecuperacion.usuarioId, encontrado.usuario.id),
          isNull(tokensRecuperacion.usadoEn),
        ),
      );

    await tx.insert(tokensRecuperacion).values({
      usuarioId: encontrado.usuario.id,
      tokenHash,
      ipSolicitud: ip,
      expiraEn,
    });
  });

  if (opciones.capturarTokenParaPrueba) {
    opciones.capturarTokenParaPrueba(tokenPlano);
  }

  if (!opciones.omitirEnvioCorreo) {
    const enlace = `${obtenerUrlBasePublica()}/recuperar-contrasena?token=${tokenPlano}`;
    await enviarCorreoRecuperacion({
      para: encontrado.usuario.email,
      nombreUsuario: encontrado.usuario.nombre,
      nombreNegocio: encontrado.negocio.nombre,
      enlace,
      minutosVigencia: DURACION_TOKEN_MINUTOS,
    });
  }

  return { mensaje: MENSAJE_SOLICITUD_GENERICO };
}

export async function verificarTokenRecuperacion(tokenPlano: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/i.test(tokenPlano.trim())) return false;

  const tokenHash = hashTokenRecuperacion(tokenPlano);
  const ahora = new Date();

  const registro = await db
    .select({
      tokenId: tokensRecuperacion.id,
      usuarioActivo: usuarios.activo,
      negocioActivo: negocios.activo,
    })
    .from(tokensRecuperacion)
    .innerJoin(usuarios, eq(tokensRecuperacion.usuarioId, usuarios.id))
    .innerJoin(negocios, eq(usuarios.negocioId, negocios.id))
    .where(
      and(
        eq(tokensRecuperacion.tokenHash, tokenHash),
        isNull(tokensRecuperacion.usadoEn),
        gt(tokensRecuperacion.expiraEn, ahora),
      ),
    )
    .get();

  return Boolean(registro && registro.usuarioActivo && registro.negocioActivo);
}

export async function restablecerContrasenaConToken(datosSinValidar: unknown) {
  const datos = validar(esquemaRestablecerContrasena, datosSinValidar);
  const tokenHash = hashTokenRecuperacion(datos.token);
  const ahora = new Date();
  const hashNuevo = await bcrypt.hash(datos.nueva, 10);

  await db.transaction(async (tx) => {
    const [reclamado] = await tx
      .update(tokensRecuperacion)
      .set({ usadoEn: ahora })
      .where(
        and(
          eq(tokensRecuperacion.tokenHash, tokenHash),
          isNull(tokensRecuperacion.usadoEn),
          gt(tokensRecuperacion.expiraEn, ahora),
        ),
      )
      .returning({
        id: tokensRecuperacion.id,
        usuarioId: tokensRecuperacion.usuarioId,
      });

    if (!reclamado) {
      throw new ApiError(
        400,
        "TOKEN_INVALIDO",
        "El enlace de recuperación es inválido, ya fue utilizado o venció. Solicitá uno nuevo.",
      );
    }

    const cuenta = await tx
      .select({
        usuarioId: usuarios.id,
        usuarioActivo: usuarios.activo,
        negocioActivo: negocios.activo,
      })
      .from(usuarios)
      .innerJoin(negocios, eq(usuarios.negocioId, negocios.id))
      .where(eq(usuarios.id, reclamado.usuarioId))
      .get();

    if (!cuenta || !cuenta.usuarioActivo || !cuenta.negocioActivo) {
      throw new ApiError(
        400,
        "TOKEN_INVALIDO",
        "El enlace de recuperación es inválido o la cuenta no está disponible.",
      );
    }

    await tx
      .update(usuarios)
      .set({
        hashContrasena: hashNuevo,
        sesionVersion: sql`${usuarios.sesionVersion} + 1`,
      })
      .where(eq(usuarios.id, cuenta.usuarioId));

    await tx
      .update(tokensRecuperacion)
      .set({ usadoEn: ahora })
      .where(
        and(
          eq(tokensRecuperacion.usuarioId, cuenta.usuarioId),
          isNull(tokensRecuperacion.usadoEn),
        ),
      );
  });

  return {
    mensaje:
      "Tu contraseña se actualizó con éxito y se cerraron las sesiones anteriores. Ya podés iniciar sesión.",
  };
}
