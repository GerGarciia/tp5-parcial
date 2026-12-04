import { z } from "zod";

export const ROLES = ["admin", "vendedor"] as const;

export const esquemaLogin = z.strictObject({
  email: z.string().trim().min(1, "Ingresá tu email."),
  password: z.string().min(1, "Ingresá tu contraseña."),
});

export const esquemaRegistroNegocio = z.strictObject({
  nombreNegocio: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre de tu negocio (mínimo 2 caracteres).")
    .max(120, "El nombre del negocio es demasiado largo."),
  cuit: z.string().trim().max(20, "CUIT demasiado largo.").optional().or(z.literal("")),
  domicilio: z.string().trim().max(200, "Domicilio demasiado largo.").optional().or(z.literal("")),
  telefono: z.string().trim().max(40, "Teléfono demasiado largo.").optional().or(z.literal("")),
  nombre: z.string().trim().min(2, "Ingresá tu nombre completo."),
  email: z.email("El email no es válido."),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").max(128, "Contraseña demasiado larga."),
});

export const esquemaNegocioEdicion = z.strictObject({
  nombre: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre de tu negocio (mínimo 2 caracteres).")
    .max(120, "El nombre del negocio es demasiado largo."),
  cuit: z.string().trim().max(20, "CUIT demasiado largo.").optional().or(z.literal("")),
  domicilio: z.string().trim().max(200, "Domicilio demasiado largo.").optional().or(z.literal("")),
  telefono: z.string().trim().max(40, "Teléfono demasiado largo.").optional().or(z.literal("")),
});

export const esquemaMiPerfil = z.strictObject({
  nombre: z.string().trim().min(2, "Ingresá tu nombre completo.").max(120, "Nombre demasiado largo."),
  email: z.email("El email no es válido."),
});

export const esquemaCambioContrasena = z.strictObject({
  actual: z.string().min(1, "Ingresá tu contraseña actual."),
  nueva: z.string().min(8, "La contraseña nueva debe tener al menos 8 caracteres.").max(128, "Contraseña demasiado larga."),
});

export const esquemaSolicitarRecuperacion = z.strictObject({
  email: z.email("Ingresá un correo electrónico válido."),
});

export const esquemaRestablecerContrasena = z
  .strictObject({
    token: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/i, "El enlace de recuperación es inválido."),
    nueva: z
      .string()
      .min(8, "La contraseña nueva debe tener al menos 8 caracteres.")
      .max(128, "La contraseña es demasiado larga."),
    confirmar: z.string().min(1, "Confirmá tu nueva contraseña."),
  })
  .refine((datos) => datos.nueva === datos.confirmar, {
    message: "Las contraseñas no coinciden.",
    path: ["confirmar"],
  });

export type DatosRegistroNegocio = z.infer<typeof esquemaRegistroNegocio>;
export type DatosNegocioEdicion = z.infer<typeof esquemaNegocioEdicion>;
export type DatosMiPerfil = z.infer<typeof esquemaMiPerfil>;
