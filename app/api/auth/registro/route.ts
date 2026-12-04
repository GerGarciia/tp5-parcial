import { NextResponse, type NextRequest } from "next/server";
import { leerJsonPedido, responderErrorApi } from "@/lib/adaptadores";
import {
  extraerIpDesdeHeaders,
  firmarTokenSesion,
  NOMBRE_COOKIE_REGISTRO,
  NOMBRE_COOKIE_SESION,
  opcionesCookieRegistro,
  opcionesCookieSesion,
} from "@/lib/sesion";
import { registrarNegocio } from "@/servicios/autenticacion";
import { ApiError } from "@/servicios/errores";

export async function POST(pedido: NextRequest) {
  try {
    if (pedido.cookies.get(NOMBRE_COOKIE_REGISTRO)?.value) {
      throw new ApiError(
        403,
        "LIMITE_REGISTRO_DISPOSITIVO",
        "Ya registraste una cuenta desde este dispositivo. Solo se permite un usuario por IP/dispositivo.",
      );
    }

    const cuerpo = await leerJsonPedido(pedido);
    const ipRegistro = extraerIpDesdeHeaders(pedido.headers);
    const usuario = await registrarNegocio(cuerpo, { ipRegistro });
    const token = await firmarTokenSesion(usuario.id, usuario.sesionVersion);

    const respuesta = NextResponse.json(usuario, { status: 201 });
    respuesta.cookies.set(NOMBRE_COOKIE_SESION, token, opcionesCookieSesion());
    respuesta.cookies.set(NOMBRE_COOKIE_REGISTRO, "1", opcionesCookieRegistro());
    return respuesta;
  } catch (errorCapturado) {
    return responderErrorApi(errorCapturado);
  }
}
