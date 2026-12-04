import nodemailer from "nodemailer";

export function obtenerUrlBasePublica(): string {
  const candidata =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : "") ||
    "http://localhost:3000";

  return candidata.replace(/\/+$/, "");
}

export function proveedorCorreoConfigurado(): boolean {
  const tieneResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const tieneSmtp = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
  return tieneResend || tieneSmtp;
}

type DatosCorreoRecuperacion = {
  para: string;
  nombreUsuario: string;
  nombreNegocio: string;
  enlace: string;
  minutosVigencia: number;
};

export async function enviarCorreoRecuperacion(datos: DatosCorreoRecuperacion): Promise<void> {
  const remitente =
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "Mostrador <onboarding@resend.dev>";

  const asunto = `Restablecé tu contraseña · ${datos.nombreNegocio}`;

  const textoPlano = [
    `Hola ${datos.nombreUsuario},`,
    "",
    `Recibimos una solicitud para restablecer la contraseña de tu cuenta en ${datos.nombreNegocio}.`,
    "",
    `Ingresá al siguiente enlace (válido por ${datos.minutosVigencia} minutos y de un solo uso):`,
    datos.enlace,
    "",
    "Si no solicitaste este cambio, podés ignorar este correo de forma segura. Tu contraseña actual no fue modificada.",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <h2 style="margin: 0 0 12px; font-size: 20px;">Restablecer contraseña</h2>
      <p style="margin: 0 0 12px; line-height: 1.5;">Hola <strong>${escaparHtml(datos.nombreUsuario)}</strong>,</p>
      <p style="margin: 0 0 20px; line-height: 1.5;">
        Recibimos una solicitud para cambiar la contraseña de tu cuenta en <strong>${escaparHtml(datos.nombreNegocio)}</strong>.
      </p>
      <p style="margin: 0 0 24px;">
        <a href="${escaparHtml(datos.enlace)}" style="display: inline-block; background: #0f766e; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
          Crear nueva contraseña
        </a>
      </p>
      <p style="margin: 0 0 8px; font-size: 13px; color: #475569;">
        Este enlace es de <strong>un solo uso</strong> y vence en <strong>${datos.minutosVigencia} minutos</strong>.
      </p>
      <p style="margin: 0; font-size: 13px; color: #64748b;">
        Si no solicitaste restablecer tu contraseña, ignorá este correo. Tu cuenta sigue protegida.
      </p>
    </div>
  `;

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const respuesta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: remitente,
        to: [datos.para],
        subject: asunto,
        html,
        text: textoPlano,
      }),
    });

    if (!respuesta.ok) {
      const detalle = await respuesta.text().catch(() => "");
      throw new Error(`Error al enviar correo vía Resend (${respuesta.status}): ${detalle}`);
    }
    return;
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpHost && smtpUser && smtpPass) {
    const puerto = Number(process.env.SMTP_PORT || 587);
    const transporte = nodemailer.createTransport({
      host: smtpHost,
      port: puerto,
      secure: puerto === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });

    await transporte.sendMail({
      from: remitente,
      to: datos.para,
      subject: asunto,
      text: textoPlano,
      html,
    });
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[DEV · RECUPERACION] Enlace generado para ${datos.para} (válido ${datos.minutosVigencia} min): ${datos.enlace}`,
    );
    return;
  }

  console.error(
    "[CORREO] Ningún proveedor de correo configurado (RESEND_API_KEY o SMTP_HOST/SMTP_USER/SMTP_PASS). No se pudo enviar el email de recuperación.",
  );
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
