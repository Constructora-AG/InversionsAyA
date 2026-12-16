import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { db } from "@/lib/db";

/** Hash de la IP del visitante (nunca se guarda la IP en claro). */
export async function claveVisitante(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "desconocida").trim();
  return createHash("sha256").update(`${ip}|${process.env.SESSION_SECRET ?? ""}`).digest("hex").slice(0, 40);
}

/** Hash de un dato que se limita en lugar de la IP (p. ej. una cédula), para no guardarlo en claro. */
export const claveDe = (dato: string) => createHash("sha256").update(`dato|${dato}|${process.env.SESSION_SECRET ?? ""}`).digest("hex").slice(0, 40);

/** Registra el intento de una clave: true si está dentro del límite, false si lo superó y null si el control falló. */
export async function registrarIntento(clave: string, accion: string, limite: number, ventanaSeg: number): Promise<boolean | null> {
  const { data, error } = await db().rpc("portal_registrar_intento", { p_clave: clave, p_accion: accion, p_limite: limite, p_ventana_seg: ventanaSeg });
  if (error) {
    console.error("portal_registrar_intento", error.message);
    return null;
  }
  return data === true;
}

/** Límite por visitante; devuelve false si superó el límite de la ventana. */
export async function dentroDelLimite(accion: string, limite: number, ventanaSeg: number): Promise<boolean> {
  // Si el control falla, no bloquear al usuario legítimo (fail-open); queda registrado.
  return (await registrarIntento(await claveVisitante(), accion, limite, ventanaSeg)) !== false;
}

const PARTICULAS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "SAN", "SANTA", "Y"]);

/** Palabras de un nombre en mayúsculas, sin tildes, signos ni partículas («de la», «del»). */
const palabrasDeNombre = (nombre: string) =>
  nombre.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().split(/[^A-Z]+/).filter((p) => p.length > 1 && !PARTICULAS.has(p));

/**
 * ¿El nombre escrito es el de la persona registrada? Exige al menos dos palabras distintas (nombre y
 * apellido), en cualquier orden, y que todas estén en el registrado. Así, para confirmar que alguien es
 * cliente hay que saber ya quién es, y la respuesta no revela nada más.
 */
export function nombreCoincide(escrito: string, registrado: string): boolean {
  const escritas = new Set(palabrasDeNombre(escrito));
  const registradas = new Set(palabrasDeNombre(registrado));
  return escritas.size >= 2 && [...escritas].every((p) => registradas.has(p));
}

/** Cédula colombiana: solo dígitos, 5 a 12. */
export const cedulaValida = (c: string) => /^\d{5,12}$/.test(c);
