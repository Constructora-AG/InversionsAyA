import "server-only";
import { db, ok } from "@/lib/db";

/** Tasa de usura vigente (% EA) o null si no está registrada. */
export async function usuraVigente(): Promise<number | null> {
  const r = ok(await db().from("tasa_usura").select("tasa").limit(1).maybeSingle()) as { tasa: number } | null;
  return r && Number(r.tasa) > 0 ? Number(r.tasa) : null;
}
