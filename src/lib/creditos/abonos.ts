/**
 * Abonos extraordinarios de un crédito.
 *
 * Un abono es un pago adicional a capital: queda en `pagos` con `extraordinario = true` (migración
 * 0072) y ocupa un período INTERNO (pagos.periodo es el orden de los pagos y no tiene huecos), pero
 * NO es una cuota: no lleva número de cuota y no cuenta en cuotas pagadas, plazo ni cuotas vencidas.
 *
 *  - Número de cuota real de un pago = su período − abonos anteriores (null en un abono).
 *    En SQL: numero_cuota(credito, periodo, extraordinario) y la columna numero_cuota de v_pagos.
 *  - Cuotas pagadas = período del último pago − abonos.
 *  - Plazo en cuotas = solicitudes.tiempo_meses − abonos (tras un abono, tiempo_meses = período del
 *    abono + cuotas restantes). En SQL: v_creditos.abonos_extraordinarios.
 */

/** Número de cuota visible de cada pago (por id). Los abonos devuelven null. */
export function numerarCuotas<T extends { id: number; periodo: number; extraordinario?: boolean | null }>(pagos: T[]): Map<number, number | null> {
  const numeros = new Map<number, number | null>();
  let previos = 0;
  for (const p of [...pagos].sort((a, b) => a.periodo - b.periodo)) {
    if (p.extraordinario) {
      numeros.set(p.id, null);
      previos++;
    } else {
      numeros.set(p.id, p.periodo - previos);
    }
  }
  return numeros;
}

/** Cuotas (sin abonos) a partir de un número interno de período y los abonos que lleva el crédito. */
export function sinAbonos(periodo: number | null | undefined, abonos: number | null | undefined): number {
  return Math.max(0, Number(periodo ?? 0) - Number(abonos ?? 0));
}
