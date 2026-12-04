import { verificarTokenRecuperacion } from "@/servicios/recuperacion";
import { FormularioRecuperacion } from "@/componentes/dominio/formulario-recuperacion";
import { Caja } from "@/componentes/primitivas/maquetacion";

type Props = {
  searchParams: Promise<{ token?: string }>;
};

export default async function PaginaRecuperarContrasena({ searchParams }: Props) {
  const { token } = await searchParams;
  const tokenLimpio = typeof token === "string" ? token.trim() : "";
  const tieneToken = tokenLimpio.length > 0;
  const tokenValido = tieneToken ? await verificarTokenRecuperacion(tokenLimpio) : false;

  return (
    <Caja className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-teal-50/40 to-slate-200 p-4">
      <FormularioRecuperacion
        tokenInicial={tokenLimpio}
        tieneToken={tieneToken}
        tokenValido={tokenValido}
      />
    </Caja>
  );
}
