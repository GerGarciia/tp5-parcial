import { NextResponse, type NextRequest } from "next/server";
import { conSesionApi } from "@/lib/adaptadores";
import { ApiError } from "@/servicios/errores";
import { importarProductosDesdeExcel } from "@/servicios/importar-excel";

export async function POST(pedido: NextRequest) {
  return conSesionApi(async (usuario) => {
    let formData: FormData;
    try {
      formData = await pedido.formData();
    } catch {
      throw new ApiError(400, "FORMATO_INVALIDO", "Enviá el archivo Excel usando multipart/form-data.");
    }

    const archivo = formData.get("archivo");
    if (!(archivo instanceof File)) {
      throw new ApiError(422, "ARCHIVO_REQUERIDO", "Seleccioná un archivo Excel (.xlsx) o CSV.");
    }

    const actualizarExistentes = formData.get("actualizarExistentes") === "true";
    const buffer = Buffer.from(await archivo.arrayBuffer());

    const resultado = await importarProductosDesdeExcel(usuario, buffer, archivo.name, {
      actualizarExistentes,
    });

    return NextResponse.json(resultado, { status: 200 });
  });
}
