"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, KeyRound, Mail, ShieldAlert } from "lucide-react";
import {
  esquemaRestablecerContrasena,
  esquemaSolicitarRecuperacion,
} from "@/esquemas/usuarios";
import { usarFormulario } from "@/hooks/usar-formulario";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { CampoFormulario } from "@/componentes/comunes/campo-formulario";
import { Alinear, Apilar, Caja, Texto } from "@/componentes/primitivas/maquetacion";

export function FormularioRecuperacion({
  tokenInicial,
  tieneToken,
  tokenValido,
}: {
  tokenInicial: string;
  tieneToken: boolean;
  tokenValido: boolean;
}) {
  const router = useRouter();
  const [tokenSeguro] = useState(tokenInicial);
  const [email, setEmail] = useState("");
  const [mensajeEnviado, setMensajeEnviado] = useState<string | null>(null);

  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [restablecido, setRestablecido] = useState(false);

  // Limpia el token de la barra de direcciones e historial apenas carga el cliente
  useEffect(() => {
    if (tieneToken && typeof window !== "undefined") {
      try {
        window.history.replaceState({}, document.title, "/recuperar-contrasena");
      } catch {
      }
    }
  }, [tieneToken]);

  const formSolicitud = usarFormulario({
    esquema: esquemaSolicitarRecuperacion,
    accion: async (datosValidados) => {
      const respuesta = await fetch("/api/auth/recuperar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datosValidados),
      });
      const json = await respuesta.json();
      if (!respuesta.ok) return { ok: false, error: json.error };
      return { ok: true, data: json as { mensaje: string } };
    },
    alTerminar: (data) => {
      setMensajeEnviado(data.mensaje);
    },
  });

  const formRestablecer = usarFormulario({
    esquema: esquemaRestablecerContrasena,
    mensajeExito: "Contraseña restablecida correctamente",
    accion: async (datosValidados) => {
      const respuesta = await fetch("/api/auth/restablecer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datosValidados),
      });
      const json = await respuesta.json();
      if (!respuesta.ok) return { ok: false, error: json.error };
      return { ok: true, data: json as { mensaje: string } };
    },
    alTerminar: () => {
      setRestablecido(true);
      setNueva("");
      setConfirmar("");
    },
  });

  if (tieneToken && !tokenValido && !restablecido) {
    return (
      <Card className="w-full max-w-md p-6 shadow-lg">
        <CardHeader className="items-center text-center pb-2">
          <Caja className="flex size-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 mb-2">
            <ShieldAlert className="size-6" />
          </Caja>
          <CardTitle className="text-xl">Enlace inválido o vencido</CardTitle>
          <CardDescription>
            El enlace de recuperación ya fue utilizado, expiró (dura 30 minutos) o no es válido.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Apilar className="gap-3">
            <Link href="/recuperar-contrasena" className="w-full">
              <Button className="w-full">
                <Mail className="size-4" />
                Solicitar un nuevo enlace
              </Button>
            </Link>
            <Link href="/login" className="w-full">
              <Button variant="ghost" className="w-full">
                <ArrowLeft className="size-4" />
                Volver al inicio de sesión
              </Button>
            </Link>
          </Apilar>
        </CardContent>
      </Card>
    );
  }

  if (restablecido) {
    return (
      <Card className="w-full max-w-md p-6 shadow-lg">
        <CardHeader className="items-center text-center pb-2">
          <Caja className="flex size-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 mb-2">
            <CheckCircle2 className="size-6" />
          </Caja>
          <CardTitle className="text-xl">Contraseña actualizada</CardTitle>
          <CardDescription>
            Tu contraseña se restableció de forma segura y se cerraron todas las sesiones
            anteriores.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            className="w-full"
            onClick={() => {
              router.push("/login");
              router.refresh();
            }}
          >
            Ir a iniciar sesión
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (tieneToken && tokenValido) {
    return (
      <Card className="w-full max-w-md p-6 shadow-lg">
        <CardHeader className="items-center text-center pb-2">
          <Caja className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm mb-2">
            <KeyRound className="size-6" />
          </Caja>
          <CardTitle className="text-xl">Definí tu nueva contraseña</CardTitle>
          <CardDescription>
            Elegí una contraseña segura de al menos 8 caracteres. Este enlace se invalidará
            automáticamente al guardar.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              formRestablecer.enviar({ token: tokenSeguro, nueva, confirmar });
            }}
            className="flex flex-col gap-4"
          >
            <CampoFormulario
              etiqueta="Nueva contraseña"
              error={formRestablecer.errores.nueva}
              ayuda="Mínimo 8 caracteres."
            >
              <Input
                type="password"
                value={nueva}
                onChange={(e) => setNueva(e.target.value)}
                placeholder="••••••••"
                autoFocus
              />
            </CampoFormulario>

            <CampoFormulario
              etiqueta="Confirmar nueva contraseña"
              error={formRestablecer.errores.confirmar}
            >
              <Input
                type="password"
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                placeholder="••••••••"
              />
            </CampoFormulario>

            {formRestablecer.errorGeneral && (
              <Texto tamano="xs" tono="peligro" negrita>
                {formRestablecer.errorGeneral}
              </Texto>
            )}

            <Button type="submit" disabled={formRestablecer.enviando} className="w-full">
              <KeyRound className="size-4" />
              {formRestablecer.enviando ? "Guardando..." : "Guardar nueva contraseña"}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md p-6 shadow-lg">
      <CardHeader className="items-center text-center pb-2">
        <Caja className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm mb-2">
          <KeyRound className="size-6" />
        </Caja>
        <CardTitle className="text-xl">Recuperar contraseña</CardTitle>
        <CardDescription>
          Ingresá el correo con el que registraste tu cuenta y te enviaremos un enlace seguro de un
          solo uso.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {mensajeEnviado ? (
          <Apilar className="gap-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-center items-center">
            <CheckCircle2 className="size-8 text-emerald-600" />
            <Texto tamano="sm">{mensajeEnviado}</Texto>
            <Texto tamano="xs" tono="suave">
              El enlace tiene una vigencia de 30 minutos y funciona una sola vez.
            </Texto>
            <Link href="/login" className="w-full">
              <Button variant="outline" className="w-full">
                <ArrowLeft className="size-4" />
                Volver al inicio de sesión
              </Button>
            </Link>
          </Apilar>
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                formSolicitud.enviar({ email });
              }}
              className="flex flex-col gap-4"
            >
              <CampoFormulario
                etiqueta="Correo electrónico"
                error={formSolicitud.errores.email}
              >
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nombre@tunegocio.com"
                  autoFocus
                />
              </CampoFormulario>

              {formSolicitud.errorGeneral && (
                <Texto tamano="xs" tono="peligro" negrita>
                  {formSolicitud.errorGeneral}
                </Texto>
              )}

              <Button type="submit" disabled={formSolicitud.enviando} className="w-full">
                <Mail className="size-4" />
                {formSolicitud.enviando ? "Enviando..." : "Enviar enlace de recuperación"}
              </Button>
            </form>

            <Alinear className="justify-center border-t border-border pt-4 mt-4">
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="size-4" />
                  Volver a iniciar sesión
                </Button>
              </Link>
            </Alinear>
          </>
        )}
      </CardContent>
    </Card>
  );
}
