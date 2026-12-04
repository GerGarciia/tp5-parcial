import { NextResponse } from "next/server";
import { conSesionApi } from "@/lib/adaptadores";
import { generarPlantillaExcelProductos } from "@/servicios/importar-excel";

export async function GET() {
  return conSesionApi(async () => {
    const buffer = await generarPlantillaExcelProductos();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="plantilla-productos.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  });
}
