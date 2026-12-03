import { NextResponse } from "next/server";

function respuestaDeshabilitada() {
  return NextResponse.json(
    {
      error: {
        code: "FUNCION_DESHABILITADA",
        message: "La gestión de múltiples usuarios está deshabilitada. Cada cuenta administra únicamente su propio usuario.",
      },
    },
    { status: 403 },
  );
}

export async function GET() {
  return respuestaDeshabilitada();
}

export async function POST() {
  return respuestaDeshabilitada();
}
