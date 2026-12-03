import { redirect } from "next/navigation";
import {
  obtenerIpActual,
  obtenerUsuarioActual,
  tieneCookieRegistroDispositivo,
} from "@/lib/sesion";
import { existeRegistroParaIp } from "@/servicios/autenticacion";
import { FormularioRegistro } from "@/componentes/dominio/formulario-registro";
import { Caja } from "@/componentes/primitivas/maquetacion";

export default async function PaginaRegistro() {
  const usuario = await obtenerUsuarioActual();

  if (usuario) redirect("/");

  const [cookieRegistrada, ipActual] = await Promise.all([
    tieneCookieRegistroDispositivo(),
    obtenerIpActual(),
  ]);

  const ipYaRegistrada = await existeRegistroParaIp(ipActual);
  const registroBloqueado = cookieRegistrada || ipYaRegistrada;

  return (
    <Caja className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-teal-50/40 to-slate-200 p-4">
      <FormularioRegistro registroBloqueadoServidor={registroBloqueado} />
    </Caja>
  );
}
