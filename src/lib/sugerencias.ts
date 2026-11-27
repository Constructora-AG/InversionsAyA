"use server";

import { usuarioActual } from "@/lib/auth/usuario";
import { db } from "@/lib/db";

export interface SugerenciaCliente {
  tipo: string;
  id: string;
  nombre: string;
  pagaduria: string;
  con_credito: number;
  moroso: number;
  retirado: number;
}

/**
 * Autocompletado de clientes mientras se escribe: por número de identificación
 * (empieza por…) o por nombre (contiene…). Máximo 8 resultados.
 */
export async function sugerirClientes(texto: string): Promise<SugerenciaCliente[]> {
  const u = await usuarioActual();
  if (!u || !(u.puede("cliente_ver") || u.puede("solicitud_nuevo"))) return [];

  const q = texto.trim().replace(/[,()*%\\]/g, " ").slice(0, 60);
  if (q.length < 2) return [];

  let consulta = db()
    .from("v_clientes")
    .select("tipo, id, nombre, pagaduria, con_credito, moroso, retirado")
    .limit(8);

  if (/^\d+$/.test(q)) {
    consulta = consulta.ilike("id", `${q}%`).order("id");
  } else {
    // Todas las palabras deben aparecer en el nombre, en cualquier orden.
    for (const palabra of q.split(/\s+/).filter(Boolean).slice(0, 4)) {
      consulta = consulta.ilike("nombre", `%${palabra}%`);
    }
    consulta = consulta.order("nombre");
  }

  const { data } = await consulta;
  return (data ?? []) as SugerenciaCliente[];
}
