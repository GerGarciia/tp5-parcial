import { NextResponse, type NextRequest } from "next/server";
import { conSesionApi, leerJsonPedido } from "@/lib/adaptadores";
import { firmarTokenSesion, NOMBRE_COOKIE_SESION, opcionesCookieSesion } from "@/lib/sesion";
import { cambiarContrasena } from "@/servicios/autenticacion";

export async function POST(pedido: NextRequest) {
  return conSesionApi(async (usuario) => {
    const cuerpo = await leerJsonPedido(pedido);
    const { nuevaSesionVersion } = await cambiarContrasena(usuario, cuerpo);
    const nuevoToken = await firmarTokenSesion(usuario.id, nuevaSesionVersion);

    const respuesta = NextResponse.json({ mensaje: "Contraseña actualizada." }, { status: 200 });
    respuesta.cookies.set(NOMBRE_COOKIE_SESION, nuevoToken, opcionesCookieSesion());
    return respuesta;
  });
}
