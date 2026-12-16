import "server-only";
import nodemailer from "nodemailer";
import { db, ok } from "@/lib/db";

interface ConfigSmtp {
  servidor_email: string;
  puerto_salida_email: number;
  ssl_email: number;
  usuario_email: string;
  password_email: string;
  email: string;
  nombre: string;
  enviar_a: string;
}

/** Lee la configuración SMTP de la tabla configuracion. SMTP_PASSWORD (env) tiene prioridad sobre la BD. */
export async function configSmtp(): Promise<ConfigSmtp> {
  const c = ok(
    await db()
      .from("configuracion")
      .select("servidor_email, puerto_salida_email, ssl_email, usuario_email, password_email, email, nombre, enviar_a")
      .limit(1)
      .maybeSingle(),
  ) as ConfigSmtp | null;
  if (!c?.servidor_email) throw new Error("El servidor de correo no está configurado.");
  return { ...c, password_email: process.env.SMTP_PASSWORD || c.password_email };
}

export interface Adjunto {
  nombre: string;
  contenido: Buffer | Uint8Array;
  tipo?: string;
}

export async function enviarCorreo({
  para,
  asunto,
  html,
  adjuntos = [],
  responderA,
}: {
  para: string | string[];
  asunto: string;
  html: string;
  adjuntos?: Adjunto[];
  responderA?: string;
}) {
  const c = await configSmtp();
  const puerto = Number(c.puerto_salida_email) || 465;
  const tlsDirecto = Number(c.ssl_email) === 1 || puerto === 465;
  const transporte = nodemailer.createTransport({
    host: c.servidor_email,
    port: puerto,
    secure: tlsDirecto,
    // Sin TLS directo se exige STARTTLS: la contraseña y los enlaces nunca viajan sin cifrar.
    requireTLS: !tlsDirecto,
    auth: { user: c.usuario_email, pass: c.password_email },
    // Verificación TLS activa (el original la desactivaba: verify_peer=false).
    tls: { rejectUnauthorized: true },
    connectionTimeout: 15_000,
  });
  await transporte.sendMail({
    from: { name: c.nombre, address: c.usuario_email || c.email },
    to: para,
    replyTo: responderA,
    subject: asunto,
    html,
    attachments: adjuntos.map((a) => ({ filename: a.nombre, content: Buffer.from(a.contenido), contentType: a.tipo })),
  });
}

/** Escapa texto para insertarlo en el HTML de un correo. */
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
