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

/** Registra el intento; devuelve false si superó el límite de la ventana. */
export async function dentroDelLimite(accion: string, limite: number, ventanaSeg: number): Promise<boolean> {
  const { data, error } = await db().rpc("portal_registrar_intento", {
    p_clave: await claveVisitante(),
    p_accion: accion,
    p_limite: limite,
    p_ventana_seg: ventanaSeg,
  });
  // Si el control falla, no bloquear al usuario legítimo (fail-open) pero sí registrar.
  if (error) {
    console.error("portal_registrar_intento", error.message);
    return true;
  }
  return data === true;
}

/**
 * Muestra el nombre lo justo para que la persona se reconozca sin exponerlo completo:
 * "NIEBLES FONTALVO WILMAN JOSE" → "NIEBLES F. W. J."
 */
export function nombreParcial(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "";
  const [primera, ...resto] = partes;
  return [primera, ...resto.map((p) => `${p[0]}.`)].join(" ");
}

/** Cédula colombiana: solo dígitos, 5 a 12. */
export const cedulaValida = (c: string) => /^\d{5,12}$/.test(c);
