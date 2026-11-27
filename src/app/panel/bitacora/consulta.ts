import "server-only";
import { db } from "@/lib/db";

export interface FiltrosBitacora { usuario?: string; modulo?: string; desde?: string; hasta?: string }
export interface FilaLog { id: number; usuario: string; modulo: string; accion: string; extra: string; fecha: string }

const esFecha = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function leerFiltros(sp: Record<string, string | undefined>): FiltrosBitacora {
  return {
    usuario: sp.usuario?.trim() || undefined,
    modulo: sp.modulo?.trim() || undefined,
    desde: esFecha(sp.desde) ? sp.desde : undefined,
    hasta: esFecha(sp.hasta) ? sp.hasta : undefined,
  };
}

/** Consulta de la bitácora. Las fechas del filtro son días de Colombia; en BD la hora es UTC. */
export function consultaBitacora(f: FiltrosBitacora, conConteo = false) {
  let q = db().from("log").select("id, usuario, modulo, accion, extra, fecha", conConteo ? { count: "exact" } : undefined);
  if (f.usuario) q = q.eq("usuario", f.usuario);
  if (f.modulo) q = q.eq("modulo", f.modulo);
  if (f.desde) q = q.gte("fecha", `${f.desde} 05:00:00`);
  if (f.hasta) {
    const d = new Date(`${f.hasta}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    q = q.lt("fecha", `${d.toISOString().slice(0, 10)} 05:00:00`);
  }
  return q.order("fecha", { ascending: false }).order("id", { ascending: false });
}
