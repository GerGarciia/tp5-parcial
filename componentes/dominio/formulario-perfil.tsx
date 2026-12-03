"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Save } from "lucide-react";
import { accionCambiarContrasena, accionEditarMiPerfil } from "@/acciones/comercial";
import { esquemaCambioContrasena, esquemaMiPerfil } from "@/esquemas/usuarios";
import { usarFormulario } from "@/hooks/usar-formulario";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { CampoFormulario } from "@/componentes/comunes/campo-formulario";

export function FormularioMiPerfil({
  nombreInicial,
  emailInicial,
}: {
  nombreInicial: string;
  emailInicial: string;
}) {
  const router = useRouter();
  const [nombre, setNombre] = useState(nombreInicial);
  const [email, setEmail] = useState(emailInicial);

  const { errores, enviando, enviar } = usarFormulario({
    esquema: esquemaMiPerfil,
    accion: (datos) => accionEditarMiPerfil(datos),
    mensajeExito: "Tus datos de usuario se actualizaron correctamente",
    alTerminar: () => {
      router.refresh();
    },
  });

  function manejarSubmit(e: React.FormEvent) {
    e.preventDefault();
    enviar({ nombre, email });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mi usuario</CardTitle>
        <CardDescription>
          Administrá los datos de acceso de tu única cuenta. Nadie más puede modificar tu perfil.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={manejarSubmit} className="flex flex-col gap-4">
          <CampoFormulario etiqueta="Nombre completo" error={errores.nombre}>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Tu nombre"
            />
          </CampoFormulario>

          <CampoFormulario etiqueta="Correo electrónico" error={errores.email}>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@tunegocio.com"
            />
          </CampoFormulario>

          <Button type="submit" disabled={enviando} className="self-start">
            <Save className="size-4" />
            {enviando ? "Guardando..." : "Guardar mi perfil"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function FormularioCambiarContrasena() {
  const [claveActual, setClaveActual] = useState("");
  const [claveNueva, setClaveNueva] = useState("");

  const { errores, enviando, enviar } = usarFormulario({
    esquema: esquemaCambioContrasena,
    accion: (datos) => accionCambiarContrasena(datos),
    mensajeExito: "Tu contraseña se actualizó correctamente",
    alTerminar: () => {
      setClaveActual("");
      setClaveNueva("");
    },
  });

  function manejarSubmit(e: React.FormEvent) {
    e.preventDefault();
    enviar({ actual: claveActual, nueva: claveNueva });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cambiar contraseña</CardTitle>
        <CardDescription>
          Ingresá tu contraseña actual y definí una nueva de al menos 8 caracteres.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={manejarSubmit} className="flex flex-col gap-4">
          <CampoFormulario etiqueta="Contraseña actual" error={errores.actual}>
            <Input
              type="password"
              value={claveActual}
              onChange={(e) => setClaveActual(e.target.value)}
              placeholder="••••••••"
            />
          </CampoFormulario>

          <CampoFormulario
            etiqueta="Nueva contraseña"
            error={errores.nueva}
            ayuda="Debe tener como mínimo 8 caracteres."
          >
            <Input
              type="password"
              value={claveNueva}
              onChange={(e) => setClaveNueva(e.target.value)}
              placeholder="••••••••"
            />
          </CampoFormulario>

          <Button type="submit" disabled={enviando} className="self-start">
            <KeyRound className="size-4" />
            {enviando ? "Actualizando..." : "Actualizar contraseña"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
