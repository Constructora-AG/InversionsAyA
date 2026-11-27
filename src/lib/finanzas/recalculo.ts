/**
 * Recálculo de un crédito desembolsado.
 * Traducción fiel de CreditosModelo::recalcularCredito() (administrador/modelos/creditos.php).
 *
 * Reconstruye el crédito DESDE EL COMIENZO con los nuevos parámetros: parte del
 * nuevo pagaré (calculado sobre el monto solicitado original), aplica el valor
 * REALMENTE pagado en cada período (reparto con la tasa del período, no por días),
 * y proyecta las cuotas restantes con cuota francesa sobre el saldo reconstruido.
 * Las recargas de corretaje anual se aplican en TODOS los aniversarios (a diferencia
 * de la generación original de la solicitud, ver docs/HALLAZGOS.md).
 *
 * Es una función pura: se usa en el navegador para la vista previa y en el
 * servidor para guardar (la base de datos solo persiste el resultado).
 */
import { calcularCuota, tasaPeriodica, type CobroSeguro } from "./motor";

/** round() de PHP con 2 decimales (mitad lejos de cero). */
export function redondear2(x: number): number {
  const s = Math.sign(x) || 1;
  return (s * Math.round(Math.abs(x) * 100 + 1e-9)) / 100;
}

export interface PagoReal {
  id: number;
  periodo: number;
  /** Valor realmente pagado (pagos.amortizacion_cuota). */
  cuota: number;
}

export interface ParametrosRecalculo {
  montoSolicitado: number;
  /** Tasa efectiva anual en %. */
  interes: number;
  /** Por millón (cobro 0/1) o monto fijo (cobro 2). */
  seguro: number;
  cobroSeguro: CobroSeguro;
  corretaje: number;
  fianza: number;
  corretajeAnual: boolean;
  /** periodicidad != 0 → mensual. */
  mensual: boolean;
  cuotasRestantes: number;
  /** Todos los pagos del crédito, incluido el período 0 del desembolso. */
  pagos: PagoReal[];
}

export interface FilaRecalculo {
  periodo: number;
  interes: number;
  intereses: number;
  capital: number;
  cuota: number;
  saldo: number;
  seguro: number;
}

export interface ActualizacionPago {
  id: number;
  interes: number;
  intereses: number;
  capital: number;
  seguro: number;
  saldo: number;
}

export type ResultadoRecalculo =
  | {
      ok: true;
      tasaPeriodo: number;
      /** Saldo del período 0 (pagaré de apertura). */
      pagareApertura: number;
      /** Filas para tablas_amortizacion SIN el período 0. */
      filas: FilaRecalculo[];
      pagos: ActualizacionPago[];
      saldoReconstruido: number;
      nuevoValorCuota: number;
      nuevoTiempo: number;
      ultimaCuotaPagada: number;
      valorCorretaje: number;
      valorFianza: number;
      valorPagare: number;
    }
  | { ok: false; mensaje: string };

export function recalcularCredito(p: ParametrosRecalculo): ResultadoRecalculo {
  const n = Math.trunc(p.cuotasRestantes);
  if (!(n >= 1)) return { ok: false, mensaje: "Las cuotas restantes deben ser al menos 1" };
  if (!p.pagos.length) return { ok: false, mensaje: "No se encontraron pagos para este crédito" };

  const pagosCuota = p.pagos.filter((x) => x.periodo > 0).sort((a, b) => a.periodo - b.periodo);
  const ultimaCuota = pagosCuota.length ? pagosCuota[pagosCuota.length - 1].periodo : 0;

  const tasa = tasaPeriodica(p.interes / 100, p.mensual);
  const monto = p.montoSolicitado;
  const tiempoTotal = ultimaCuota + n;
  const corretajeV = (monto * p.corretaje) / 100;

  let seguroTasa = 0;
  let pagare: number;
  let totalSeguro = 0;
  switch (p.cobroSeguro) {
    case 0:
      seguroTasa = p.seguro / 1_000_000;
      pagare = (monto + corretajeV) / (1 - p.fianza / 100);
      break;
    case 1: {
      const seguroTotal = (p.seguro / 1_000_000) * tiempoTotal;
      pagare = (monto + corretajeV) / (1 - p.fianza / 100 - seguroTotal);
      totalSeguro = seguroTotal * pagare;
      break;
    }
    case 2:
      pagare = (monto + corretajeV + p.seguro) / (1 - p.fianza / 100);
      totalSeguro = p.seguro;
      break;
    default:
      pagare = monto + corretajeV;
  }
  const seguroCuota = p.mensual ? seguroTasa : seguroTasa / 2;

  let fianzaV = pagare - monto - corretajeV;
  if (p.cobroSeguro === 2) fianzaV -= totalSeguro;

  const filas: FilaRecalculo[] = [];
  const pagos: ActualizacionPago[] = [];
  let saldo = pagare;
  let recargas = 0;
  const esAniversario = (per: number) => (p.mensual ? per % 12 === 0 : per % 24 === 0);

  for (const pg of pagosCuota) {
    if (p.corretajeAnual && esAniversario(pg.periodo)) {
      const ca = (saldo * p.corretaje) / 100;
      recargas += ca;
      saldo += ca;
    }
    const intereses = saldo * tasa;
    const seguro = saldo * seguroTasa;
    const cuota = pg.cuota;
    const capital = cuota - intereses - seguro;
    saldo -= capital;
    const saldoReg = saldo > 0 ? saldo : 0;
    filas.push({
      periodo: pg.periodo, interes: tasa, intereses: redondear2(intereses), capital: redondear2(capital),
      cuota: redondear2(cuota), saldo: redondear2(saldoReg), seguro: redondear2(seguro),
    });
    pagos.push({ id: pg.id, interes: tasa, intereses: redondear2(intereses), capital: redondear2(capital), seguro: redondear2(seguro), saldo: redondear2(saldoReg) });
  }

  if (saldo <= 0) {
    return {
      ok: false,
      mensaje: `Con estos parámetros el crédito ya quedaría cubierto por los pagos realizados (saldo $${Math.round(saldo).toLocaleString("es-CO")}). No se puede guardar.`,
    };
  }

  const saldoReconstruido = saldo;
  const nuevoValorCuota = calcularCuota(saldoReconstruido, tasa, n, seguroCuota, p.cobroSeguro);

  let saldoLoop = saldoReconstruido;
  let cuotaPrev = 0;
  for (let i = 1; i <= n; i++) {
    const abs = ultimaCuota + i;
    if (p.corretajeAnual && esAniversario(abs)) {
      const ca = (saldoLoop * p.corretaje) / 100;
      recargas += ca;
      saldoLoop += ca;
    }
    const intereses = saldoLoop * tasa;
    const seguro = saldoLoop * seguroTasa;
    const cuota = saldoLoop < cuotaPrev ? saldoLoop + intereses + seguro : calcularCuota(saldoLoop, tasa, n - i + 1, seguroCuota, p.cobroSeguro);
    cuotaPrev = cuota;
    const capital = cuota - intereses - seguro;
    saldoLoop -= capital;
    const saldoReg = saldoLoop > 0 ? saldoLoop : 0;
    filas.push({
      periodo: abs, interes: tasa, intereses: redondear2(intereses), capital: redondear2(capital),
      cuota: redondear2(cuota), saldo: redondear2(saldoReg), seguro: redondear2(seguro),
    });
    if (saldoLoop <= 0) break;
  }

  return {
    ok: true,
    tasaPeriodo: tasa,
    pagareApertura: redondear2(pagare),
    filas,
    pagos,
    saldoReconstruido,
    nuevoValorCuota: redondear2(nuevoValorCuota),
    nuevoTiempo: tiempoTotal,
    ultimaCuotaPagada: ultimaCuota,
    valorCorretaje: redondear2(corretajeV + recargas),
    valorFianza: redondear2(fianzaV),
    valorPagare: redondear2(pagare + recargas),
  };
}
