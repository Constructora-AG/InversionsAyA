import "server-only";
import { db, ok } from "@/lib/db";

/** Tasa de usura: réplica de administrador/modelos/tasa_usura.php. */

export interface InfoUsura { tasa: number; fecha: string | null; diasDesde: number }

export async function obtenerInfoUsura(): Promise<InfoUsura> {
  const r = ok(await db().from("tasa_usura").select("tasa, fecha_actualizacion").eq("id", 1).maybeSingle()) as
    | { tasa: number; fecha_actualizacion: string }
    | null;
  if (!r) return { tasa: 0, fecha: null, diasDesde: 9999 };
  const ms = new Date(r.fecha_actualizacion.replace(" ", "T") + "Z").getTime();
  return { tasa: Number(r.tasa), fecha: r.fecha_actualizacion, diasDesde: Math.floor((Date.now() - ms) / 86_400_000) };
}

export async function historialUsura(limite = 24) {
  return ok(
    await db().from("tasa_usura_historial").select("tasa, mes, anio, fuente, created_at").order("anio", { ascending: false }).order("mes", { ascending: false }).limit(limite),
  ) as { tasa: number; mes: number; anio: number; fuente: string; created_at: string }[];
}

/** obtenerDeWeb(): primer "NN,NN %" de larepublica.co, aceptado solo entre 10 y 80. 0 si falla. */
export async function obtenerUsuraDeWeb(): Promise<number> {
  try {
    const r = await fetch("https://www.larepublica.co/indicadores-economicos/bancos/tasa-de-usura", {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!r.ok) return 0;
    const m = (await r.text()).match(/([0-9]+,[0-9]+)\s*%/u);
    if (!m) return 0;
    const tasa = Number(m[1].replace(",", "."));
    return tasa >= 10 && tasa <= 80 ? tasa : 0;
  } catch {
    return 0;
  }
}

export async function guardarUsura(tasa: number, fuente: "web" | "manual") {
  const { error } = await db().rpc("usura_guardar", { p_tasa: tasa, p_fuente: fuente });
  if (error) throw new Error(error.message);
}

export async function capearLineas(tasa: number): Promise<{ total: number; actualizadas: number }> {
  return ok(await db().rpc("usura_capear", { p_tasa: tasa })) as { total: number; actualizadas: number };
}

export const tasaTexto = (t: number) => `${t.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
