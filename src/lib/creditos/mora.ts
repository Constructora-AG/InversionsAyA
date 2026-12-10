/**
 * Plazo de mora.
 *
 * Política de la empresa: un crédito activo con saldo entra en mora cuando pasan MÁS de N días
 * desde su último pago registrado. N es el plazo propio de la pagaduría del crédito
 * (`pagadurias.dias_gracia_mora`, editable en la ficha de la pagaduría; ENSIS SECURITY tiene 60)
 * o, si no tiene, el general según la periodicidad: 15 días quincenal, 31 días mensual. El plazo
 * de la pagaduría manda sobre la periodicidad. Los días de mora se cuentan desde que vence el
 * plazo: con 31 días, el día 32 sin pago es el día 1 de mora.
 *
 * El plazo general también vive en la base de datos en `public.dias_gracia_mora(periodicidad)`
 * (migración 0071); si cambia aquí, debe cambiar allá.
 */
export const DIAS_GRACIA_MORA = { quincenal: 15, mensual: 31 } as const;

/** Plazo general por periodicidad (0 = quincenal). */
export function plazoGeneral(periodicidad: number): number {
  return periodicidad === 0 ? DIAS_GRACIA_MORA.quincenal : DIAS_GRACIA_MORA.mensual;
}

/** Plazo de mora de un crédito: el de su pagaduría si lo tiene, si no el general por periodicidad. */
export function plazoMora(diasPagaduria: number | null | undefined, periodicidad: number): number {
  const d = Number(diasPagaduria);
  return Number.isInteger(d) && d > 0 ? d : plazoGeneral(periodicidad);
}

/** Días de mora (0 si está dentro del plazo) dados los días transcurridos desde el último pago. */
export function diasDeMora(diasSinPago: number, plazo: number): number {
  return Math.max(0, diasSinPago - plazo);
}
