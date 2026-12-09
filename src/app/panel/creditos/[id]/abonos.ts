import "server-only";
import { db, ok } from "@/lib/db";

/**
 * Abonos extraordinarios de un crédito.
 *
 * Mientras la tabla `pagos` no tenga una columna para distinguirlos, cada abono se guarda como
 * un pago más (ocupa un número interno de período) y la marca queda en la bitácora:
 * modulo = "Pagos", accion = "Abono extraordinario en el crédito N: pago #ID", extra = ID del pago.
 * En pantalla el abono NO lleva número de cuota y las cuotas se numeran sin contarlo.
 */
export const MARCA_ABONO = "Abono extraordinario";

export const accionAbono = (credito: number, idPago: number) => `${MARCA_ABONO} en el crédito ${credito}: pago #${idPago}`;

/** Ids de los pagos del crédito que son abonos extraordinarios. */
export async function idsAbonos(credito: number): Promise<Set<number>> {
  const filas = ok(
    await db().from("log").select("extra").eq("modulo", "Pagos").like("accion", `${MARCA_ABONO} en el crédito ${credito}:%`),
  ) as { extra: string }[];
  return new Set(filas.map((f) => Number(f.extra)).filter(Number.isFinite));
}

/**
 * Número de cuota visible de cada pago: el período interno menos los abonos anteriores.
 * Los abonos devuelven null (no tienen número de cuota).
 */
export function numerarCuotas<T extends { id: number; periodo: number }>(pagos: T[], abonos: Set<number>): Map<number, number | null> {
  const numeros = new Map<number, number | null>();
  let previos = 0;
  for (const p of [...pagos].sort((a, b) => a.periodo - b.periodo)) {
    if (abonos.has(p.id)) {
      numeros.set(p.id, null);
      previos++;
    } else {
      numeros.set(p.id, p.periodo - previos);
    }
  }
  return numeros;
}
