/** Ejecutor de consultas del Asistente IA contra la base real (solo lectura). Requiere la migración 0078. */
import { describe, expect, it } from "vitest";

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function consultar(q: string): Promise<{ ok: boolean; cuerpo: unknown }> {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/asistente_consulta`, {
    method: "POST",
    headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ q }),
  });
  return { ok: r.ok, cuerpo: await r.json() };
}

describe.skipIf(!URL_BASE || !KEY)("consultas del asistente", () => {
  it.each([
    "select count(*) as n from creditos",
    'select pagaduria as "Empresa (pagaduría)", round(sum(saldo), 2) as saldo from creditos where estado_codigo in (2, 3, 4) group by pagaduria order by 2 desc',
    "with m as (select date_trunc('month', fecha)::date as mes, sum(valor) as v from pagos group by 1) select mes, v, lag(v) over (order by mes) as previo from m",
  ])("acepta: %s", async (q) => {
    const r = await consultar(q);
    expect(r.cuerpo).toBeInstanceOf(Array);
    expect(r.ok).toBe(true);
  });

  it("rechaza las funciones que no están en la lista", async () => {
    const r = await consultar("select repeat('a', 3) as x");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.cuerpo)).toMatch(/Función no permitida/);
  });

  it("rechaza las tablas que no son del asistente", async () => {
    expect((await consultar("select count(*) from public.creditos")).ok).toBe(false);
  });
});
