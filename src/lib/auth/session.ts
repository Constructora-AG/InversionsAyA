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

export async function crearSesion(usuario: string) {
  const jar = await cookies();
  jar.set(COOKIE_SESION, await firmar({ usuario }, DURACION_SESION), opcionesCookie(DURACION_SESION));
  jar.delete(COOKIE_MFA);
}

export async function leerSesion(): Promise<Sesion | null> {
  const jar = await cookies();
  return verificarToken<Sesion>(jar.get(COOKIE_SESION)?.value);
}

export async function cerrarSesion() {
  const jar = await cookies();
  jar.delete(COOKIE_SESION);
  jar.delete(COOKIE_MFA);
}

/** Paso intermedio: contraseña correcta, falta el código MFA. */
export async function crearPendienteMfa(usuario: string) {
  const jar = await cookies();
  jar.set(COOKIE_MFA, await firmar({ usuario, mfa: true }, DURACION_MFA), opcionesCookie(DURACION_MFA));
}

export async function leerPendienteMfa(): Promise<{ usuario: string } | null> {
  const jar = await cookies();
  const p = await verificarToken<{ usuario: string; mfa?: boolean }>(jar.get(COOKIE_MFA)?.value);
  return p?.mfa ? { usuario: p.usuario } : null;
}
