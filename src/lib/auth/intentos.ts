import "server-only";
import { db } from "@/lib/db";
import { claveDe, claveVisitante, registrarIntento } from "@/lib/portal/seguridad";

/**
 * Límites de intentos del ingreso y de las confirmaciones del perfil, en ventanas de 15 minutos
 * (tabla portal_intentos; cada registro es atómico). Reemplazan el contador de usuarios.intentos_fallidos
 * (0070), que no vencía: unos pocos fallos al día bastaban para dejar a otra persona por fuera.
 *
 * Se cuenta ANTES de verificar y también para usuarios que no existen, así que las respuestas no
 * revelan qué cuentas hay. Si el control falla, se niega.
 */
export const MINUTOS_VENTANA = 15;
/** Por usuario desde una misma conexión: al agotarlos se frena ESA conexión, no a la cuenta. */
const POR_CONEXION_Y_USUARIO = 5;
/** Una conexión sumando todos los usuarios: evita probar una contraseña común en muchas cuentas. */
const POR_CONEXION = 30;
/** Por cuenta desde cualquier conexión. Mayor, para que una sola persona no pueda alcanzarlo. */
const CLAVES_POR_CUENTA = 20;
/** Códigos MFA por cuenta. Estricto: 6 dígitos no resisten más, y para llegar aquí hay que saber la contraseña. */
const CODIGOS_POR_CUENTA = 5;
/** Contraseña pedida dentro del panel, con la sesión ya abierta. */
const CONFIRMACIONES_POR_CUENTA = 10;

type Accion = "ingreso-clave" | "ingreso-codigo" | "confirmar" | "quitar-mfa";

const normalizar = (usuario: string) => usuario.trim().toLowerCase().slice(0, 50);
const cuenta = (usuario: string) => claveDe(`cuenta|${normalizar(usuario)}`);
const deUsuario = (accion: Accion, usuario: string) => `${accion}:${normalizar(usuario)}`;
const dentro = async (clave: string, accion: string, limite: number) => (await registrarIntento(clave, accion, limite, MINUTOS_VENTANA * 60)) === true;

/** ¿Se puede probar una contraseña de este usuario desde esta conexión? */
export async function permitirClave(usuario: string): Promise<boolean> {
  const conexion = await claveVisitante();
  // En este orden: una conexión ya frenada no sigue gastando los intentos de la cuenta.
  if (!(await dentro(conexion, "ingreso", POR_CONEXION))) return false;
  if (!(await dentro(conexion, deUsuario("ingreso-clave", usuario), POR_CONEXION_Y_USUARIO))) return false;
  if (await dentro(cuenta(usuario), "ingreso-clave", CLAVES_POR_CUENTA)) return true;
  // Solo para mostrarlo en la ficha del usuario: lo que frena es el contador.
  const hasta = new Date(Date.now() + MINUTOS_VENTANA * 60_000).toISOString().slice(0, 19).replace("T", " ");
  await db().from("usuarios").update({ bloqueado_hasta: hasta }).eq("usuario", usuario);
  return false;
}

export const permitirCodigo = (usuario: string) => dentro(cuenta(usuario), "ingreso-codigo", CODIGOS_POR_CUENTA);
export const permitirConfirmacion = (usuario: string) => dentro(cuenta(usuario), "confirmar", CONFIRMACIONES_POR_CUENTA);
/** Código para quitar el MFA. Contador propio: ninguna otra acción del perfil lo reinicia. */
export const permitirQuitarMfa = (usuario: string) => dentro(cuenta(usuario), "quitar-mfa", CODIGOS_POR_CUENTA);

/** Tras un ingreso completo o cuando un administrador desbloquea la cuenta. */
export const limpiarIntentos = (usuario: string) => limpiar(usuario, ["ingreso-clave", "ingreso-codigo", "confirmar", "quitar-mfa"]);
/**
 * Al cambiar o recuperar la contraseña. Los códigos NO se reinician: quien tenga la contraseña o el
 * correo, pero no el teléfono, podría seguir probándolos sin límite.
 */
export const limpiarIntentosClave = (usuario: string) => limpiar(usuario, ["ingreso-clave"]);

async function limpiar(usuario: string, acciones: Accion[]) {
  const r = await Promise.all([
    db().from("usuarios").update({ intentos_fallidos: 0, bloqueado_hasta: null }).eq("usuario", usuario),
    db().from("portal_intentos").delete().eq("clave", cuenta(usuario)).in("accion", acciones),
    // En todas las conexiones: quien pidió ayuda puede estar frenado en la suya.
    db().from("portal_intentos").delete().eq("accion", deUsuario("ingreso-clave", usuario)),
  ]);
  for (const { error } of r) if (error) console.error("limpiarIntentos", error.message);
}
