"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Store, LogIn, UserPlus } from "lucide-react";
import { esquemaLogin } from "@/esquemas/usuarios";
import { usarFormulario } from "@/hooks/usar-formulario";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { CampoFormulario } from "@/componentes/comunes/campo-formulario";
import { Apilar, Caja, Texto } from "@/componentes/primitivas/maquetacion";

export function FormularioLogin() {
  const router = useRouter();
  const [emailUsuario, setEmailUsuario] = useState("");
  const [passwordUsuario, setPasswordUsuario] = useState("");

  const { errores, errorGeneral, enviando, enviar } = usarFormulario({
    esquema: esquemaLogin,
    mensajeExito: "Bienvenido al sistema",
    accion: async (datosValidados) => {
      const respuesta = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datosValidados),
      });
      const json = await respuesta.json();
      if (!respuesta.ok) {
        return { ok: false, error: json.error };
      }
      return { ok: true, data: json };
    },
    alTerminar: () => {
      router.push("/");
      router.refresh();
    },
  });

  function manejarSubmit(e: React.FormEvent) {
    e.preventDefault();
    enviar({ email: emailUsuario, password: passwordUsuario });
  }

  return (
    <Card className="w-full max-w-md p-6 shadow-lg">
      <CardHeader className="items-center text-center pb-2">
        <Caja className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm mb-2">
          <Store className="size-6" />
        </Caja>
        <CardTitle className="text-xl">Mostrador · Gestión Comercial</CardTitle>
        <CardDescription>
          Facturación, control de stock y cuentas corrientes para tu negocio
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={manejarSubmit} className="flex flex-col gap-4">
          <CampoFormulario etiqueta="Correo electrónico" error={errores.email}>
            <Input
              type="email"
              value={emailUsuario}
              onChange={(e) => setEmailUsuario(e.target.value)}
              placeholder="nombre@tunegocio.com"
              autoFocus
            />
          </CampoFormulario>

          <CampoFormulario etiqueta="Contraseña" error={errores.password}>
            <Input
              type="password"
              value={passwordUsuario}
              onChange={(e) => setPasswordUsuario(e.target.value)}
              placeholder="••••••••"
            />
          </CampoFormulario>

          <div className="flex justify-end -mt-2">
            <Link
              href="/recuperar-contrasena"
              className="text-xs font-medium text-primary hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>

          {errorGeneral && (
            <Texto tamano="xs" tono="peligro" negrita>
              {errorGeneral}
            </Texto>
          )}

          <Button type="submit" disabled={enviando} className="w-full mt-1">
            <LogIn className="size-4" />
            {enviando ? "Ingresando..." : "Iniciar sesión"}
          </Button>
        </form>

        <Apilar className="gap-2 border-t border-border pt-4 mt-4">
          <Texto tamano="xs" tono="suave" className="text-center">
            ¿Primera vez acá? Creá un espacio privado para tu negocio.
          </Texto>
          <Link href="/registro" className="w-full">
            <Button variant="secondary" className="w-full">
              <UserPlus className="size-4" />
              Registrar mi negocio
            </Button>
          </Link>
        </Apilar>
      </CardContent>
    </Card>
  );
}
