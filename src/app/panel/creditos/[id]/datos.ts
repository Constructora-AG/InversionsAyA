import "server-only";
import { db, ok } from "@/lib/db";
import type { CobroSeguro } from "@/lib/finanzas/motor";

export interface DatosRecalculo {
  estado: number;
  montoSolicitado: number;
  interes: number;
  seguro: number;
  cobroSeguro: CobroSeguro;
  mensual: boolean;
  corretaje: number;
  fianza: number;
  corretajeAnual: boolean;
  tiempoMeses: number;
  valorCuota: number;
  ultimaCuota: number;
  cuotasRestantes: number;
  saldoActual: number;
  pagos: { id: number; periodo: number; cuota: number }[];
}

/** Datos para el recálculo (CreditosModelo::obtenerDatosRecalculo). */
export async function datosRecalculo(credito: number): Promise<DatosRecalculo | null> {
  const c = ok(
    await db()
      .from("creditos")
      .select("consecutivo, estado, solicitudes(monto_solicitado, interes, seguro, cobro_seguro, periodicidad, tiempo_meses, corretaje, fianza, valor_cuota, valor_pagare, lineas_creditos(corretaje_anual))")
      .eq("consecutivo", credito)
      .maybeSingle(),
  ) as {
    estado: number;
    solicitudes: { monto_solicitado: number; interes: number; seguro: number; cobro_seguro: number; periodicidad: number; tiempo_meses: number; corretaje: number; fianza: number; valor_cuota: number; valor_pagare: number; lineas_creditos: { corretaje_anual: number } | null };
  } | null;
  if (!c) return null;
  const pagos = ok(
    await db().from("pagos").select("id, periodo, amortizacion_cuota, saldo").eq("credito", credito).order("periodo"),
  ) as { id: number; periodo: number; amortizacion_cuota: number; saldo: number }[];
  const s = c.solicitudes;
  const ultimo = pagos.at(-1);
  const ultima = ultimo?.periodo ?? 0;
  return {
    estado: c.estado,
    montoSolicitado: Number(s.monto_solicitado),
    interes: Number(s.interes),
    seguro: Number(s.seguro),
    cobroSeguro: Number(s.cobro_seguro) as CobroSeguro,
    mensual: Number(s.periodicidad) !== 0,
    corretaje: Number(s.corretaje),
    fianza: Number(s.fianza),
    corretajeAnual: Number(s.lineas_creditos?.corretaje_anual) === 1,
    tiempoMeses: Number(s.tiempo_meses),
    valorCuota: Number(s.valor_cuota),
    ultimaCuota: ultima,
    cuotasRestantes: Math.max(1, Number(s.tiempo_meses) - ultima),
    saldoActual: ultimo ? Number(ultimo.saldo) : Number(s.valor_pagare),
    pagos: pagos.map((p) => ({ id: p.id, periodo: p.periodo, cuota: Number(p.amortizacion_cuota) })),
  };
}
