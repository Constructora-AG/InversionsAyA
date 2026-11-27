"use server";

import { redirect } from "next/navigation";
import { db, ok } from "@/lib/db";
import { verificarContrasena, verificarTotp } from "@/lib/auth/credenciales";
import { cerrarSesion, crearPendienteMfa, crearSesion, leerPendienteMfa } from "@/lib/auth/session";

export interface EstadoLogin {
  error?: string;
  paso: "credenciales" | "mfa";
  /** Para conservar el usuario escrito tras un error. */
  usuario?: string;
}

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;
const ERROR_GENERICO = "Acceso no permitido";

/** Hora UTC sin zona, como guarda el sistema original. */
const enMinutosUtc = (min: number) => new Date(Date.now() + min * 60_000).toISOString().slice(0, 19).replace("T", " ");
const comoUtc = (ts: string) => new Date(ts.replace(" ", "T") + "Z");

async function registrarFallo(usuario: string, intentosPrevios: number): Promise<string> {
  const intentos = intentosPrevios + 1;
  if (intentos >= MAX_INTENTOS) {
    await db().from("usuarios").update({ intentos_fallidos: intentos, bloqueado_hasta: enMinutosUtc(MINUTOS_BLOQUEO) }).eq("usuario", usuario);
    return `Demasiados intentos fallidos. Cuenta bloqueada por ${MINUTOS_BLOQUEO} minutos.`;
  }
  await db().from("usuarios").update({ intentos_fallidos: intentos }).eq("usuario", usuario);
  return ERROR_GENERICO;
}

async function registrarIngreso(usuario: string) {
  await db().from("usuarios").update({ intentos_fallidos: 0, bloqueado_hasta: null }).eq("usuario", usuario);
  await db().rpc("guardar_log", { p_usuario: usuario, p_modulo: "Usuarios", p_accion: "Inicio de sesión (panel nuevo)", p_extra: "" });
}

export async function iniciarSesion(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const usuarioIn = String(form.get("usuario") ?? "").trim();
  const contrasena = String(form.get("contrasena") ?? "");
  if (!usuarioIn || !contrasena) return { paso: "credenciales", error: "Escriba usuario y contraseña." };

  const u = ok(
    await db()
      .from("usuarios")
      .select("usuario, password, salt, activo, mfa_enabled, intentos_fallidos, bloqueado_hasta")
      .eq("usuario", usuarioIn)
      .eq("activo", 1)
      .maybeSingle(),
  );
  if (!u) return { paso: "credenciales", error: ERROR_GENERICO };

  if (u.bloqueado_hasta) {
    const hasta = comoUtc(u.bloqueado_hasta);
    if (hasta.getTime() > Date.now()) {
      const minutos = Math.ceil((hasta.getTime() - Date.now()) / 60_000);
      return { paso: "credenciales", error: `Cuenta bloqueada por intentos fallidos. Intente nuevamente en ${minutos} minuto(s).` };
    }
    await db().from("usuarios").update({ intentos_fallidos: 0, bloqueado_hasta: null }).eq("usuario", u.usuario);
    u.intentos_fallidos = 0;
  }

  if (!(await verificarContrasena(contrasena, u.salt, u.password))) {
    return { paso: "credenciales", error: await registrarFallo(u.usuario, Number(u.intentos_fallidos ?? 0)) };
  }

  if (Number(u.mfa_enabled) === 1) {
    await db().from("usuarios").update({ intentos_fallidos: 0, bloqueado_hasta: null }).eq("usuario", u.usuario);
    await crearPendienteMfa(u.usuario);
    return { paso: "mfa" };
  }

  await registrarIngreso(u.usuario);
  await crearSesion(u.usuario);
  redirect("/panel");
}

export async function verificarMfa(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const pendiente = await leerPendienteMfa();
  if (!pendiente) return { paso: "credenciales", error: "El tiempo para el código expiró. Ingrese de nuevo." };

  const codigo = String(form.get("codigo") ?? "").replace(/\s/g, "");
  const u = ok(
    await db()
      .from("usuarios")
      .select("usuario, mfa_secret, mfa_enabled, mfa_last_counter, intentos_fallidos, activo")
      .eq("usuario", pendiente.usuario)
      .maybeSingle(),
  );
  if (!u || u.activo !== 1 || Number(u.mfa_enabled) !== 1 || !u.mfa_secret) {
    return { paso: "credenciales", error: ERROR_GENERICO };
  }

  const contador = verificarTotp(u.mfa_secret, codigo, u.mfa_last_counter === null ? null : Number(u.mfa_last_counter));
  if (contador === null) {
    const msg = await registrarFallo(u.usuario, Number(u.intentos_fallidos ?? 0));
    if (msg !== ERROR_GENERICO) {
      await cerrarSesion();
      return { paso: "credenciales", error: msg };
    }
    return { paso: "mfa", error: "Código incorrecto o ya utilizado." };
  }

  await db().from("usuarios").update({ mfa_last_counter: contador }).eq("usuario", u.usuario);
  await registrarIngreso(u.usuario);
  await crearSesion(u.usuario);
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
