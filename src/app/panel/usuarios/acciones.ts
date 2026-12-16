"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { limpiarIntentos, MINUTOS_VENTANA, permitirConfirmacion } from "@/lib/auth/intentos";
import { generarHash, validarPolitica, verificarContrasena } from "@/lib/auth/credenciales";
import { guardarLog } from "@/lib/empresa";
import { EMAIL_RE, texto, USUARIO_RE } from "@/lib/admin/comun";
import type { EstadoAccion } from "@/components/BotonAccion";

function rolesDelFormulario(form: FormData): number[] {
  return form.getAll("roles").map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

export async function guardarUsuario(original: string | null, _prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const actor = await exigirUsuario("admin");

  const usuario = original ?? texto(form, "usuario", 50);
  const nombre = texto(form, "nombre", 256);
  const email = texto(form, "email", 100);
  const activo = form.get("activo") === "1" ? 1 : 0;
  const contrasena = String(form.get("contrasena") ?? "");
  const confirmacion = String(form.get("confirmacion") ?? "");
  const roles = rolesDelFormulario(form);

  if (!original && !USUARIO_RE.test(usuario)) return { error: "El usuario debe tener de 3 a 50 caracteres: letras, números, punto, guion o guion bajo." };
  if (!nombre) return { error: "Escriba el nombre." };
  if (!EMAIL_RE.test(email)) return { error: "El correo electrónico no es válido" };
  if (!original || contrasena) {
    const politica = validarPolitica(contrasena);
    if (politica) return { error: politica };
    if (contrasena !== confirmacion) return { error: "Las contraseñas no coinciden" };
  }
  if (usuario === "superadmin" && actor.usuario !== "superadmin") return { error: "Solo el superadmin puede modificar su propia cuenta" };

  // La propia cuenta: con la sesión no basta para cambiar la contraseña ni el correo (que sirve para recuperarla).
  if (original && usuario === actor.usuario) {
    if (contrasena) return { error: "Cambie su propia contraseña desde «Mi perfil»." };
    if (email !== actor.email) {
      if (!(await permitirConfirmacion(usuario))) return { error: `Demasiados intentos. Espere ${MINUTOS_VENTANA} minutos e intente de nuevo.` };
      const fila = ok(await db().from("usuarios").select("password, salt").eq("usuario", usuario).maybeSingle()) as { password: string; salt: string } | null;
      if (!fila || !(await verificarContrasena(String(form.get("contrasena_actual") ?? ""), fila.salt, fila.password))) {
        return { error: "Para cambiar su correo, escriba su contraseña actual." };
      }
    }
  }

  const credencial = contrasena ? await generarHash(contrasena) : null;

  const { error } = original
    ? await db().rpc("modificar_usuario", {
        p_usuario: usuario, p_email: email, p_nombre: nombre, p_activo: activo, p_roles: roles,
        p_hash: credencial?.hash ?? null, p_salt: credencial?.salt ?? null, p_actor: actor.usuario,
      })
    : await db().rpc("crear_usuario", {
        p_usuario: usuario, p_hash: credencial!.hash, p_salt: credencial!.salt, p_email: email, p_nombre: nombre,
        p_activo: activo, p_roles: roles, p_actor: actor.usuario,
      });
  if (error) return { error: error.message };

  revalidatePath("/panel/usuarios");
  if (!original) redirect(`/panel/usuarios/${encodeURIComponent(usuario)}?creado=1`);
  revalidatePath(`/panel/usuarios/${encodeURIComponent(usuario)}`);
  return { ok: true, mensaje: `El usuario ${usuario} ha sido modificado exitosamente` };
}

export async function resetearMfa(usuario: string, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const actor = await exigirUsuario("admin");
  if (usuario === "superadmin" && actor.usuario !== "superadmin") return { error: "No tienes permiso para esta acción" };
  if (usuario === actor.usuario) return { error: "Quite su propio MFA desde «Mi perfil», con un código vigente. Si perdió el teléfono, pídaselo a otro administrador." };
  const { error } = await db().from("usuarios").update({ mfa_enabled: false, mfa_secret: null, mfa_last_counter: null }).eq("usuario", usuario);
  if (error) return { error: error.message };
  await guardarLog(actor.usuario, "usuarios", "Restablecer MFA", usuario);
  revalidatePath(`/panel/usuarios/${encodeURIComponent(usuario)}`);
  return { ok: true, mensaje: `El MFA del usuario ${usuario} fue restablecido` };
}

export async function desbloquear(usuario: string, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const actor = await exigirUsuario("admin");
  await limpiarIntentos(usuario);
  await guardarLog(actor.usuario, "usuarios", "Desbloquear cuenta", usuario);
  revalidatePath(`/panel/usuarios/${encodeURIComponent(usuario)}`);
  revalidatePath("/panel/usuarios");
  return { ok: true, mensaje: `La cuenta del usuario ${usuario} fue desbloqueada` };
}

export async function eliminarUsuario(usuario: string, _prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const actor = await exigirUsuario("admin");
  const { error } = await db().rpc("eliminar_usuario", { p_usuario: usuario, p_actor: actor.usuario });
  if (error) return { error: error.message };
  revalidatePath("/panel/usuarios");
  redirect("/panel/usuarios?eliminado=1");
}
