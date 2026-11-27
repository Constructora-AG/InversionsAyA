/**
 * Motor financiero de AYA Inversiones.
 *
 * Traducción fiel del sistema PHP original:
 *  - generarPlan()   ← administrador/scripts/solicitudes_nuevo.js → calcularCuotaA()
 *                       + scripts/funciones.js → calcularCuota(), tasa*Compuesta()
 *  - registrarPago() ← administrador/modelos/pagos.php → hacerPago()
 *
 * Usa aritmética de punto flotante (double), igual que el original, para que los
 * resultados coincidan con los datos ya guardados. NO "mejorar" fórmulas aquí sin
 * actualizar las pruebas de validación contra la base de datos.
 */

/** 0 = seguro dentro de la cuota (tasa por millón)
 *  1 = seguro variable, prorrateado dentro del pagaré
 *  2 = seguro fijo (monto) sumado al pagaré */
export type CobroSeguro = 0 | 1 | 2;

/** Tasa periódica compuesta a partir de una tasa efectiva anual (en decimal). */
export function tasaPeriodica(tasaAnualDecimal: number, mensual: boolean): number {
  return mensual
    ? Math.pow(1 + tasaAnualDecimal, 1 / 12) - 1
    : Math.pow(1 + tasaAnualDecimal, 1 / 24) - 1;
}

/** Tasa equivalente para un número de días (base 365). */
export function tasaParaDias(tasaAnualDecimal: number, dias: number): number {
  return Math.pow(1 + tasaAnualDecimal, dias / 365) - 1;
}

/** Cuota fija del sistema francés (funciones.js → calcularCuota). */
export function calcularCuota(
  monto: number,
  tasa: number,
  numeroCuotas: number,
  seguro: number,
  cobroSeguro: CobroSeguro,
): number {
  if (tasa <= 0 || numeroCuotas <= 0) return 0;
  let factor: number;
  switch (cobroSeguro) {
    case 0:
      factor = Math.pow(1 + tasa + seguro, numeroCuotas);
      return (monto * (factor * (tasa + seguro))) / (factor - 1);
    case 1:
    case 2:
      factor = Math.pow(1 + tasa, numeroCuotas);
      return (monto * (factor * tasa)) / (factor - 1);
    default:
      return 0;
  }
}

export interface ParametrosPlan {
  /** Monto solicitado (lo que recibe el cliente). */
  monto: number;
  /** Número de cuotas (meses o quincenas según la línea). */
  plazo: number;
  /** Tasa efectiva anual en porcentaje (ej. 26.5). */
  interesEA: number;
  /** Corretaje en porcentaje. */
  corretaje: number;
  /** Fianza en porcentaje. */
  fianza: number;
  /** Seguro: tasa por millón si cobroSeguro es 0 o 1; monto fijo si es 2. */
  seguro: number;
  cobroSeguro: CobroSeguro;
  /** true = mensual (periodicidad 1), false = quincenal (periodicidad 0). */
  mensual: boolean;
  /** La línea cobra corretaje anual (lineas_creditos.corretaje_anual = 1). */
  corretajeAnual: boolean;
}

export interface FilaAmortizacion {
  periodo: number;
  /** Tasa del período (decimal). */
  interes: number;
  intereses: number;
  seguro: number;
  capital: number;
  cuota: number;
  saldo: number;
}

export interface PlanCredito {
  tasaPeriodo: number;
  /** Pagaré total, incluidas las recargas de corretaje anual. */
  valorPagare: number;
  /** Pagaré de apertura (saldo del período 0). */
  valorPagareApertura: number;
  valorCorretaje: number;
  valorFianza: number;
  /** Primera cuota calculada (la que se muestra y guarda como valor_cuota). */
  valorCuota: number;
  totalIntereses: number;
  totalCapital: number;
  totalCuotas: number;
  totalSeguro: number;
  tabla: FilaAmortizacion[];
}

/**
 * Genera el plan de pagos de una solicitud nueva.
 *
 * Réplica exacta de calcularCuotaA() del sistema original, incluido su
 * comportamiento con el corretaje anual: la variable que actúa como bandera se
 * sobrescribe con el monto de la primera recarga, por lo que el corretaje anual
 * solo se cobra en el PRIMER aniversario. Ver docs/HALLAZGOS.md.
 */
export function generarPlan(p: ParametrosPlan): PlanCredito {
  const tasa = tasaPeriodica(p.interesEA / 100, p.mensual);

  let valorCorretaje = (p.monto * p.corretaje) / 100;
  let valorPagare = 0;
  let totalSeguro = 0;
  let seguroTasa = 0;

  switch (p.cobroSeguro) {
    case 0:
      seguroTasa = p.seguro / 1_000_000;
      valorPagare = (p.monto + valorCorretaje) / (1 - p.fianza / 100);
      break;
    case 1: {
      const seguroTotal = (p.seguro / 1_000_000) * p.plazo;
      valorPagare = (p.monto + valorCorretaje) / (1 - p.fianza / 100 - seguroTotal);
      totalSeguro = seguroTotal * valorPagare;
      break;
    }
    case 2:
      valorPagare = (p.monto + valorCorretaje + p.seguro) / (1 - p.fianza / 100);
      totalSeguro = p.seguro;
      break;
  }

  let valorFianza = valorPagare - p.monto - valorCorretaje;
  if (p.cobroSeguro === 2) valorFianza -= totalSeguro;

  // En quincenal la cuota usa la mitad de la tasa de seguro; el seguro de cada
  // fila se calcula con la tasa completa (así lo hace el original).
  const seguroCuota = p.mensual ? seguroTasa : seguroTasa / 2;
  const valorCuota = calcularCuota(valorPagare, tasa, p.plazo, seguroCuota, p.cobroSeguro);

  const tabla: FilaAmortizacion[] = [
    { periodo: 0, interes: 0, intereses: 0, seguro: 0, capital: 0, cuota: 0, saldo: valorPagare > 0 ? valorPagare : 0 },
  ];

  let saldo = valorPagare;
  let cuota = 0;
  let totalIntereses = 0;
  let totalCapital = 0;
  let totalCuotas = 0;
  let recargasCorretaje = 0;
  // Bandera reutilizada como monto, igual que en el original.
  let banderaCorretajeAnual: number = p.corretajeAnual ? 1 : 0;

  for (let periodo = 1; periodo <= p.plazo; periodo++) {
    if (banderaCorretajeAnual === 1) {
      const aniversario = p.mensual ? periodo % 12 === 0 : periodo % 24 === 0;
      if (aniversario) {
        banderaCorretajeAnual = saldo * (p.corretaje / 100);
        valorCorretaje += banderaCorretajeAnual;
        recargasCorretaje += banderaCorretajeAnual;
        saldo += banderaCorretajeAnual;
      }
    }

    const intereses = saldo * tasa;
    const seguroPeriodo = saldo * seguroTasa;
    if (saldo < cuota) {
      cuota = saldo + intereses + seguroPeriodo;
    } else {
      cuota = calcularCuota(saldo, tasa, p.plazo - periodo + 1, seguroCuota, p.cobroSeguro);
    }

    const capital = cuota - intereses - seguroPeriodo;
    saldo -= capital;

    totalIntereses += intereses;
    totalCapital += capital;
    totalCuotas += cuota;
    if (p.cobroSeguro === 0) totalSeguro += seguroPeriodo;

    tabla.push({
      periodo,
      interes: tasa,
      intereses,
      seguro: seguroPeriodo,
      capital,
      cuota,
      saldo: saldo > 0 ? saldo : 0,
    });
    if (saldo <= 0) break;
  }

  return {
    tasaPeriodo: tasa,
    valorPagare: valorPagare + recargasCorretaje,
    valorPagareApertura: valorPagare,
    valorCorretaje,
    valorFianza,
    valorCuota,
    totalIntereses,
    totalCapital,
    totalCuotas,
    totalSeguro,
    tabla,
  };
}

export interface EntradaPago {
  /** Saldo después del último pago registrado (pagos.saldo del período anterior). */
  saldoAnterior: number;
  /** Período del último pago registrado (0 = desembolso). */
  periodoAnterior: number;
  /** Fecha del último pago registrado (YYYY-MM-DD). */
  fechaUltimoPago: string;
  /** Fecha del nuevo pago (YYYY-MM-DD). */
  fecha: string;
  /** Valor que paga el cliente. */
  valor: number;
  /** Tasa efectiva anual de la solicitud, en porcentaje. */
  interesEA: number;
  cobroSeguro: CobroSeguro;
  /** solicitudes.seguro (por millón cuando cobroSeguro = 0). */
  seguro: number;
}

export type ResultadoPago =
  | {
      ok: true;
      periodo: number;
      /** Tasa aplicada por los días transcurridos (decimal). */
      interes: number;
      dias: number;
      intereses: number;
      seguro: number;
      capital: number;
      saldo: number;
      /** true si el crédito queda saldado (pasa a estado 5). */
      terminado: boolean;
    }
  | { ok: false; mensaje: string; maximo?: number };

/** Días calendario entre dos fechas YYYY-MM-DD (valor absoluto, como DateTime::diff()->days). */
export function diasEntre(desde: string, hasta: string): number {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.round(Math.abs(b - a) / 86_400_000);
}

/**
 * Calcula el desglose de un pago. Réplica de PagosModelo::hacerPago():
 * el interés se cobra por los DÍAS transcurridos desde el último pago,
 * el seguro (solo cobroSeguro 0) es saldo × seguro / 1.000.000 por pago.
 */
export function registrarPago(e: EntradaPago): ResultadoPago {
  if (!Number.isFinite(e.valor) || e.valor <= 0) {
    return { ok: false, mensaje: "El valor a pagar debe ser un número mayor a cero." };
  }
  if (e.fechaUltimoPago > e.fecha) {
    return { ok: false, mensaje: "La fecha de pago no puede ser menor a la fecha del último pago." };
  }

  const seguroTasa = e.cobroSeguro === 0 ? e.seguro : 0;
  const dias = diasEntre(e.fechaUltimoPago, e.fecha);
  const interes = tasaParaDias(e.interesEA / 100, dias);
  const saldo = e.saldoAnterior;
  const saldoAPagar = saldo + saldo * interes + (saldo * seguroTasa) / 1_000_000;

  if (Math.ceil(e.valor) > Math.ceil(saldoAPagar)) {
    return {
      ok: false,
      mensaje: `El valor de la cuota no puede ser mayor a ${Math.ceil(saldoAPagar).toLocaleString("es-CO")}.`,
      maximo: Math.ceil(saldoAPagar),
    };
  }

  const intereses = saldo * interes;
  const seguro = (saldo * seguroTasa) / 1_000_000;
  const capital = e.valor - intereses - seguro;
  let nuevoSaldo = saldo - capital;
  if (nuevoSaldo < 0) nuevoSaldo = 0;

  return {
    ok: true,
    periodo: e.periodoAnterior + 1,
    interes,
    dias,
    intereses,
    seguro,
    capital,
    saldo: nuevoSaldo,
    terminado: nuevoSaldo <= 0,
  };
}
