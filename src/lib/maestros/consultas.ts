import "server-only";
import { db, ok } from "@/lib/db";

export interface PagaduriaOpcion {
  tipo: string;
  id: string;
  nombre: string;
  activo: number;
}

/** Pagadurías para selects (todas, con su estado). */
export async function pagaduriasOpciones(): Promise<PagaduriaOpcion[]> {
  return ok(await db().from("pagadurias").select("tipo, id, nombre, activo").order("nombre")) as PagaduriaOpcion[];
}

/** "NIT|800129395-1" → { tipo, id } (o null si no tiene el formato). */
export function partirClave(v: string | null | undefined): { tipo: string; id: string } | null {
  if (!v) return null;
  const i = v.indexOf("|");
  if (i <= 0) return null;
  return { tipo: v.slice(0, i), id: v.slice(i + 1) };
}

export const clave = (tipo: string, id: string) => `${tipo}|${id}`;

/** Ruta de edición segura para claves compuestas. */
export const rutaClave = (base: string, tipo: string, id: string) =>
  `${base}/${encodeURIComponent(tipo)}/${encodeURIComponent(id)}`;
