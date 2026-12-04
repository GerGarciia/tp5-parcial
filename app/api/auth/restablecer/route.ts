import { NextResponse, type NextRequest } from "next/server";
import { leerJsonPedido, responderErrorApi } from "@/lib/adaptadores";
import { NOMBRE_COOKIE_SESION } from "@/lib/sesion";
import { restablecerContrasenaConToken } from "@/servicios/recuperacion";

export async function POST(pedido: NextRequest) {
  try {
    const cuerpo = await leerJsonPedido(pedido);
    const resultado = await restablecerContrasenaConToken(cuerpo);
    const respuesta = NextResponse.json(resultado, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
    respuesta.cookies.delete(NOMBRE_COOKIE_SESION);
    return respuesta;
  } catch (errorCapturado) {
    return responderErrorApi(errorCapturado);
  }
}
