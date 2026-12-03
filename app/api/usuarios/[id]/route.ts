import { NextResponse } from "next/server";

export async function PATCH() {
  return NextResponse.json(
    {
      error: {
        code: "FUNCION_DESHABILITADA",
        message: "La gestión de otros usuarios está deshabilitada. Solo podés editar tu propio perfil.",
      },
    },
    { status: 403 },
  );
}
