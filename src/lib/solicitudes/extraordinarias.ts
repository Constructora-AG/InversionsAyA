import "server-only";
import { db, ok } from "@/lib/db";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { planConExtraordinariasPactadas, type CuotaExtraordinaria, type ResultadoSimulacion } from "@/lib/finanzas/extraordinarias";

/**
 * Cuotas extraordinarias PACTADAS en una solicitud guardada (tabla solicitudes_extraordinarias,
 * migración 0072). La cuota del plan guardado ya se calculó descontándolas (igual en todo el plazo);
 * cuando se recibe cada una se registra en el crédito como abono extraordinario y se mantienen
 * la cuota y el plazo.
 */
export async function cargarPactadas(solicitud: number): Promise<CuotaExtraordinaria[]> {
  const filas = ok(
    await db().from("solicitudes_extraordinarias").select("fecha, valor").eq("solicitud", solicitud).order("fecha"),
  ) as { fecha: string; valor: number }[];
  return filas.map((f) => ({ fecha: f.fecha, valor: Number(f.valor) }));
}

/** Condiciones de la solicitud tal como están guardadas (incluidas las modificaciones antes de aprobar). */
export interface CondicionesSolicitud {
  monto_solicitado: number; tiempo_meses: number; interes: number; corretaje: number; fianza: number; seguro: number;
  cobro_seguro: number; periodicidad: number; primera_cuota: string | null;
}

/** Plan con las extraordinarias pactadas (cuota reducida), con las condiciones actuales de la solicitud. */
export function simularPactadas(s: CondicionesSolicitud, corretajeAnual: boolean, pactadas: CuotaExtraordinaria[]): ResultadoSimulacion {
  return planConExtraordinariasPactadas(
    {
      monto: Number(s.monto_solicitado), plazo: Number(s.tiempo_meses), interesEA: Number(s.interes), corretaje: Number(s.corretaje),
      fianza: Number(s.fianza), seguro: Number(s.seguro), cobroSeguro: Number(s.cobro_seguro) as CobroSeguro,
      mensual: Number(s.periodicidad) !== 0, corretajeAnual,
    },
    s.primera_cuota ?? "",
    pactadas,
  );
}
