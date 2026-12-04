import ExcelJS from "exceljs";
import { and, eq } from "drizzle-orm";
import { db } from "@/basedatos/conexion";
import { categorias, productos } from "@/basedatos/esquema";
import { pesosACentavos } from "@/lib/formato";
import { exigirAdmin, type UsuarioSesion } from "./comunes";
import { ApiError } from "./errores";
import { moverStock } from "./stock";

const TAMANO_MAXIMO_BYTES = 5 * 1024 * 1024; // 5 MB
const FILAS_MAXIMAS = 2000;

export type ErrorFilaExcel = {
  fila: number;
  mensaje: string;
};

export type ResultadoImportacionExcel = {
  categoriasCreadas: number;
  productosCreados: number;
  productosActualizados: number;
  productosOmitidos: number;
  totalFilasProcesadas: number;
  errores: ErrorFilaExcel[];
};

type FilaCrudaProducto = {
  fila: number;
  codigo: string;
  descripcion: string;
  categoria: string;
  precioCrudo: string | number;
  stockInicialCrudo: string | number;
  stockMinimoCrudo: string | number;
};

const ALIAS_COLUMNAS = {
  codigo: ["codigo", "cod", "sku", "clave", "id_producto", "code"],
  descripcion: ["descripcion", "nombre", "producto", "articulo", "detalle", "description", "name"],
  categoria: ["categoria", "rubro", "familia", "grupo", "category"],
  precio: ["precio", "precio_venta", "precio_unitario", "importe", "valor", "price"],
  stockInicial: ["stock_inicial", "stock", "existencia", "existencias", "cantidad", "inventario"],
  stockMinimo: ["stock_minimo", "minimo", "stock_min", "min"],
} as const;

function normalizarTextoClave(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function extraerValorCelda(valor: ExcelJS.CellValue): string | number {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "number") return valor;
  if (typeof valor === "string") return valor.trim();
  if (typeof valor === "boolean") return valor ? "1" : "0";
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === "object") {
    if ("result" in valor && valor.result !== undefined && valor.result !== null) {
      return extraerValorCelda(valor.result as ExcelJS.CellValue);
    }
    if ("text" in valor && typeof valor.text === "string") {
      return valor.text.trim();
    }
    if ("richText" in valor && Array.isArray(valor.richText)) {
      return valor.richText.map((parte) => parte.text).join("").trim();
    }
  }
  return String(valor).trim();
}

function parsearPrecioACentavos(valor: string | number): number | null {
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor <= 0) return null;
    return Math.round(valor * 100);
  }
  const limpio = String(valor).trim();
  if (!limpio) return null;
  const centavos = pesosACentavos(limpio);
  if (centavos === null || centavos <= 0) return null;
  return centavos;
}

function parsearEnteroNoNegativo(valor: string | number, defecto = 0): number | null {
  if (valor === "" || valor === null || valor === undefined) return defecto;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor < 0 || !Number.isInteger(valor)) return null;
    return valor;
  }
  const texto = String(valor).trim();
  if (!texto) return defecto;
  const normalizado = texto.replace(/\./g, "").replace(",", ".");
  const numero = Number(normalizado);
  if (!Number.isFinite(numero) || numero < 0 || !Number.isInteger(numero)) return null;
  return numero;
}

function mapearIndicesColumnas(encabezados: string[]) {
  const normalizados = encabezados.map(normalizarTextoClave);
  const buscar = (aliases: readonly string[]) =>
    normalizados.findIndex((h) => aliases.includes(h));

  return {
    codigo: buscar(ALIAS_COLUMNAS.codigo),
    descripcion: buscar(ALIAS_COLUMNAS.descripcion),
    categoria: buscar(ALIAS_COLUMNAS.categoria),
    precio: buscar(ALIAS_COLUMNAS.precio),
    stockInicial: buscar(ALIAS_COLUMNAS.stockInicial),
    stockMinimo: buscar(ALIAS_COLUMNAS.stockMinimo),
  };
}

function parsearLineasCsv(contenido: string): string[][] {
  const limpio = contenido.replace(/^\uFEFF/, "");
  const primeraLinea = limpio.split(/\r?\n/)[0] ?? "";
  const cantPuntoComa = (primeraLinea.match(/;/g) ?? []).length;
  const cantComa = (primeraLinea.match(/,/g) ?? []).length;
  const delimitador = cantPuntoComa >= cantComa && cantPuntoComa > 0 ? ";" : ",";

  const filas: string[][] = [];
  let filaActual: string[] = [];
  let campoActual = "";
  let enComillas = false;

  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    const sig = limpio[i + 1];

    if (enComillas) {
      if (c === '"' && sig === '"') {
        campoActual += '"';
        i++;
      } else if (c === '"') {
        enComillas = false;
      } else {
        campoActual += c;
      }
      continue;
    }

    if (c === '"') {
      enComillas = true;
    } else if (c === delimitador) {
      filaActual.push(campoActual.trim());
      campoActual = "";
    } else if (c === "\r" && sig === "\n") {
      filaActual.push(campoActual.trim());
      filas.push(filaActual);
      filaActual = [];
      campoActual = "";
      i++;
    } else if (c === "\n" || c === "\r") {
      filaActual.push(campoActual.trim());
      filas.push(filaActual);
      filaActual = [];
      campoActual = "";
    } else {
      campoActual += c;
    }
  }

  if (campoActual.length > 0 || filaActual.length > 0) {
    filaActual.push(campoActual.trim());
    filas.push(filaActual);
  }

  return filas.filter((f) => f.some((celda) => celda.trim() !== ""));
}

async function leerFilasDesdeArchivo(
  archivoBuffer: Buffer,
  nombreArchivo: string,
): Promise<{ filasProductos: FilaCrudaProducto[]; categoriasExtra: string[] }> {
  const extension = nombreArchivo.toLowerCase().split(".").pop() ?? "";
  const categoriasExtra: string[] = [];

  if (extension === "csv") {
    const matriz = parsearLineasCsv(archivoBuffer.toString("utf8"));
    if (matriz.length < 2) {
      throw new ApiError(422, "EXCEL_VACIO", "El archivo CSV no contiene filas de productos.");
    }
    const indices = mapearIndicesColumnas(matriz[0]);
    validarColumnasObligatorias(indices);

    const filasProductos: FilaCrudaProducto[] = [];
    for (let i = 1; i < matriz.length; i++) {
      const fila = matriz[i];
      if (!fila.some((c) => c.trim() !== "")) continue;
      filasProductos.push({
        fila: i + 1,
        codigo: String(fila[indices.codigo] ?? "").trim(),
        descripcion: String(fila[indices.descripcion] ?? "").trim(),
        categoria: String(fila[indices.categoria] ?? "").trim(),
        precioCrudo: fila[indices.precio] ?? "",
        stockInicialCrudo: indices.stockInicial >= 0 ? (fila[indices.stockInicial] ?? "") : "",
        stockMinimoCrudo: indices.stockMinimo >= 0 ? (fila[indices.stockMinimo] ?? "") : "",
      });
    }
    return { filasProductos, categoriasExtra };
  }

  if (extension !== "xlsx") {
    throw new ApiError(
      422,
      "FORMATO_NO_SOPORTADO",
      "Formato de archivo no soportado. Subí un archivo Excel (.xlsx) o CSV (.csv).",
    );
  }

  const libro = new ExcelJS.Workbook();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await libro.xlsx.load(archivoBuffer as any);
  } catch {
    throw new ApiError(
      422,
      "EXCEL_INVALIDO",
      "No se pudo leer el archivo Excel. Verificá que sea un archivo .xlsx válido y sin contraseña.",
    );
  }

  if (libro.worksheets.length === 0) {
    throw new ApiError(422, "EXCEL_VACIO", "El archivo Excel no contiene ninguna hoja.");
  }

  // Hoja opcional exclusiva de categorías
  const hojaCategorias = libro.worksheets.find((h) => {
    const nombreNorm = normalizarTextoClave(h.name);
    return nombreNorm === "categorias" || nombreNorm === "rubros";
  });

  if (hojaCategorias) {
    let colNombreCat = 1;
    const primeraFila = hojaCategorias.getRow(1);
    primeraFila.eachCell((celda, numeroCol) => {
      const clave = normalizarTextoClave(String(extraerValorCelda(celda.value)));
      if (clave === "nombre" || clave === "categoria" || clave === "rubro") {
        colNombreCat = numeroCol;
      }
    });

    for (let r = 2; r <= hojaCategorias.rowCount; r++) {
      const valor = String(extraerValorCelda(hojaCategorias.getRow(r).getCell(colNombreCat).value)).trim();
      if (valor) categoriasExtra.push(valor);
    }
  }

  // Hoja principal de productos (busca "Productos" o toma la primera distinta de "Categorias")
  const hojaProductos =
    libro.worksheets.find((h) => {
      const nombreNorm = normalizarTextoClave(h.name);
      return nombreNorm === "productos" || nombreNorm === "catalogo" || nombreNorm === "articulos";
    }) ??
    libro.worksheets.find((h) => h !== hojaCategorias) ??
    libro.worksheets[0];

  if (!hojaProductos || hojaProductos.rowCount < 2) {
    throw new ApiError(
      422,
      "EXCEL_VACIO",
      "La hoja de productos está vacía. Incluí los encabezados en la fila 1 y los productos desde la fila 2.",
    );
  }

  const encabezados: string[] = [];
  const filaEncabezados = hojaProductos.getRow(1);
  const totalCols = Math.max(filaEncabezados.cellCount, hojaProductos.columnCount);
  for (let c = 1; c <= totalCols; c++) {
    encabezados.push(String(extraerValorCelda(filaEncabezados.getCell(c).value)));
  }

  const indices = mapearIndicesColumnas(encabezados);
  validarColumnasObligatorias(indices);

  const filasProductos: FilaCrudaProducto[] = [];
  for (let r = 2; r <= hojaProductos.rowCount; r++) {
    const filaExcel = hojaProductos.getRow(r);
    const codigo = String(extraerValorCelda(filaExcel.getCell(indices.codigo + 1).value)).trim();
    const descripcion = String(
      extraerValorCelda(filaExcel.getCell(indices.descripcion + 1).value),
    ).trim();
    const categoria = String(
      extraerValorCelda(filaExcel.getCell(indices.categoria + 1).value),
    ).trim();
    const precioCrudo = extraerValorCelda(filaExcel.getCell(indices.precio + 1).value);
    const stockInicialCrudo =
      indices.stockInicial >= 0
        ? extraerValorCelda(filaExcel.getCell(indices.stockInicial + 1).value)
        : "";
    const stockMinimoCrudo =
      indices.stockMinimo >= 0
        ? extraerValorCelda(filaExcel.getCell(indices.stockMinimo + 1).value)
        : "";

    const filaVacia =
      !codigo &&
      !descripcion &&
      !categoria &&
      precioCrudo === "" &&
      stockInicialCrudo === "" &&
      stockMinimoCrudo === "";
    if (filaVacia) continue;

    filasProductos.push({
      fila: r,
      codigo,
      descripcion,
      categoria,
      precioCrudo,
      stockInicialCrudo,
      stockMinimoCrudo,
    });
  }

  return { filasProductos, categoriasExtra };
}

function validarColumnasObligatorias(indices: ReturnType<typeof mapearIndicesColumnas>) {
  const faltantes: string[] = [];
  if (indices.codigo < 0) faltantes.push("codigo");
  if (indices.descripcion < 0) faltantes.push("descripcion");
  if (indices.categoria < 0) faltantes.push("categoria");
  if (indices.precio < 0) faltantes.push("precio");

  if (faltantes.length > 0) {
    throw new ApiError(
      422,
      "COLUMNAS_FALTANTES",
      `Faltan columnas obligatorias en la primera fila: ${faltantes.join(", ")}. Descargá la plantilla Excel como referencia.`,
    );
  }
}

export async function importarProductosDesdeExcel(
  usuario: UsuarioSesion,
  archivoBuffer: Buffer,
  nombreArchivo: string,
  opciones: { actualizarExistentes?: boolean } = {},
): Promise<ResultadoImportacionExcel> {
  exigirAdmin(usuario);

  if (archivoBuffer.byteLength === 0) {
    throw new ApiError(422, "ARCHIVO_VACIO", "El archivo subido está vacío.");
  }

  if (archivoBuffer.byteLength > TAMANO_MAXIMO_BYTES) {
    throw new ApiError(
      422,
      "ARCHIVO_MUY_GRANDE",
      "El archivo supera el tamaño máximo permitido de 5 MB.",
    );
  }

  const { filasProductos, categoriasExtra } = await leerFilasDesdeArchivo(
    archivoBuffer,
    nombreArchivo,
  );

  if (filasProductos.length === 0 && categoriasExtra.length === 0) {
    throw new ApiError(
      422,
      "EXCEL_VACIO",
      "No se encontraron filas con productos o categorías para importar.",
    );
  }

  if (filasProductos.length > FILAS_MAXIMAS) {
    throw new ApiError(
      422,
      "DEMASIADAS_FILAS",
      `El archivo supera el máximo de ${FILAS_MAXIMAS} productos por importación. Dividilo en archivos más pequeños.`,
    );
  }

  const negocioId = usuario.negocioId;
  const actualizarExistentes = Boolean(opciones.actualizarExistentes);

  return db.transaction(async (tx) => {
    const categoriasExistentes = await tx
      .select()
      .from(categorias)
      .where(eq(categorias.negocioId, negocioId));

    const mapaCategorias = new Map<string, { id: number; nombre: string; activa: boolean }>();
    for (const cat of categoriasExistentes) {
      mapaCategorias.set(cat.nombre.trim().toLowerCase(), {
        id: cat.id,
        nombre: cat.nombre,
        activa: cat.activa,
      });
    }

    const productosExistentes = await tx
      .select({ id: productos.id, codigo: productos.codigo })
      .from(productos)
      .where(eq(productos.negocioId, negocioId));

    const mapaProductos = new Map<string, number>();
    for (const prod of productosExistentes) {
      mapaProductos.set(prod.codigo.toUpperCase(), prod.id);
    }

    let categoriasCreadas = 0;
    let productosCreados = 0;
    let productosActualizados = 0;
    let productosOmitidos = 0;
    const errores: ErrorFilaExcel[] = [];

    async function asegurarCategoria(nombreRaw: string): Promise<number> {
      const nombreLimpio = nombreRaw.trim();
      const clave = nombreLimpio.toLowerCase();
      const existente = mapaCategorias.get(clave);

      if (existente) {
        if (!existente.activa) {
          await tx
            .update(categorias)
            .set({ activa: true })
            .where(and(eq(categorias.id, existente.id), eq(categorias.negocioId, negocioId)));
          existente.activa = true;
        }
        return existente.id;
      }

      const [creada] = await tx
        .insert(categorias)
        .values({
          negocioId,
          nombre: nombreLimpio,
          activa: true,
        })
        .returning();

      mapaCategorias.set(clave, {
        id: creada.id,
        nombre: creada.nombre,
        activa: true,
      });
      categoriasCreadas++;
      return creada.id;
    }

    for (const nombreCatExtra of categoriasExtra) {
      if (nombreCatExtra.length > 0 && nombreCatExtra.length <= 40) {
        await asegurarCategoria(nombreCatExtra);
      }
    }

    const codigosEnEsteArchivo = new Set<string>();

    for (const item of filasProductos) {
      const codigo = item.codigo.trim().toUpperCase();
      const descripcion = item.descripcion.trim();
      const categoriaNombre = item.categoria.trim();

      if (!codigo || codigo.length > 20) {
        errores.push({
          fila: item.fila,
          mensaje: "El código es obligatorio y debe tener como máximo 20 caracteres.",
        });
        continue;
      }

      if (codigosEnEsteArchivo.has(codigo)) {
        errores.push({
          fila: item.fila,
          mensaje: `Código "${codigo}" repetido dentro del mismo archivo.`,
        });
        continue;
      }

      if (!descripcion || descripcion.length > 120) {
        errores.push({
          fila: item.fila,
          mensaje: `Producto "${codigo}": la descripción es obligatoria (máximo 120 caracteres).`,
        });
        continue;
      }

      if (!categoriaNombre || categoriaNombre.length > 40) {
        errores.push({
          fila: item.fila,
          mensaje: `Producto "${codigo}": la categoría es obligatoria (máximo 40 caracteres).`,
        });
        continue;
      }

      const precioCentavos = parsearPrecioACentavos(item.precioCrudo);
      if (precioCentavos === null) {
        errores.push({
          fila: item.fila,
          mensaje: `Producto "${codigo}": el precio "${item.precioCrudo}" no es un número mayor a cero.`,
        });
        continue;
      }

      const stockInicial = parsearEnteroNoNegativo(item.stockInicialCrudo, 0);
      if (stockInicial === null) {
        errores.push({
          fila: item.fila,
          mensaje: `Producto "${codigo}": el stock inicial "${item.stockInicialCrudo}" debe ser un entero mayor o igual a 0.`,
        });
        continue;
      }

      const stockMinimo = parsearEnteroNoNegativo(item.stockMinimoCrudo, 0);
      if (stockMinimo === null) {
        errores.push({
          fila: item.fila,
          mensaje: `Producto "${codigo}": el stock mínimo "${item.stockMinimoCrudo}" debe ser un entero mayor o igual a 0.`,
        });
        continue;
      }

      codigosEnEsteArchivo.add(codigo);

      const categoriaId = await asegurarCategoria(categoriaNombre);
      const idProductoExistente = mapaProductos.get(codigo);

      if (idProductoExistente !== undefined) {
        if (!actualizarExistentes) {
          productosOmitidos++;
          continue;
        }

        await tx
          .update(productos)
          .set({
            descripcion,
            categoriaId,
            precio: precioCentavos,
            stockMinimo,
            activo: true,
          })
          .where(and(eq(productos.id, idProductoExistente), eq(productos.negocioId, negocioId)));

        productosActualizados++;
        continue;
      }

      const [productoCreado] = await tx
        .insert(productos)
        .values({
          negocioId,
          codigo,
          descripcion,
          categoriaId,
          precio: precioCentavos,
          stockMinimo,
          existencia: 0,
          activo: true,
        })
        .returning();

      if (stockInicial > 0) {
        await moverStock(tx, {
          negocioId,
          productoId: productoCreado.id,
          cantidad: stockInicial,
          tipo: "ingreso",
          motivo: "Stock inicial",
          observacion: "Importación desde Excel",
          usuarioId: usuario.id,
        });
      }

      mapaProductos.set(codigo, productoCreado.id);
      productosCreados++;
    }

    return {
      categoriasCreadas,
      productosCreados,
      productosActualizados,
      productosOmitidos,
      totalFilasProcesadas: filasProductos.length,
      errores: errores.slice(0, 50),
    };
  });
}

export async function generarPlantillaExcelProductos(): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Mostrador · Gestión Comercial";

  const hojaProductos = libro.addWorksheet("Productos");
  hojaProductos.columns = [
    { header: "codigo", key: "codigo", width: 16 },
    { header: "descripcion", key: "descripcion", width: 38 },
    { header: "categoria", key: "categoria", width: 24 },
    { header: "precio", key: "precio", width: 15 },
    { header: "stock_inicial", key: "stock_inicial", width: 15 },
    { header: "stock_minimo", key: "stock_minimo", width: 15 },
  ];

  hojaProductos.getRow(1).font = { bold: true };
  hojaProductos.addRow({
    codigo: "PROD-001",
    descripcion: "Producto de ejemplo 1",
    categoria: "General",
    precio: 1500.5,
    stock_inicial: 20,
    stock_minimo: 5,
  });
  hojaProductos.addRow({
    codigo: "PROD-002",
    descripcion: "Producto de ejemplo 2",
    categoria: "Accesorios",
    precio: 3200,
    stock_inicial: 10,
    stock_minimo: 3,
  });

  const hojaCategorias = libro.addWorksheet("Categorias");
  hojaCategorias.columns = [{ header: "nombre", key: "nombre", width: 28 }];
  hojaCategorias.getRow(1).font = { bold: true };
  hojaCategorias.addRow({ nombre: "General" });
  hojaCategorias.addRow({ nombre: "Accesorios" });
  hojaCategorias.addRow({ nombre: "Destacados" });

  const buffer = await libro.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
