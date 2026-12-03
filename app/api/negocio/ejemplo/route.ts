import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: {
        code: "FUNCION_DESHABILITADA",
        message: "La carga de datos precargados está deshabilitada.",
      },
    },
    { status: 403 },
  );
}
