"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { enviarCorreo, configSmtp, esc } from "@/lib/correo";
import { EMAIL_RE, texto } from "@/lib/admin/comun";
import type { EstadoAccion } from "@/components/BotonAccion";

/** Campos del correo saliente. Por ese correo viajan los enlaces de recuperación: solo los cambia el superadmin. */
const CAMPOS_SMTP = ["servidor_email", "puerto_salida_email", "ssl_email", "usuario_email", "password_email"] as const;

export async function guardarConfiguracion(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  if (!u.esSuperadmin && CAMPOS_SMTP.some((c) => form.has(c))) {
    return { error: "Solo el superadmin puede cambiar el correo saliente. Recargue la página e intente de nuevo." };
  }
  const datos = {
    nombre: texto(form, "nombre", 256),
    nit: texto(form, "nit", 15),
    direccion: texto(form, "direccion", 256),
    telefono: texto(form, "telefono", 256),
    email: texto(form, "email", 100),
    pagina_web: texto(form, "pagina_web", 100),
    enviar_a: texto(form, "enviar_a", 256),
  };
  const smtp = u.esSuperadmin
    ? {
        servidor_email: texto(form, "servidor_email", 256),
        puerto_salida_email: String(Number(form.get("puerto_salida_email")) || 465),
        ssl_email: form.get("ssl_email") === "1" ? "1" : "0",
        usuario_email: texto(form, "usuario_email", 256),
      }
    : null;
  if (!datos.nombre || !datos.nit) return { error: "El nombre y el NIT de la empresa son obligatorios." };
  for (const [campo, v] of [["correo de la empresa", datos.email], ["buzón de solicitudes", datos.enviar_a], ["usuario SMTP", smtp?.usuario_email]] as const) {
    if (v && !EMAIL_RE.test(v)) return { error: `El ${campo} no es un correo válido.` };
  }
  const escrita = smtp ? String(form.get("password_email") ?? "") : "";
  if (smtp) {
    const error = await revisarCambioSmtp(smtp, escrita);
    if (error) return { error };
  }
  // Con SMTP_PASSWORD la contraseña vive en la variable: no se guarda una copia en la base.
  const password = process.env.SMTP_PASSWORD ? "" : escrita;
  // Lo que no se envía (p. ej. el correo saliente, si guarda un administrador) conserva su valor en la base.
  const { error } = await db().rpc("guardar_configuracion", { p: { ...datos, ...smtp }, p_password_email: password || null, p_actor: u.usuario });
  if (error) return { error: error.message };
  revalidatePath("/panel/configuracion");
  return { ok: true, mensaje: "Configuración guardada." };
}

interface DatosSmtp { servidor_email: string; puerto_salida_email: string; ssl_email: string; usuario_email: string }

/**
 * La contraseña guardada es de la cuenta actual: no se envía a otro servidor sin que quien lo cambia
 * demuestre que la conoce. Devuelve el mensaje de error, o null si el cambio es válido.
 */
async function revisarCambioSmtp(nuevo: DatosSmtp, escrita: string): Promise<string | null> {
  const enVariable = process.env.SMTP_PASSWORD;
  if (enVariable && escrita && escrita !== enVariable) {
    return "La contraseña SMTP no coincide con la variable SMTP_PASSWORD del servidor, que es la que se usa. Si cambió, actualice primero la variable.";
  }
  if (escrita) return null;

  const a = ok(
    await db().from("configuracion").select("servidor_email, puerto_salida_email, ssl_email, usuario_email, password_email").limit(1).maybeSingle(),
  ) as { servidor_email: string | null; puerto_salida_email: number | null; ssl_email: number | null; usuario_email: string | null; password_email: string | null } | null;
  if (!enVariable && !a?.password_email) return null; // No hay contraseña que proteger.

  // Los mismos valores por defecto con que la página llena el formulario.
  const actual: DatosSmtp = {
    servidor_email: (a?.servidor_email ?? "").trim(),
    puerto_salida_email: String(Number(a?.puerto_salida_email) || 465),
    ssl_email: Number(a?.ssl_email ?? 1) === 1 ? "1" : "0",
    usuario_email: (a?.usuario_email ?? "").trim(),
  };
  const cambia = (Object.keys(actual) as (keyof DatosSmtp)[]).some((c) => actual[c] !== nuevo[c]);
  return cambia ? "Para cambiar el servidor, el puerto, la seguridad o el usuario del correo, escriba también la contraseña SMTP." : null;
}

export async function probarCorreo(_prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  try {
    const c = await configSmtp();
    const para = c.enviar_a || u.email;
    await enviarCorreo({
      para,
      asunto: "Prueba de correo · AYA Inversiones",
      html: `<p>Correo de prueba enviado desde el panel por <strong>${esc(u.nombre || u.usuario)}</strong>.</p><p>Si lo recibe, la configuración SMTP funciona.</p>`,
    });
    return { ok: true, mensaje: `Correo de prueba enviado a ${para}.` };
  } catch (e) {
    return { error: `No se pudo enviar: ${e instanceof Error ? e.message : String(e)}` };
  }
}
