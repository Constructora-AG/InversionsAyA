"use server";

import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { limpiarIntentosClave } from "@/lib/auth/intentos";
import { db } from "@/lib/db";
import { enviarCorreo, esc } from "@/lib/correo";
import { generarHash, validarPolitica } from "@/lib/auth/credenciales";
import { origenPeticion, USUARIO_RE } from "@/lib/admin/comun";

export interface EstadoRecuperacion {
  ok?: boolean;
  error?: string;
  mensaje?: string;
}

const MENSAJE_GENERICO = "Si el usuario existe en el sistema, se enviará un correo con las instrucciones para restablecer la contraseña.";
// No exportado: un archivo "use server" publica sus exportaciones como acciones.
const hashToken = async (token: string) => createHash("sha256").update(token).digest("hex");

export async function solicitarRecuperacion(_prev: EstadoRecuperacion, form: FormData): Promise<EstadoRecuperacion> {
  const usuario = String(form.get("usuario") ?? "").trim();
  if (!usuario) return { error: "Escriba su usuario." };
  // Respuesta idéntica exista o no el usuario (no revela cuentas).
  if (!USUARIO_RE.test(usuario)) return { ok: true, mensaje: MENSAJE_GENERICO };

  const token = randomBytes(32).toString("base64url");
  const { data: email } = await db().rpc("crear_token_recuperacion", { p_usuario: usuario, p_token_hash: await hashToken(token) });
  if (typeof email === "string" && email) {
    const enlace = `${origenPeticion(await headers())}/reiniciar-contrasena?token=${token}`;
    try {
      await enviarCorreo({
        para: email,
        asunto: "Restablecer contraseña · AYA Inversiones",
        html: `<p>Hola,</p>
<p>Recibimos una solicitud para restablecer la contraseña del usuario <strong>${esc(usuario)}</strong> en el panel de créditos.</p>
<p><a href="${esc(enlace)}" style="display:inline-block;padding:10px 18px;background:#1e5a45;color:#fff;text-decoration:none;border-radius:2px">Crear una nueva contraseña</a></p>
<p>El enlace vence en 2 horas. Si usted no lo solicitó, ignore este mensaje: su contraseña no cambia.</p>`,
      });
    } catch (e) {
      console.error("No se pudo enviar el correo de recuperación", e);
    }
  }
  return { ok: true, mensaje: MENSAJE_GENERICO };
}

export async function restablecerContrasena(token: string, _prev: EstadoRecuperacion, form: FormData): Promise<EstadoRecuperacion> {
  const nueva = String(form.get("nueva") ?? "");
  const repetida = String(form.get("repetida") ?? "");
  if (!token) return { error: "El enlace no es válido." };
  if (!nueva || !repetida) return { error: "Las contraseñas no pueden estar vacías" };
  if (nueva !== repetida) return { error: "Las contraseñas no coinciden" };
  const politica = validarPolitica(nueva);
  if (politica) return { error: politica };

  const { hash, salt } = await generarHash(nueva);
  const { data: usuario, error } = await db().rpc("usar_token_recuperacion", { p_token_hash: await hashToken(token), p_hash: hash, p_salt: salt });
  if (error) return { error: error.message };
  await limpiarIntentosClave(String(usuario));
  return { ok: true, mensaje: "La contraseña fue cambiada exitosamente. Ya puede ingresar." };
}
