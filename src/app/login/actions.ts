"use server";

import { redirect } from "next/navigation";
import { db, ok } from "@/lib/db";
import { simularVerificacion, verificarContrasena, verificarTotp } from "@/lib/auth/credenciales";
import { cerrarSesion, crearPendienteMfa, crearSesion, huellaCredencial, leerPendienteMfa } from "@/lib/auth/session";
import { limpiarIntentos, MINUTOS_VENTANA, permitirClave, permitirCodigo } from "@/lib/auth/intentos";

export interface EstadoLogin {
  error?: string;
  paso: "credenciales" | "mfa";
  /** Para conservar el usuario escrito tras un error. */
  usuario?: string;
}

const ERROR_GENERICO = "Acceso no permitido";
/** Igual para cuentas que existen y que no existen. */
const MSJ_LIMITE = `Demasiados intentos. Espere ${MINUTOS_VENTANA} minutos e intente de nuevo.`;

async function registrarIngreso(usuario: string) {
  await limpiarIntentos(usuario);
  await db().rpc("guardar_log", { p_usuario: usuario, p_modulo: "Usuarios", p_accion: "Inicio de sesión (panel nuevo)", p_extra: "" });
}

export async function iniciarSesion(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const usuarioIn = String(form.get("usuario") ?? "").trim();
  const contrasena = String(form.get("contrasena") ?? "");
  if (!usuarioIn || !contrasena) return { paso: "credenciales", error: "Escriba usuario y contraseña." };

  if (!(await permitirClave(usuarioIn))) return { paso: "credenciales", error: MSJ_LIMITE };

  const u = ok(
    await db()
      .from("usuarios")
      .select("usuario, password, salt, mfa_enabled, mfa_secret")
      .eq("usuario", usuarioIn)
      .eq("activo", 1)
      .maybeSingle(),
  );
  if (!u) {
    await simularVerificacion(contrasena);
    return { paso: "credenciales", error: ERROR_GENERICO };
  }
  if (!(await verificarContrasena(contrasena, u.salt, u.password))) return { paso: "credenciales", error: ERROR_GENERICO };

  // Los contadores solo se reinician con el ingreso completo, no con la contraseña correcta.
  if (Number(u.mfa_enabled) === 1) {
    await crearPendienteMfa(u);
    return { paso: "mfa" };
  }

  await registrarIngreso(u.usuario);
  await crearSesion(u);
  redirect("/panel");
}

export async function verificarMfa(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const pendiente = await leerPendienteMfa();
  if (!pendiente) return { paso: "credenciales", error: "El tiempo para el código expiró. Ingrese de nuevo." };

  // El límite es de la cuenta: un token MFA copiado no permite seguir probando desde otra conexión.
  if (!(await permitirCodigo(pendiente.usuario))) {
    await cerrarSesion();
    return { paso: "credenciales", error: MSJ_LIMITE };
  }

  const codigo = String(form.get("codigo") ?? "").replace(/\s/g, "");
  const u = ok(
    await db()
      .from("usuarios")
      .select("usuario, password, mfa_secret, mfa_enabled, mfa_last_counter, activo")
      .eq("usuario", pendiente.usuario)
      .maybeSingle(),
  );
  // La huella confirma que la contraseña no cambió desde el primer paso.
  if (!u || u.activo !== 1 || Number(u.mfa_enabled) !== 1 || !u.mfa_secret || huellaCredencial(u) !== pendiente.huella) {
    await cerrarSesion();
    return { paso: "credenciales", error: ERROR_GENERICO };
  }

  const contador = verificarTotp(u.mfa_secret, codigo, u.mfa_last_counter === null ? null : Number(u.mfa_last_counter));
  // Guardar el contador solo si sigue siendo nuevo: dos peticiones con el mismo código no entran ambas.
  const consumido =
    contador !== null &&
    (ok<unknown[]>(
      await db()
        .from("usuarios")
        .update({ mfa_last_counter: contador })
        .eq("usuario", u.usuario)
        .or(`mfa_last_counter.is.null,mfa_last_counter.lt.${contador}`)
        .select("usuario"),
    )?.length ?? 0) > 0;

  if (!consumido) return { paso: "mfa", error: "Código incorrecto o ya utilizado." };

  await registrarIngreso(u.usuario);
  await crearSesion(u);
  redirect("/panel");
}

/** Punto único del formulario: el campo oculto `paso` decide qué se valida. */
export async function acceder(prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const r = form.get("paso") === "mfa" ? await verificarMfa(prev, form) : await iniciarSesion(prev, form);
  return { ...r, usuario: String(form.get("usuario") ?? prev.usuario ?? "") };
}

export async function salir() {
  await cerrarSesion();
  redirect("/login");
}
