"use server";

import { redirect } from "next/navigation";
import { db, ok } from "@/lib/db";
import { verificarContrasena, verificarTotp } from "@/lib/auth/credenciales";
import { cerrarSesion, crearPendienteMfa, crearSesion, huellaCredencial, leerPendienteMfa } from "@/lib/auth/session";

export interface EstadoLogin {
  error?: string;
  paso: "credenciales" | "mfa";
  /** Para conservar el usuario escrito tras un error. */
  usuario?: string;
}

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;
const ERROR_GENERICO = "Acceso no permitido";
const MSJ_BLOQUEO_NUEVO = `Demasiados intentos fallidos. Cuenta bloqueada por ${MINUTOS_BLOQUEO} minutos.`;
const msjBloqueada = (minutos: number) => `Cuenta bloqueada por intentos fallidos. Intente nuevamente en ${minutos} minuto(s).`;

type Reserva =
  | { permitido: false; existe: false }
  | { permitido: false; existe: true; minutos: number }
  | { permitido: true; existe: true; intentos: number; ultimo: boolean };

/**
 * Reserva un intento de ingreso ANTES de verificar contraseña o código (ver migración
 * 0070_login_intentos.sql). Es atómica: peticiones simultáneas no superan el límite.
 * Contraseña y código MFA comparten el cupo; solo el ingreso completo lo reinicia. Con MFA, la
 * contraseña correcta devuelve su intento (liberarIntento) para que un ingreso legítimo gaste uno solo.
 */
async function reservarIntento(usuario: string): Promise<Reserva> {
  return ok<Reserva>(
    await db().rpc("login_reservar_intento", { p_usuario: usuario, p_max: MAX_INTENTOS, p_minutos: MINUTOS_BLOQUEO }),
  );
}

async function liberarIntento(usuario: string) {
  ok(await db().rpc("login_liberar_intento", { p_usuario: usuario, p_max: MAX_INTENTOS }));
}

async function registrarIngreso(usuario: string) {
  await db().from("usuarios").update({ intentos_fallidos: 0, bloqueado_hasta: null }).eq("usuario", usuario);
  await db().rpc("guardar_log", { p_usuario: usuario, p_modulo: "Usuarios", p_accion: "Inicio de sesión (panel nuevo)", p_extra: "" });
}

export async function iniciarSesion(_prev: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const usuarioIn = String(form.get("usuario") ?? "").trim();
  const contrasena = String(form.get("contrasena") ?? "");
  if (!usuarioIn || !contrasena) return { paso: "credenciales", error: "Escriba usuario y contraseña." };

  const reserva = await reservarIntento(usuarioIn);
  if (!reserva.existe) return { paso: "credenciales", error: ERROR_GENERICO };
  if (!reserva.permitido) return { paso: "credenciales", error: msjBloqueada(reserva.minutos) };

  const u = ok(
    await db()
      .from("usuarios")
      .select("usuario, password, salt, mfa_enabled, mfa_secret")
      .eq("usuario", usuarioIn)
      .eq("activo", 1)
      .maybeSingle(),
  );
  if (!u) return { paso: "credenciales", error: ERROR_GENERICO };

  if (!(await verificarContrasena(contrasena, u.salt, u.password))) {
    return { paso: "credenciales", error: reserva.ultimo ? MSJ_BLOQUEO_NUEVO : ERROR_GENERICO };
  }

  // Con MFA el contador NO se reinicia aquí (los códigos fallidos siguen gastando cupo), pero se
  // devuelve el intento de la contraseña: el paso del código reserva el suyo.
  if (Number(u.mfa_enabled) === 1) {
    await liberarIntento(u.usuario);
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

  // La reserva también aplica el bloqueo: un token MFA copiado no permite seguir probando códigos.
  const reserva = await reservarIntento(pendiente.usuario);
  if (!reserva.permitido) {
    await cerrarSesion();
    return { paso: "credenciales", error: reserva.existe ? msjBloqueada(reserva.minutos) : ERROR_GENERICO };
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

  if (!consumido) {
    if (reserva.ultimo) {
      await cerrarSesion();
      return { paso: "credenciales", error: MSJ_BLOQUEO_NUEVO };
    }
    return { paso: "mfa", error: "Código incorrecto o ya utilizado." };
  }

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
