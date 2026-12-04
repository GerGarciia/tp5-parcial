import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { buscarUsuarioDeSesion } from "@/servicios/autenticacion";
import { noAutenticado } from "@/servicios/errores";
import type { UsuarioSesion } from "@/servicios/comunes";

export const NOMBRE_COOKIE_SESION = "mostrador_sesion";
export const NOMBRE_COOKIE_REGISTRO = "mostrador_registro_dispositivo";

const DURACION_SEGUNDOS = 60 * 60 * 24 * 7;
const DURACION_COOKIE_REGISTRO = 60 * 60 * 24 * 365;

function obtenerSecreto(): Uint8Array {
  const textoSecreto =
    process.env.SESSION_SECRET ?? "secreto-desarrollo-mostrador-comercial-2026-tup";
  return new TextEncoder().encode(textoSecreto);
}

export async function firmarTokenSesion(
  idUsuario: number,
  sesionVersion = 1,
): Promise<string> {
  return new SignJWT({ uid: idUsuario, sv: sesionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DURACION_SEGUNDOS}s`)
    .sign(obtenerSecreto());
}

export type PayloadSesionVerificada = {
  idUsuario: number;
  sesionVersion: number;
};

export async function verificarTokenSesion(
  token: string,
): Promise<PayloadSesionVerificada | null> {
  try {
    const { payload } = await jwtVerify(token, obtenerSecreto());
    const idUsuario = Number(payload.uid);
    const sesionVersion = payload.sv === undefined ? 1 : Number(payload.sv);
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) return null;
    if (!Number.isInteger(sesionVersion) || sesionVersion <= 0) return null;
    return { idUsuario, sesionVersion };
  } catch {
    return null;
  }
}

export function opcionesCookieSesion() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: DURACION_SEGUNDOS,
    secure: process.env.NODE_ENV === "production",
  };
}

export function opcionesCookieRegistro() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: DURACION_COOKIE_REGISTRO,
    secure: process.env.NODE_ENV === "production",
  };
}

export function extraerIpDesdeHeaders(encabezados: Headers): string {
  const forwarded = encabezados.get("x-forwarded-for");
  if (forwarded) {
    const primera = forwarded.split(",")[0]?.trim();
    if (primera) return normalizarIp(primera);
  }
  const realIp = encabezados.get("x-real-ip")?.trim();
  if (realIp) return normalizarIp(realIp);

  const cfIp = encabezados.get("cf-connecting-ip")?.trim();
  if (cfIp) return normalizarIp(cfIp);

  return "local";
}

function normalizarIp(ip: string): string {
  const limpia = ip.trim().toLowerCase();
  if (limpia === "::1" || limpia === "127.0.0.1" || limpia === "::ffff:127.0.0.1") {
    return "local";
  }
  return limpia.replace(/^::ffff:/, "");
}

export async function obtenerIpActual(): Promise<string> {
  try {
    const almacenHeaders = await headers();
    return extraerIpDesdeHeaders(almacenHeaders);
  } catch {
    return "local";
  }
}

export async function tieneCookieRegistroDispositivo(): Promise<boolean> {
  try {
    const almacenCookies = await cookies();
    return Boolean(almacenCookies.get(NOMBRE_COOKIE_REGISTRO)?.value);
  } catch {
    return false;
  }
}

export async function obtenerUsuarioActual(): Promise<UsuarioSesion | null> {
  let token: string | undefined;

  try {
    const almacenCookies = await cookies();
    token = almacenCookies.get(NOMBRE_COOKIE_SESION)?.value;
  } catch {
  }

  if (!token) {
    try {
      const almacenHeaders = await headers();
      const encabezadoAuth = almacenHeaders.get("authorization");
      if (encabezadoAuth && encabezadoAuth.startsWith("Bearer ")) {
        token = encabezadoAuth.slice(7).trim();
      }
    } catch {
    }
  }

  if (!token) return null;

  const sesion = await verificarTokenSesion(token);
  if (!sesion) return null;

  return buscarUsuarioDeSesion(sesion.idUsuario, sesion.sesionVersion);
}

export async function exigirUsuarioApi(): Promise<UsuarioSesion> {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) throw noAutenticado();
  return usuario;
}

export async function exigirUsuarioPagina(): Promise<UsuarioSesion> {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) redirect("/login");
  return usuario;
}
