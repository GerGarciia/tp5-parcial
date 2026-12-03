import { NextResponse, type NextRequest } from "next/server";
import { conSesionApi, leerJsonPedido } from "@/lib/adaptadores";
import { editarMiPerfil } from "@/servicios/usuarios";

export async function GET() {
  return conSesionApi(async (usuario) => NextResponse.json(usuario, { status: 200 }));
}

export async function PATCH(pedido: NextRequest) {
  return conSesionApi(async (usuario) => {
    const cuerpo = await leerJsonPedido(pedido);
    const actualizado = await editarMiPerfil(usuario, cuerpo);
    return NextResponse.json(actualizado, { status: 200 });
  });
}
