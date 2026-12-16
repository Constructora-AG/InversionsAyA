"use server";

import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { Secret, TOTP } from "otpauth";
import { exigirUsuario, renovarSesion } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { generarHash, validarPolitica, verificarContrasena, verificarTotp } from "@/lib/auth/credenciales";
import { limpiarIntentosClave, MINUTOS_VENTANA, permitirConfirmacion, permitirQuitarMfa } from "@/lib/auth/intentos";
import { guardarLog } from "@/lib/empresa";
import type { EstadoAccion } from "@/components/BotonAccion";

const MSJ_LIMITE = `Demasiados intentos. Espere ${MINUTOS_VENTANA} minutos e intente de nuevo.`;

export async function cambiarContrasena(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario();
  const anterior = String(form.get("anterior") ?? "");
  const nueva = String(form.get("nueva") ?? "");
  const repetida = String(form.get("repetida") ?? "");
  if (!anterior || !nueva || !repetida) return { error: "Las contraseñas no pueden estar vacías" };
  if (nueva !== repetida) return { error: "Las contraseñas no coinciden" };
  const politica = validarPolitica(nueva);
  if (politica) return { error: politica };
  if (!(await permitirConfirmacion(u.usuario))) return { error: MSJ_LIMITE };

  const fila = ok(await db().from("usuarios").select("password, salt").eq("usuario", u.usuario).eq("activo", 1).maybeSingle()) as { password: string; salt: string } | null;
  if (!fila || !(await verificarContrasena(anterior, fila.salt, fila.password))) return { error: "La contraseña anterior no es correcta" };

  const { hash, salt } = await generarHash(nueva);
  const { error } = await db().from("usuarios").update({ password: hash, salt }).eq("usuario", u.usuario);
  if (error) return { error: error.message };
  await Promise.all([renovarSesion(u.usuario), limpiarIntentosClave(u.usuario)]);
  await guardarLog(u.usuario, "usuarios", "Cambio de contraseña", `Cambio de contraseña del usuario: ${u.usuario}`);
  return { ok: true, mensaje: "La contraseña fue cambiada exitosamente. Se cerraron las demás sesiones abiertas con su usuario." };
}

export interface ConfigMfa {
  error?: string;
  secreto?: string;
  qr?: string;
}

export async function generarConfigMfa(): Promise<ConfigMfa> {
  const u = await exigirUsuario();
  const secreto = new Secret({ size: 20 }).base32;
  const totp = new TOTP({ issuer: "AYA Inversiones", label: u.usuario, secret: Secret.fromBase32(secreto), algorithm: "SHA1", digits: 6, period: 30 });
  const qr = await QRCode.toDataURL(totp.toString(), { margin: 1, width: 220 });
  return { secreto, qr };
}

export async function activarMfa(secreto: string, _prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario();
  if (!/^[A-Z2-7]{16,64}$/.test(secreto)) return { error: "Configuración no válida. Vuelva a generar el código QR." };
  if (!(await permitirConfirmacion(u.usuario))) return { error: MSJ_LIMITE };

  // Con la sesión no basta: quien la haya robado podría poner su propio teléfono y dejar por fuera al dueño.
  const fila = ok(await db().from("usuarios").select("password, salt, mfa_enabled").eq("usuario", u.usuario).maybeSingle()) as { password: string; salt: string; mfa_enabled: boolean } | null;
  if (!fila) return { error: "El usuario no existe." };
  if (Number(fila.mfa_enabled) === 1) return { error: "La verificación en dos pasos ya está activa. Para cambiar de teléfono, desactívela primero con un código vigente." };
  if (!(await verificarContrasena(String(form.get("contrasena") ?? ""), fila.salt, fila.password))) return { error: "La contraseña no es correcta." };

  const contador = verificarTotp(secreto, String(form.get("codigo") ?? "").replace(/\s/g, ""), null);
  if (contador === null) return { error: "El código no es válido. Revise la hora del teléfono e intente de nuevo." };
  const { error } = await db().from("usuarios").update({ mfa_secret: secreto, mfa_enabled: true, mfa_last_counter: contador }).eq("usuario", u.usuario);
  if (error) return { error: error.message };
  await renovarSesion(u.usuario);
  await guardarLog(u.usuario, "usuarios", "Activar MFA", u.usuario);
  revalidatePath("/panel/perfil");
  return { ok: true, mensaje: "Verificación en dos pasos activada." };
}

export async function desactivarMfa(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario();
  const fila = ok(await db().from("usuarios").select("mfa_secret, mfa_last_counter").eq("usuario", u.usuario).maybeSingle()) as { mfa_secret: string | null; mfa_last_counter: number | null } | null;
  if (!fila?.mfa_secret) return { error: "El MFA no está activo." };
  if (!(await permitirQuitarMfa(u.usuario))) return { error: MSJ_LIMITE };
  const contador = verificarTotp(fila.mfa_secret, String(form.get("codigo") ?? "").replace(/\s/g, ""), fila.mfa_last_counter === null ? null : Number(fila.mfa_last_counter));
  if (contador === null) return { error: "Código incorrecto o ya utilizado." };
  const { error } = await db().from("usuarios").update({ mfa_secret: null, mfa_enabled: false, mfa_last_counter: null }).eq("usuario", u.usuario);
  if (error) return { error: error.message };
  await renovarSesion(u.usuario);
  await guardarLog(u.usuario, "usuarios", "Desactivar MFA", u.usuario);
  revalidatePath("/panel/perfil");
  return { ok: true, mensaje: "Verificación en dos pasos desactivada." };
}
