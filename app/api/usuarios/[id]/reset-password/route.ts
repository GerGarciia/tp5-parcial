import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: {
        code: "FUNCION_DESHABILITADA",
        message: "La gestión de otros usuarios está deshabilitada.",
      },
    },
    { status: 403 },
  );
}
