/**
 * Proyección de cuotas futuras de un crédito y cálculos de cartera a una fecha.
 * Traducción de vistas/creditos.php: calcularProyeccionCuotas(),
 * siguienteFechaPagoProyeccion() y exportarExcelCarteraTodos().
 */
import { diasEntre, tasaParaDias, type CobroSeguro } from "./motor";
import { diasDeMora, plazoMora } from "@/lib/creditos/mora";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (a: number, m: number, d: number) => `${a}-${pad(m)}-${pad(d)}`;
const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

/** Siguiente fecha de pago: quincenal alterna día 15 y último del mes; mensual, último día del mes siguiente. */
export function siguienteFechaPago(fecha: string, mensual: boolean): string {
  const a = +fecha.slice(0, 4), m = +fecha.slice(5, 7), d = +fecha.slice(8, 10);
  const sig = m === 12 ? { a: a + 1, m: 1 } : { a, m: m + 1 };
  if (!mensual) {
    if (d < 15) return iso(a, m, 15);
    if (d === 15) return iso(a, m, ultimoDia(a, m));
    return iso(sig.a, sig.m, 15);
  }
  return iso(sig.a, sig.m, ultimoDia(sig.a, sig.m));
}

/** Suma días a una fecha ISO. */
export function sumarDias(fecha: string, dias: number): string {
  const t = Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)) + dias * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export interface FilaProyeccion {
  periodo: number;
  fecha: string;
  interes: number;
  intereses: number;
  seguro: number;
  capital: number;
  cuota: number;
  saldo: number;
}

/** Cuotas futuras desde el último pago, con la cuota pactada y la tasa del período (máx. 600 iteraciones). */
export function proyectarCuotas(p: {
  saldo: number;
  fechaUltimoPago: string;
  interesEA: number;
  seguro: number;
  cobroSeguro: CobroSeguro;
  valorCuota: number;
  mensual: boolean;
  ultimoPeriodo: number;
}): FilaProyeccion[] {
  const filas: FilaProyeccion[] = [];
  let saldo = p.saldo;
  const tasa = p.mensual ? Math.pow(1 + p.interesEA / 100, 1 / 12) - 1 : Math.pow(1 + p.interesEA / 100, 1 / 24) - 1;
  const seguroTasa = p.cobroSeguro === 0 ? p.seguro / 1_000_000 : 0;
  let fecha = p.fechaUltimoPago.slice(0, 10);
  let periodo = p.ultimoPeriodo + 1;
  for (let i = 0; i < 600 && saldo > 0.5; i++) {
    fecha = siguienteFechaPago(fecha, p.mensual);
    const intereses = saldo * tasa;
    const seguro = saldo * seguroTasa;
    const cuota = Math.min(p.valorCuota, Math.ceil(saldo + intereses + seguro));
    const capital = Math.max(0, cuota - intereses - seguro);
    const nuevo = Math.max(0, saldo - capital);
    filas.push({
      periodo, fecha, interes: tasa,
      intereses: Math.round(intereses), seguro: Math.round(seguro), capital: Math.round(capital),
      cuota: Math.round(cuota), saldo: Math.round(nuevo),
    });
    saldo = nuevo;
    periodo++;
  }
  return filas;
}

/**
 * Valor para cancelar el crédito en una fecha (liquidación / próxima cuota):
 * saldo + intereses por días + seguro por millón (solo cobro 0), redondeado hacia arriba.
 * Réplica de CreditosModelo::obtenerParaPagos().
 */
export function valorParaCancelar(p: { saldo: number; fechaUltimoPago: string; fecha: string; interesEA: number; cobroSeguro: CobroSeguro; seguro: number }): number {
  const dias = diasEntre(p.fechaUltimoPago, p.fecha);
  const i = tasaParaDias(p.interesEA / 100, dias);
  const seg = p.cobroSeguro === 0 ? p.seguro : 0;
  return Math.ceil(p.saldo + p.saldo * i + (p.saldo * seg) / 1_000_000);
}

/**
 * Valor que se propone al registrar un pago: la cuota del crédito o, si es menor, lo que falta para
 * cancelarlo en esa fecha CON sus intereses. Comparar la cuota solo con el saldo de capital dejaba la
 * última cuota sin intereses, y ese faltante se condonaba como residuo.
 */
export function valorSugerido(p: Parameters<typeof valorParaCancelar>[0] & { valorCuota: number }): number {
  return Math.min(Math.round(p.valorCuota), valorParaCancelar(p));
}

export interface FilaCarteraEntrada {
  fechaDesembolso: string;
  mensual: boolean;
  /** Plazo de mora de la pagaduría del crédito; vacío = plazo general por periodicidad. */
  diasGraciaMora?: number | null;
  /** Pagos ordenados por período, incluido el 0. Los abonos extraordinarios no son cuotas. */
  pagos: { periodo: number; fecha: string; saldo: number; extraordinario?: boolean | null }[];
  /** Tabla de amortización del crédito. */
  tabla: { periodo: number; capital: number }[];
}

export interface FilaCartera {
  primeraCuota: string;
  saldo: number;
  periodoActual: number;
  cuotasVencidas: number;
  diasMora: number;
  porPagar: number;
  corriente: number;
  d30: number;
  d60: number;
  d90: number;
  d90mas: number;
}

/** Cartera por edades a una fecha de corte. Réplica de exportarExcelCarteraTodos(). */
export function carteraAFecha(c: FilaCarteraEntrada, fechaCorte: string): FilaCartera {
  const dias = c.mensual ? 30 : 15;
  let periodoActual = Math.floor(diasEntre(c.fechaDesembolso, fechaCorte) / dias);
  if (periodoActual < 1) periodoActual = 1;
  const ultimo = c.pagos[c.pagos.length - 1];
  const ultimoPeriodoPagado = ultimo?.periodo ?? 0;
  let saldo = c.pagos[0]?.saldo ?? 0;
  let ultimaCuota = c.fechaDesembolso;
  let primeraCuota: string;
  if (c.pagos.length > 1) {
    primeraCuota = ultimo.fecha;
    ultimaCuota = ultimo.fecha;
    saldo = ultimo.saldo;
  } else {
    primeraCuota = sumarDias(c.fechaDesembolso, dias);
  }
  const diasSinPago = diasEntre(ultimaCuota, fechaCorte);
  // Cuotas cuyo plazo ya pasó desde el último pago; la mora solo empieza tras el plazo de mora.
  const cuotasVencidas = Math.floor(diasSinPago / dias);
  const diasMora = diasDeMora(diasSinPago, plazoMora(c.diasGraciaMora, c.mensual ? 1 : 0));
  // Cuotas del plan sin los abonos extraordinarios: la cuota n es cuotasPlan[n - 1]. periodoActual
  // cuenta cuotas desde el desembolso, así que se compara con cuotas, no con períodos internos.
  const periodosAbono = new Set(c.pagos.filter((p) => p.extraordinario).map((p) => p.periodo));
  const cuotasPlan = c.tabla.filter((t) => t.periodo > 0 && !periodosAbono.has(t.periodo)).sort((a, b) => a.periodo - b.periodo);
  const cuotasPagadas = Math.max(0, ultimoPeriodoPagado - [...periodosAbono].filter((x) => x <= ultimoPeriodoPagado).length);
  const corriente = cuotasPlan[periodoActual - 1]?.capital ?? 0;
  let d30 = 0, d60 = 0, d90 = 0, d90mas = 0;
  if (diasMora > 0) {
    let k = 0;
    for (const [i, t] of cuotasPlan.entries()) {
      const numero = i + 1;
      if (numero >= cuotasPagadas + 1 && numero <= periodoActual) {
        if (k === 0) d30 = t.capital;
        if (k === 1) d60 = t.capital;
        if (k === 2) d90 = t.capital;
        if (k > 2) d90mas += t.capital;
        k++;
      }
    }
  }
  return {
    primeraCuota, saldo, periodoActual, cuotasVencidas, diasMora,
    porPagar: corriente + d30 + d60 + d90 + d90mas, corriente, d30, d60, d90, d90mas,
  };
}
