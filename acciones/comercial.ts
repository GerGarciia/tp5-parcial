"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { ejecutarAccion } from "@/lib/adaptadores";
import { firmarTokenSesion, NOMBRE_COOKIE_SESION, opcionesCookieSesion } from "@/lib/sesion";

import { cambiarContrasena } from "@/servicios/autenticacion";
import { crearCategoria, editarCategoria } from "@/servicios/categorias";
import { crearCliente, editarCliente } from "@/servicios/clientes";
import { anularFactura, emitirFactura } from "@/servicios/facturas";
import { editarNegocio } from "@/servicios/negocio";
import { registrarPago } from "@/servicios/pagos";
import { crearProducto, editarProducto } from "@/servicios/productos";
import { registrarMovimientoManual } from "@/servicios/stock";
import { editarMiPerfil } from "@/servicios/usuarios";

export async function accionCrearCategoria(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await crearCategoria(usuario, datosSinValidar);
    revalidatePath("/productos/categorias");
    revalidatePath("/productos");
    revalidatePath("/");
    return resultado;
  });
}

export async function accionEditarCategoria(idCategoria: number, datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await editarCategoria(usuario, idCategoria, datosSinValidar);
    revalidatePath("/productos/categorias");
    revalidatePath("/productos");
    return resultado;
  });
}

export async function accionCrearProducto(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await crearProducto(usuario, datosSinValidar);
    revalidatePath("/productos");
    revalidatePath("/");
    return resultado;
  });
}

export async function accionEditarProducto(idProducto: number, datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await editarProducto(usuario, idProducto, datosSinValidar);
    revalidatePath("/productos");
    revalidatePath(`/productos/${idProducto}`);
    revalidatePath("/");
    return resultado;
  });
}

export async function accionRegistrarMovimientoStock(idProducto: number, datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await registrarMovimientoManual(usuario, idProducto, datosSinValidar);
    revalidatePath("/productos");
    revalidatePath(`/productos/${idProducto}`);
    revalidatePath("/");
    return resultado;
  });
}

export async function accionCrearCliente(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await crearCliente(usuario, datosSinValidar);
    revalidatePath("/clientes");
    revalidatePath("/clientes/saldos");
    revalidatePath("/");
    return resultado;
  });
}

export async function accionEditarCliente(idCliente: number, datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await editarCliente(usuario, idCliente, datosSinValidar);
    revalidatePath("/clientes");
    revalidatePath(`/clientes/${idCliente}`);
    revalidatePath("/clientes/saldos");
    return resultado;
  });
}

export async function accionRegistrarPago(idCliente: number, datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await registrarPago(usuario, idCliente, datosSinValidar);
    revalidatePath("/clientes");
    revalidatePath(`/clientes/${idCliente}`);
    revalidatePath("/clientes/saldos");
    revalidatePath("/");
    return resultado;
  });
}

export async function accionEmitirFactura(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await emitirFactura(usuario, datosSinValidar);
    revalidatePath("/ventas");
    revalidatePath("/productos");
    revalidatePath("/clientes");
    revalidatePath("/clientes/saldos");
    revalidatePath("/");
    return resultado;
  });
}

export async function accionAnularFactura(idFactura: number, datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await anularFactura(usuario, idFactura, datosSinValidar);
    revalidatePath("/ventas");
    revalidatePath(`/ventas/${idFactura}`);
    revalidatePath("/productos");
    revalidatePath("/clientes");
    revalidatePath("/clientes/saldos");
    revalidatePath("/");
    return resultado;
  });
}

export async function accionEditarMiPerfil(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await editarMiPerfil(usuario, datosSinValidar);
    revalidatePath("/", "layout");
    revalidatePath("/perfil");
    return resultado;
  });
}

export async function accionCambiarContrasena(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const { nuevaSesionVersion } = await cambiarContrasena(usuario, datosSinValidar);
    const nuevoToken = await firmarTokenSesion(usuario.id, nuevaSesionVersion);
    const almacenCookies = await cookies();
    almacenCookies.set(NOMBRE_COOKIE_SESION, nuevoToken, opcionesCookieSesion());
    return { mensaje: "Contraseña actualizada." };
  });
}

export async function accionEditarNegocio(datosSinValidar: unknown) {
  return ejecutarAccion(async (usuario) => {
    const resultado = await editarNegocio(usuario, datosSinValidar);
    revalidatePath("/", "layout");
    revalidatePath("/perfil");
    revalidatePath("/ventas");
    return resultado;
  });
}
