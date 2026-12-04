"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import type { ResultadoImportacionExcel } from "@/servicios/importar-excel";
import { Button } from "@/componentes/ui/button";
import { Badge } from "@/componentes/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/componentes/ui/dialog";
import { Alinear, Apilar, Caja, Texto } from "@/componentes/primitivas/maquetacion";

export function BotonImportarExcel() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [actualizarExistentes, setActualizarExistentes] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacionExcel | null>(null);

  function abrirModal() {
    setArchivo(null);
    setActualizarExistentes(false);
    setErrorGeneral(null);
    setResultado(null);
    if (inputRef.current) inputRef.current.value = "";
    setAbierto(true);
  }

  async function manejarImportacion(e: React.FormEvent) {
    e.preventDefault();
    if (!archivo) {
      setErrorGeneral("Seleccioná un archivo .xlsx o .csv antes de importar.");
      return;
    }

    setSubiendo(true);
    setErrorGeneral(null);
    setResultado(null);

    try {
      const formData = new FormData();
      formData.append("archivo", archivo);
      formData.append("actualizarExistentes", String(actualizarExistentes));

      const respuesta = await fetch("/api/productos/importar-excel", {
        method: "POST",
        body: formData,
      });

      const json = await respuesta.json();
      if (!respuesta.ok) {
        const mensaje = json?.error?.message ?? "No se pudo procesar el archivo Excel.";
        setErrorGeneral(mensaje);
        toast.error(mensaje);
        return;
      }

      const resumen = json as ResultadoImportacionExcel;
      setResultado(resumen);
      toast.success(
        `Importación lista: ${resumen.categoriasCreadas} categorías y ${resumen.productosCreados} productos creados.`,
      );
      router.refresh();
    } catch {
      const mensaje = "Ocurrió un error de conexión al subir el archivo.";
      setErrorGeneral(mensaje);
      toast.error(mensaje);
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={abrirModal}>
        <FileSpreadsheet className="size-4" />
        Importar Excel
      </Button>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Importar productos y categorías desde Excel</DialogTitle>
            <DialogDescription>
              Subí un archivo <strong>.xlsx</strong> o <strong>.csv</strong>. Las categorías que no
              existan en tu negocio se crearán automáticamente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={manejarImportacion} className="flex flex-col gap-4">
            <Caja className="rounded-lg border border-border bg-secondary/40 p-3.5">
              <Alinear className="justify-between flex-wrap gap-2">
                <Apilar className="gap-0.5">
                  <Texto tamano="xs" negrita>
                    Columnas esperadas en la fila 1:
                  </Texto>
                  <Texto tamano="xs" tono="suave" mono>
                    codigo · descripcion · categoria · precio · stock_inicial · stock_minimo
                  </Texto>
                </Apilar>

                <a href="/api/productos/plantilla-excel" download="plantilla-productos.xlsx">
                  <Button type="button" variant="outline" size="xs">
                    <Download className="size-3.5" />
                    Descargar plantilla
                  </Button>
                </a>
              </Alinear>
            </Caja>

            <Apilar className="gap-2">
              <label
                htmlFor="input-excel-productos"
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/20 p-6 text-center transition-colors hover:border-primary/60 hover:bg-muted/40"
              >
                <Upload className="size-6 text-primary" />
                {archivo ? (
                  <Apilar className="gap-0.5 items-center">
                    <Texto tamano="sm" negrita>
                      {archivo.name}
                    </Texto>
                    <Texto tamano="xs" tono="suave">
                      {(archivo.size / 1024).toFixed(1)} KB · Clic para cambiar de archivo
                    </Texto>
                  </Apilar>
                ) : (
                  <Apilar className="gap-0.5 items-center">
                    <Texto tamano="sm" negrita>
                      Elegí tu archivo Excel (.xlsx) o CSV
                    </Texto>
                    <Texto tamano="xs" tono="suave">
                      Máximo 5 MB y hasta 2.000 productos por carga
                    </Texto>
                  </Apilar>
                )}
                <input
                  id="input-excel-productos"
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  onChange={(e) => {
                    const seleccionado = e.target.files?.[0] ?? null;
                    setArchivo(seleccionado);
                    setErrorGeneral(null);
                    setResultado(null);
                  }}
                />
              </label>

              <label className="flex items-start gap-2.5 text-xs text-foreground/90 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={actualizarExistentes}
                  onChange={(e) => setActualizarExistentes(e.target.checked)}
                  className="mt-0.5 rounded border-input"
                />
                <span>
                  Si un código ya existe en mi catálogo, actualizar su precio, descripción y
                  categoría (el stock actual se conserva intacto).
                </span>
              </label>
            </Apilar>

            {errorGeneral && (
              <Caja className="rounded-lg border border-red-200 bg-red-50 p-3">
                <Texto tamano="xs" tono="peligro" negrita>
                  {errorGeneral}
                </Texto>
              </Caja>
            )}

            {resultado && (
              <Apilar className="gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                <Alinear className="gap-2">
                  <CheckCircle2 className="size-4 text-emerald-700 shrink-0" />
                  <Texto tamano="sm" negrita>
                    Resultado de la importación ({resultado.totalFilasProcesadas} filas leídas)
                  </Texto>
                </Alinear>

                <Alinear className="gap-2 flex-wrap">
                  <Badge variant="success">Categorías creadas: {resultado.categoriasCreadas}</Badge>
                  <Badge variant="success">Productos creados: {resultado.productosCreados}</Badge>
                  {resultado.productosActualizados > 0 && (
                    <Badge variant="secondary">
                      Actualizados: {resultado.productosActualizados}
                    </Badge>
                  )}
                  {resultado.productosOmitidos > 0 && (
                    <Badge variant="outline">Omitidos (ya existían): {resultado.productosOmitidos}</Badge>
                  )}
                </Alinear>

                {resultado.errores.length > 0 && (
                  <Apilar className="gap-1.5 rounded-md border border-amber-200 bg-amber-50 p-2.5 max-h-40 overflow-y-auto">
                    <Alinear className="gap-1.5">
                      <AlertTriangle className="size-3.5 text-amber-700 shrink-0" />
                      <Texto tamano="xs" negrita>
                        Filas con observaciones ({resultado.errores.length}):
                      </Texto>
                    </Alinear>
                    {resultado.errores.map((err, idx) => (
                      <Texto key={`${err.fila}-${idx}`} tamano="xs" tono="suave">
                        Fila {err.fila}: {err.mensaje}
                      </Texto>
                    ))}
                  </Apilar>
                )}
              </Apilar>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAbierto(false)}>
                {resultado ? "Cerrar" : "Cancelar"}
              </Button>
              <Button type="submit" disabled={subiendo || !archivo}>
                <Upload className="size-4" />
                {subiendo ? "Importando..." : "Importar archivo"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
