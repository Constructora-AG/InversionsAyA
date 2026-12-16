import "server-only";
import { db, ok } from "@/lib/db";
import { todas } from "@/lib/documentos/datos";
import { sumarDias } from "@/lib/finanzas/proyeccion";
import { buscarPagoIgual, coincidenciasOtraFecha, DIAS_SOSPECHA, type FilaDeArchivo, type PagoRegistrado } from "./pagos-iguales";

/**
 * Busca en la base un pago igual (ver pagos-iguales.ts). Debe llamarse DESPUÉS de leer el último
 * pago del crédito: si otro usuario registra uno entre esta consulta y registrar_pago, la función
 * SQL lo rechaza porque el período ya cambió; si lo registró antes, lo encuentra esta consulta.
 */
export async function pagoIgualRegistrado(credito: number, fecha: string, valor: number): Promise<PagoRegistrado | null> {
  const filas = ok(
    await db().from("pagos").select("periodo, fecha, amortizacion_cuota").eq("credito", credito).eq("fecha", fecha).gt("periodo", 0),
  ) as { periodo: number; fecha: string; amortizacion_cuota: number }[];
  return buscarPagoIgual(filas.map((f) => ({ periodo: f.periodo, fecha: f.fecha, valor: Number(f.amortizacion_cuota) })), fecha, valor);
}

/** Filas del archivo que parecen ya importadas con otra fecha (ver coincidenciasOtraFecha). */
export async function importadasConOtraFecha(filas: FilaDeArchivo[], fecha: string) {
  const creditos = [...new Set(filas.map((f) => f.credito))];
  const pagos: (PagoRegistrado & { credito: number })[] = [];
  // Por grupos, para no pasar el largo máximo de la URL.
  for (let i = 0; i < creditos.length; i += 200) {
    const lote = await todas<{ credito: number; periodo: number; fecha: string; amortizacion_cuota: number }>((a, b) =>
      db().from("pagos").select("credito, periodo, fecha, amortizacion_cuota").in("credito", creditos.slice(i, i + 200)).gt("periodo", 0)
        .gte("fecha", sumarDias(fecha, -DIAS_SOSPECHA)).lte("fecha", sumarDias(fecha, DIAS_SOSPECHA)).order("id").range(a, b),
    );
    pagos.push(...lote.map((p) => ({ credito: p.credito, periodo: p.periodo, fecha: p.fecha, valor: Number(p.amortizacion_cuota) })));
  }
  return coincidenciasOtraFecha(filas, pagos, fecha);
}
