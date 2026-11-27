"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { enviarCorreo, configSmtp, esc } from "@/lib/correo";
import { EMAIL_RE, texto } from "@/lib/admin/comun";
import type { EstadoAccion } from "@/components/BotonAccion";

export async function guardarConfiguracion(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  const datos = {
    nombre: texto(form, "nombre", 256),
    nit: texto(form, "nit", 15),
    direccion: texto(form, "direccion", 256),
    telefono: texto(form, "telefono", 256),
    email: texto(form, "email", 100),
    pagina_web: texto(form, "pagina_web", 100),
    enviar_a: texto(form, "enviar_a", 256),
    servidor_email: texto(form, "servidor_email", 256),
    puerto_salida_email: String(Number(form.get("puerto_salida_email")) || 465),
    ssl_email: form.get("ssl_email") === "1" ? "1" : "0",
    usuario_email: texto(form, "usuario_email", 256),
  };
  if (!datos.nombre || !datos.nit) return { error: "El nombre y el NIT de la empresa son obligatorios." };
  for (const [campo, v] of [["correo de la empresa", datos.email], ["buzón de solicitudes", datos.enviar_a], ["usuario SMTP", datos.usuario_email]] as const) {
    if (v && !EMAIL_RE.test(v)) return { error: `El ${campo} no es un correo válido.` };
  }
  const password = String(form.get("password_email") ?? "");
  const { error } = await db().rpc("guardar_configuracion", { p: datos, p_password_email: password || null, p_actor: u.usuario });
  if (error) return { error: error.message };
  revalidatePath("/panel/configuracion");
  return { ok: true, mensaje: "Configuración guardada." };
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
