import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

export const COOKIE_SESION = "aya_sesion";
export const COOKIE_MFA = "aya_mfa";
/** 2 horas, igual que el sistema original. */
const DURACION_SESION = 60 * 60 * 2;
/** 5 minutos para escribir el código del autenticador. */
const DURACION_MFA = 60 * 5;

function clave() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET no está configurado");
  return new TextEncoder().encode(s);
}

async function firmar(payload: Record<string, unknown>, segundos: number) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${segundos}s`)
    .sign(clave());
}

export async function verificarToken<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, clave());
    return payload as T;
  } catch {
    return null;
  }
}

const opcionesCookie = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge,
});

export interface Sesion {
  usuario: string;
}

/**
 * Tipo de cada token. Ambos se firman con la misma clave, así que el tipo es lo único
 * que impide usar el token del paso MFA (solo contraseña) como sesión completa.
 */
type TipoToken = "sesion" | "mfa";

/** Verifica la firma y exige el tipo de token esperado. */
export async function leerToken(token: string | undefined, tipo: TipoToken): Promise<{ usuario: string } | null> {
  const p = await verificarToken<{ usuario?: unknown; typ?: unknown }>(token);
  if (!p || p.typ !== tipo || typeof p.usuario !== "string" || !p.usuario) return null;
  return { usuario: p.usuario };
}

export async function crearSesion(usuario: string) {
  const jar = await cookies();
  jar.set(COOKIE_SESION, await firmar({ usuario, typ: "sesion" }, DURACION_SESION), opcionesCookie(DURACION_SESION));
  jar.delete(COOKIE_MFA);
}

export async function leerSesion(): Promise<Sesion | null> {
  const jar = await cookies();
  return leerToken(jar.get(COOKIE_SESION)?.value, "sesion");
}

export async function cerrarSesion() {
  const jar = await cookies();
  jar.delete(COOKIE_SESION);
  jar.delete(COOKIE_MFA);
}

/** Paso intermedio: contraseña correcta, falta el código MFA. */
export async function crearPendienteMfa(usuario: string) {
  const jar = await cookies();
  jar.set(COOKIE_MFA, await firmar({ usuario, typ: "mfa" }, DURACION_MFA), opcionesCookie(DURACION_MFA));
}

export async function leerPendienteMfa(): Promise<{ usuario: string } | null> {
  const jar = await cookies();
  return leerToken(jar.get(COOKIE_MFA)?.value, "mfa");
}
