import { NextResponse, type NextRequest } from "next/server";
import { conSesionApi, leerJsonPedido } from "@/lib/adaptadores";
import { editarNegocio, obtenerEstadoNegocio } from "@/servicios/negocio";

export async function GET() {
  return conSesionApi(async (usuario) => {
    const estado = await obtenerEstadoNegocio(usuario);
    return NextResponse.json(estado, { status: 200 });
  });
}

export async function PATCH(pedido: NextRequest) {
  return conSesionApi(async (usuario) => {
    const cuerpo = await leerJsonPedido(pedido);
    const actualizado = await editarNegocio(usuario, cuerpo);
    return NextResponse.json(actualizado, { status: 200 });
  });
}
