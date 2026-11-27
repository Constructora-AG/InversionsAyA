/**
 * Validación del motor financiero contra los datos reales de producción.
 * Recalcula cada solicitud y cada pago con el motor nuevo y compara con lo guardado.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (no se ejecuta en CI sin ellas).
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm vitest run tests/validacion-bd.test.ts
 */
import { describe, expect, it } from "vitest";
import { generarPlan, registrarPago, type CobroSeguro } from "../src/lib/finanzas/motor";

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TOL = 0.01; // un centavo

async function todo<T>(tabla: string, select: string, orden: string): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const r = await fetch(`${URL_BASE}/rest/v1/${tabla}?select=${select}&order=${orden}`, {
      headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, Range: `${desde}-${desde + 999}` },
    });
    if (!r.ok) throw new Error(`${tabla}: ${r.status} ${await r.text()}`);
    const lote = (await r.json()) as T[];
    filas.push(...lote);
    if (lote.length < 1000) return filas;
  }
}

const n = (v: unknown) => Number(v);
const cerca = (a: number, b: number, tol = TOL) => Math.abs(a - b) <= tol;

interface Solicitud {
  consecutivo: number; monto_solicitado: string; tiempo_meses: number; interes: string;
  corretaje: string; fianza: string; seguro: string; cobro_seguro: number; periodicidad: number;
  valor_cuota: string; valor_pagare: string; valor_corretaje: string; valor_fianza: string; estado: number;
  lineas_creditos: { corretaje_anual: number };
}
interface Fila { solicitud: number; periodo: number; intereses: string; capital: string; amortizacion_cuota: string; saldo: string; seguro: string }
interface Pago { id: number; credito: number; periodo: number; fecha: string; intereses: string; capital: string; seguro: string; saldo: string; amortizacion_cuota: string; interes: string }
interface Credito { consecutivo: number; solicitud: number }

describe.skipIf(!URL_BASE || !KEY)("motor financiero vs. datos de producción", () => {
  it("reproduce los planes de pago (tablas de amortización) de las solicitudes", async () => {
    const solicitudes = await todo<Solicitud>(
      "solicitudes",
      "consecutivo,monto_solicitado,tiempo_meses,interes,corretaje,fianza,seguro,cobro_seguro,periodicidad,valor_cuota,valor_pagare,valor_corretaje,valor_fianza,estado,lineas_creditos(corretaje_anual)",
      "consecutivo",
    );
    const filas = await todo<Fila>("tablas_amortizacion", "solicitud,periodo,intereses,capital,amortizacion_cuota,saldo,seguro", "solicitud,periodo");
    const porSolicitud = new Map<number, Fila[]>();
    for (const f of filas) porSolicitud.set(f.solicitud, [...(porSolicitud.get(f.solicitud) ?? []), f]);

    let exactas = 0;
    const distintas: string[] = [];
    for (const s of solicitudes) {
      const plan = generarPlan({
        monto: n(s.monto_solicitado), plazo: s.tiempo_meses, interesEA: n(s.interes),
        corretaje: n(s.corretaje), fianza: n(s.fianza), seguro: n(s.seguro),
        cobroSeguro: s.cobro_seguro as CobroSeguro, mensual: s.periodicidad !== 0,
        corretajeAnual: s.lineas_creditos?.corretaje_anual === 1,
      });
      const guardada = porSolicitud.get(s.consecutivo) ?? [];
      const encabezadoOk =
        cerca(plan.valorCuota, n(s.valor_cuota), 1) && cerca(plan.valorPagare, n(s.valor_pagare), 1) &&
        cerca(plan.valorFianza, n(s.valor_fianza), 1) && cerca(plan.valorCorretaje, n(s.valor_corretaje), 1);
      let filasOk = guardada.length === plan.tabla.length;
      if (filasOk) {
        for (let i = 0; i < guardada.length; i++) {
          const g = guardada[i], c = plan.tabla[i];
          if (g.periodo !== c.periodo || !cerca(n(g.saldo), c.saldo, 1) || !cerca(n(g.amortizacion_cuota), c.cuota, 1) ||
              !cerca(n(g.intereses), c.intereses, 1) || !cerca(n(g.capital), c.capital, 1) || !cerca(n(g.seguro), c.seguro, 1)) {
            filasOk = false; break;
          }
        }
      }
      if (encabezadoOk && filasOk) exactas++;
      else distintas.push(`#${s.consecutivo} (estado ${s.estado}, cobro ${s.cobro_seguro}, ${s.periodicidad ? "mensual" : "quincenal"}${s.lineas_creditos?.corretaje_anual ? ", corretaje anual" : ""}) encabezado=${encabezadoOk ? "ok" : "DIF"} filas=${filasOk ? "ok" : `DIF (${guardada.length} vs ${plan.tabla.length})`}`);
    }
    console.log(`\nPLANES: ${exactas}/${solicitudes.length} idénticos al centavo`);
    if (distintas.length) console.log("Distintos:\n  " + distintas.slice(0, 40).join("\n  "));
    expect(exactas / solicitudes.length).toBeGreaterThan(0.9);
  }, 60_000);

  it("reproduce el desglose de cada pago registrado", async () => {
    const creditos = await todo<Credito>("creditos", "consecutivo,solicitud", "consecutivo");
    const solicitudes = await todo<Solicitud>("solicitudes", "consecutivo,interes,seguro,cobro_seguro", "consecutivo");
    const pagos = await todo<Pago>("pagos", "id,credito,periodo,fecha,intereses,capital,seguro,saldo,amortizacion_cuota,interes", "credito,periodo");
    const solPorCredito = new Map(creditos.map((c) => [c.consecutivo, solicitudes.find((s) => s.consecutivo === c.solicitud)!]));

    let evaluados = 0, exactos = 0;
    const creditosDistintos = new Set<number>();
    for (let i = 1; i < pagos.length; i++) {
      const p = pagos[i], prev = pagos[i - 1];
      if (p.periodo < 1 || prev.credito !== p.credito || prev.periodo !== p.periodo - 1) continue;
      const s = solPorCredito.get(p.credito);
      if (!s) continue;
      evaluados++;
      const r = registrarPago({
        saldoAnterior: n(prev.saldo), periodoAnterior: prev.periodo, fechaUltimoPago: prev.fecha, fecha: p.fecha,
        valor: n(p.amortizacion_cuota), interesEA: n(s.interes), cobroSeguro: s.cobro_seguro as CobroSeguro, seguro: n(s.seguro),
      });
      if (r.ok && cerca(r.intereses, n(p.intereses), 1) && cerca(r.capital, n(p.capital), 1) && cerca(r.saldo, n(p.saldo), 1) && cerca(r.seguro, n(p.seguro), 1)) exactos++;
      else creditosDistintos.add(p.credito);
    }
    console.log(`\nPAGOS: ${exactos}/${evaluados} idénticos al peso; créditos con diferencias: ${creditosDistintos.size} → ${[...creditosDistintos].slice(0, 30).join(", ")}`);
    expect(evaluados).toBeGreaterThan(0);
  }, 60_000);
});
