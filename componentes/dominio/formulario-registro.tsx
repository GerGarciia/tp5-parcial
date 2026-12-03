"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Store, UserPlus, ArrowLeft, ShieldAlert } from "lucide-react";
import { esquemaRegistroNegocio } from "@/esquemas/usuarios";
import { usarFormulario } from "@/hooks/usar-formulario";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { CampoFormulario } from "@/componentes/comunes/campo-formulario";
import { Alinear, Apilar, Caja, Grilla, Texto } from "@/componentes/primitivas/maquetacion";

const CLAVE_LOCAL_REGISTRO = "mostrador_cuenta_registrada";

export function FormularioRegistro({
  registroBloqueadoServidor = false,
}: {
  registroBloqueadoServidor?: boolean;
}) {
  const router = useRouter();
  const [bloqueadoLocal, setBloqueadoLocal] = useState(false);
  const [nombreNegocio, setNombreNegocio] = useState("");
  const [cuit, setCuit] = useState("");
  const [domicilio, setDomicilio] = useState("");
  const [telefono, setTelefono] = useState("");
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    try {
      if (window.localStorage.getItem(CLAVE_LOCAL_REGISTRO) === "1") {
        setBloqueadoLocal(true);
      }
    } catch {
    }
  }, []);

  const registroBloqueado = registroBloqueadoServidor || bloqueadoLocal;

  const { errores, errorGeneral, enviando, enviar } = usarFormulario({
    esquema: esquemaRegistroNegocio,
    mensajeExito: "¡Tu negocio fue registrado con éxito!",
    accion: async (datosValidados) => {
      const respuesta = await fetch("/api/auth/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datosValidados),
      });
      const json = await respuesta.json();
      if (!respuesta.ok) {
        if (
          json?.error?.code === "LIMITE_REGISTRO_IP" ||
          json?.error?.code === "LIMITE_REGISTRO_DISPOSITIVO"
        ) {
          setBloqueadoLocal(true);
          try {
            window.localStorage.setItem(CLAVE_LOCAL_REGISTRO, "1");
          } catch {
          }
        }
        return { ok: false, error: json.error };
      }
      return { ok: true, data: json };
    },
    alTerminar: () => {
      try {
        window.localStorage.setItem(CLAVE_LOCAL_REGISTRO, "1");
      } catch {
      }
      router.push("/");
      router.refresh();
    },
  });

  function manejarSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (registroBloqueado) return;
    enviar({
      nombreNegocio,
      cuit,
      domicilio,
      telefono,
      nombre,
      email,
      password,
    });
  }

  return (
    <Card className="w-full max-w-xl p-6 shadow-lg">
      <CardHeader className="items-center text-center pb-2">
        <Caja className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm mb-2">
          <Store className="size-6" />
        </Caja>
        <CardTitle className="text-xl">Registrá tu negocio</CardTitle>
        <CardDescription>
          Creá tu cuenta única e independiente para gestionar ventas, stock y cuentas corrientes.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {registroBloqueado ? (
          <Apilar className="gap-4 rounded-xl border border-amber-300 bg-amber-50/80 p-5 text-center items-center">
            <ShieldAlert className="size-8 text-amber-600" />
            <Apilar className="gap-1">
              <Texto negrita tamano="base">
                Ya existe una cuenta registrada desde este dispositivo o red
              </Texto>
              <Texto tamano="sm" tono="suave">
                Por seguridad, el sistema permite registrar un único usuario por IP/dispositivo. Si
                ya creaste tu negocio, iniciá sesión con tu correo y contraseña.
              </Texto>
            </Apilar>
            <Link href="/login" className="w-full sm:w-auto">
              <Button className="w-full">
                <ArrowLeft className="size-4" />
                Ir a iniciar sesión
              </Button>
            </Link>
          </Apilar>
        ) : (
          <>
            <form onSubmit={manejarSubmit} className="flex flex-col gap-4">
              <Apilar className="gap-3 rounded-lg border border-border/70 bg-muted/30 p-3.5">
                <Texto tamano="xs" negrita tono="suave">
                  DATOS DEL NEGOCIO
                </Texto>

                <CampoFormulario etiqueta="Nombre del negocio *" error={errores.nombreNegocio}>
                  <Input
                    value={nombreNegocio}
                    onChange={(e) => setNombreNegocio(e.target.value)}
                    placeholder="Ej: Almacén Don Pepe, Librería Central..."
                    autoFocus
                  />
                </CampoFormulario>

                <Grilla className="grid-cols-1 sm:grid-cols-2">
                  <CampoFormulario etiqueta="CUIT (opcional)" error={errores.cuit}>
                    <Input
                      value={cuit}
                      onChange={(e) => setCuit(e.target.value)}
                      placeholder="20-12345678-9"
                    />
                  </CampoFormulario>

                  <CampoFormulario etiqueta="Teléfono (opcional)" error={errores.telefono}>
                    <Input
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="(011) 4555-1234"
                    />
                  </CampoFormulario>
                </Grilla>

                <CampoFormulario etiqueta="Dirección (opcional)" error={errores.domicilio}>
                  <Input
                    value={domicilio}
                    onChange={(e) => setDomicilio(e.target.value)}
                    placeholder="Av. San Martín 1250 · Localidad"
                  />
                </CampoFormulario>
              </Apilar>

              <Apilar className="gap-3 rounded-lg border border-border/70 bg-muted/30 p-3.5">
                <Texto tamano="xs" negrita tono="suave">
                  TU USUARIO ÚNICO
                </Texto>

                <CampoFormulario etiqueta="Tu nombre completo *" error={errores.nombre}>
                  <Input
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej: Juan Pérez"
                  />
                </CampoFormulario>

                <Grilla className="grid-cols-1 sm:grid-cols-2">
                  <CampoFormulario etiqueta="Correo electrónico *" error={errores.email}>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="dueno@minegocio.com"
                    />
                  </CampoFormulario>

                  <CampoFormulario
                    etiqueta="Contraseña *"
                    error={errores.password}
                    ayuda="Mínimo 8 caracteres."
                  >
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </CampoFormulario>
                </Grilla>
              </Apilar>

              {errorGeneral && (
                <Texto tamano="xs" tono="peligro" negrita>
                  {errorGeneral}
                </Texto>
              )}

              <Button type="submit" disabled={enviando} className="w-full mt-1">
                <UserPlus className="size-4" />
                {enviando ? "Creando tu negocio..." : "Crear mi negocio y entrar"}
              </Button>
            </form>

            <Alinear className="justify-center border-t border-border pt-4 mt-4">
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="size-4" />
                  Ya tengo una cuenta · Iniciar sesión
                </Button>
              </Link>
            </Alinear>
          </>
        )}
      </CardContent>
    </Card>
  );
}
