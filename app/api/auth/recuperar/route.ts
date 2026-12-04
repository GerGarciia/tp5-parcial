import { NextResponse, type NextRequest } from "next/server";
import { leerJsonPedido, responderErrorApi } from "@/lib/adaptadores";
import { extraerIpDesdeHeaders } from "@/lib/sesion";
import { solicitarRecuperacionContrasena } from "@/servicios/recuperacion";

export async function POST(pedido: NextRequest) {
  try {
    const cuerpo = await leerJsonPedido(pedido);
    const ipSolicitud = extraerIpDesdeHeaders(pedido.headers);
    const resultado = await solicitarRecuperacionContrasena(cuerpo, { ipSolicitud });
    return NextResponse.json(resultado, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (errorCapturado) {
    return responderErrorApi(errorCapturado);
  }
}
