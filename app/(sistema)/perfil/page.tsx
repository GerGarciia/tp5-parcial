import { exigirUsuarioPagina } from "@/lib/sesion";
import { obtenerEstadoNegocio } from "@/servicios/negocio";
import { EncabezadoPagina } from "@/componentes/comunes/encabezado-pagina";
import {
  FormularioCambiarContrasena,
  FormularioMiPerfil,
} from "@/componentes/dominio/formulario-perfil";
import { FormularioDatosNegocio } from "@/componentes/dominio/formulario-negocio";
import { Apilar, Grilla, Pagina } from "@/componentes/primitivas/maquetacion";

export default async function PaginaPerfil() {
  const usuario = await exigirUsuarioPagina();
  const estadoNegocio = await obtenerEstadoNegocio(usuario);

  return (
    <Pagina>
      <EncabezadoPagina
        titulo="Mi perfil y negocio"
        subtitulo="Administrá tu usuario, tu contraseña y los datos de tu comercio"
      />

      <Grilla className="grid-cols-1 lg:grid-cols-2 items-start">
        <Apilar className="gap-6">
          <FormularioMiPerfil nombreInicial={usuario.nombre} emailInicial={usuario.email} />
          <FormularioCambiarContrasena />
        </Apilar>

        <FormularioDatosNegocio negocio={estadoNegocio.negocio} />
      </Grilla>
    </Pagina>
  );
}
