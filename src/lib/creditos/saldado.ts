/**
 * Créditos «Saldados» y saldos residuales.
 *
 * Política de la empresa: lo que queda de $40.000 o menos cuando ya se pagaron TODAS las cuotas del
 * plan es un residuo (centavos de redondeo o pocos pesos) y no es relevante. Esos créditos no se
 * muestran en las vistas normales (pagos, lista de créditos, informes y exportaciones) y se saldan
 * solos. Un saldo bajo con cuotas pendientes NO es un residuo: suele ser la última cuota real, se
 * sigue mostrando y cobrando, y solo una persona puede decidir saldarlo.
 *
 * Estado «Saldado» (7): el crédito se da por pagado y el residuo se condona. Deja de generar
 * intereses y mora (todo el sistema solo considera activos los estados 2, 3 y 4), el cliente
 * puede pedir un nuevo crédito y se puede expedir el paz y salvo. Se aplica:
 *  - automáticamente, al registrar (o importar) el pago que completa el plan y deja un residuo;
 *  - en bloque, a los créditos que ya estaban así (Créditos → «Saldos residuales»);
 *  - manualmente, desde la ficha, a cualquier saldo activo de $40.000 o menos.
 * Se puede reabrir: vuelve al estado que tenía, guardado en la bitácora.
 *
 * Sin cambios en la estructura de la base: el estado se escribe en `creditos.estado` y la
 * trazabilidad queda en la bitácora.
 */
export const SALDO_RESIDUAL_MAXIMO = 40_000;
export const ESTADO_SALDADO = 7;
export const ESTADOS_ACTIVOS = [2, 3, 4] as const;

const esActivo = (estado: number) => (ESTADOS_ACTIVOS as readonly number[]).includes(estado);

/** Crédito activo con saldo mayor a 0 y de $40.000 o menos: se puede saldar a mano. */
export function saldoBajo(estado: number, saldo: number | null | undefined): boolean {
  const s = Number(saldo ?? 0);
  return esActivo(estado) && s > 0 && s <= SALDO_RESIDUAL_MAXIMO;
}

/**
 * Residuo: saldo bajo y todas las cuotas del plan ya pagadas. Se oculta y se salda solo.
 * `periodoUltimoPago` y `tiempoMeses` son números internos (los abonos extraordinarios ocupan uno
 * y el plazo recalculado los incluye), así que se comparan directamente.
 */
export function esResidual(estado: number, saldo: number | null | undefined, periodoUltimoPago: number | null | undefined, tiempoMeses: number): boolean {
  return saldoBajo(estado, saldo) && Number(periodoUltimoPago ?? 0) >= Number(tiempoMeses);
}

/** Texto de la bitácora; el estado anterior permite reabrir el crédito tal como estaba. */
export const accionSaldado = (credito: number, estadoAnterior: number, saldo: number, forma: "automático" | "manual") =>
  `Crédito saldado (${forma}) con consecutivo: ${credito}; residuo condonado $${Math.round(saldo).toLocaleString("es-CO")}; estado anterior ${estadoAnterior}`;

/** Estado anterior guardado en la acción de la bitácora («…; estado anterior N»). */
export function estadoAnteriorDe(accion: string | null | undefined): number {
  const m = /estado anterior (\d+)/.exec(accion ?? "");
  const e = m ? Number(m[1]) : 2;
  return esActivo(e) ? e : 2;
}
