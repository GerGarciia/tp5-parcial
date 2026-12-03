"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { accionEditarNegocio } from "@/acciones/comercial";
import { esquemaNegocioEdicion } from "@/esquemas/usuarios";
import { usarFormulario } from "@/hooks/usar-formulario";
import type { NegocioSesion } from "@/servicios/comunes";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { CampoFormulario } from "@/componentes/comunes/campo-formulario";
import { Grilla } from "@/componentes/primitivas/maquetacion";

export function FormularioDatosNegocio({ negocio }: { negocio: NegocioSesion }) {
  const router = useRouter();
  const [nombre, setNombre] = useState(negocio.nombre);
  const [cuit, setCuit] = useState(negocio.cuit ?? "");
  const [domicilio, setDomicilio] = useState(negocio.domicilio ?? "");
  const [telefono, setTelefono] = useState(negocio.telefono ?? "");

  const { errores, enviando, enviar } = usarFormulario({
    esquema: esquemaNegocioEdicion,
    accion: (datos) => accionEditarNegocio(datos),
    mensajeExito: "Datos del negocio actualizados",
    alTerminar: () => {
      router.refresh();
    },
  });

  function manejarSubmit(e: React.FormEvent) {
    e.preventDefault();
    enviar({ nombre, cuit, domicilio, telefono });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos de mi negocio</CardTitle>
        <CardDescription>
          Esta información aparece en el menú lateral y en las facturas y recibos que emitís.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={manejarSubmit} className="flex flex-col gap-4">
          <CampoFormulario etiqueta="Nombre del negocio *" error={errores.nombre}>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Mi Comercio"
            />
          </CampoFormulario>

          <Grilla className="grid-cols-1 sm:grid-cols-2">
            <CampoFormulario etiqueta="CUIT" error={errores.cuit}>
              <Input
                value={cuit}
                onChange={(e) => setCuit(e.target.value)}
                placeholder="20-12345678-9"
              />
            </CampoFormulario>

            <CampoFormulario etiqueta="Teléfono" error={errores.telefono}>
              <Input
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="(011) 4555-1234"
              />
            </CampoFormulario>
          </Grilla>

          <CampoFormulario etiqueta="Dirección / Domicilio" error={errores.domicilio}>
            <Input
              value={domicilio}
              onChange={(e) => setDomicilio(e.target.value)}
              placeholder="Av. Principal 1234 · Ciudad"
            />
          </CampoFormulario>

          <Button type="submit" disabled={enviando} className="self-start">
            <Save className="size-4" />
            {enviando ? "Guardando..." : "Guardar datos del negocio"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
