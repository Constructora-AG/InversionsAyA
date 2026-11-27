/**
 * Valida src/lib/finanzas/recalculo.ts contra los créditos que pasaron por
 * "Recalcular" en el sistema PHP (sus pagos quedaron con la tasa del período en
 * lugar de la tasa por días). Reconstruye cada uno con los parámetros guardados
 * y compara el desglose de los pagos reescritos y la tabla de amortización.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm vitest run tests/recalculo-bd.test.ts
 */
import { describe, expect, it } from "vitest";
import { recalcularCredito } from "../src/lib/finanzas/recalculo";
import { tasaPeriodica, type CobroSeguro } from "../src/lib/finanzas/motor";

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function get<T>(ruta: string): Promise<T> {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, { headers: { apikey: KEY!, Authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`${ruta}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}
const n = (v: unknown) => Number(v);
const cerca = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= tol;

interface Pago { id: number; periodo: number; amortizacion_cuota: string; interes: string; intereses: string; capital: string; seguro: string; saldo: string }

describe.skipIf(!URL_BASE || !KEY)("recálculo vs. créditos recalculados en producción", () => {
  it("reproduce el desglose y la tabla del crédito #59", async () => {
    const credito = 59;
    const [c] = await get<{ solicitud: number; solicitudes: Record<string, string | number> & { lineas_creditos: { corretaje_anual: number } } }[]>(
      `creditos?consecutivo=eq.${credito}&select=solicitud,solicitudes(monto_solicitado,interes,seguro,cobro_seguro,corretaje,fianza,periodicidad,tiempo_meses,valor_cuota,valor_pagare,valor_corretaje,valor_fianza,lineas_creditos(corretaje_anual))`,
    );
    const s = c.solicitudes;
    const pagos = await get<Pago[]>(`pagos?credito=eq.${credito}&select=id,periodo,amortizacion_cuota,interes,intereses,capital,seguro,saldo&order=periodo`);
    const tabla = await get<{ periodo: number; intereses: string; capital: string; amortizacion_cuota: string; saldo: string; seguro: string }[]>(
      `tablas_amortizacion?credito=eq.${credito}&select=periodo,intereses,capital,amortizacion_cuota,saldo,seguro&order=periodo`,
    );

    const mensual = n(s.periodicidad) !== 0;
    const tp = tasaPeriodica(n(s.interes) / 100, mensual);
    // Pagos reescritos por el recálculo: prefijo con la tasa del período.
    let k = 0;
    for (const p of pagos) if (p.periodo > 0) { if (Math.abs(n(p.interes) - tp) < 1e-7) k = p.periodo; else break; }
    expect(k).toBeGreaterThan(0);

    const r = recalcularCredito({
      montoSolicitado: n(s.monto_solicitado), interes: n(s.interes), seguro: n(s.seguro), cobroSeguro: n(s.cobro_seguro) as CobroSeguro,
      corretaje: n(s.corretaje), fianza: n(s.fianza), corretajeAnual: s.lineas_creditos.corretaje_anual === 1, mensual,
      cuotasRestantes: n(s.tiempo_meses) - k,
      pagos: pagos.filter((p) => p.periodo <= k).map((p) => ({ id: p.id, periodo: p.periodo, cuota: n(p.amortizacion_cuota) })),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    // Encabezado de la solicitud
    expect(cerca(r.nuevoValorCuota, n(s.valor_cuota))).toBe(true);
    expect(cerca(r.valorPagare, n(s.valor_pagare))).toBe(true);
    expect(cerca(r.valorCorretaje, n(s.valor_corretaje))).toBe(true);
    expect(cerca(r.valorFianza, n(s.valor_fianza))).toBe(true);
    expect(cerca(r.pagareApertura, n(pagos[0].saldo))).toBe(true);

    // Pagos reescritos
    for (const u of r.pagos) {
      const g = pagos.find((p) => p.id === u.id)!;
      expect([u.id, cerca(u.intereses, n(g.intereses)), cerca(u.capital, n(g.capital)), cerca(u.saldo, n(g.saldo)), cerca(u.seguro, n(g.seguro))]).toEqual([u.id, true, true, true, true]);
    }

    // Tabla de amortización completa (sin período 0)
    const guardada = tabla.filter((t) => t.periodo > 0);
    expect(r.filas.length).toBe(guardada.length);
    let iguales = 0;
    r.filas.forEach((f, i) => {
      const g = guardada[i];
      if (f.periodo === g.periodo && cerca(f.saldo, n(g.saldo)) && cerca(f.cuota, n(g.amortizacion_cuota)) && cerca(f.intereses, n(g.intereses)) && cerca(f.capital, n(g.capital))) iguales++;
    });
    console.log(`\nRECÁLCULO #${credito}: ${k} pagos reescritos idénticos; tabla ${iguales}/${guardada.length} filas idénticas`);
    expect(iguales).toBe(guardada.length);
  }, 60_000);
});
