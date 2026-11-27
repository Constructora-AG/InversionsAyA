import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente de base de datos SOLO para el servidor.
 * Usa la llave service_role: nunca debe llegar al navegador. Todas las tablas
 * tienen RLS activo sin políticas, así que la llave pública no lee nada.
 */
let cliente: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (cliente) return cliente;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
  cliente = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  return cliente;
}

/**
 * Lanza un error legible si la consulta falló; si no, devuelve los datos.
 * El cliente no tiene esquema tipado: cada llamada declara la forma con `as`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ok<T = any>(r: { data: unknown; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
