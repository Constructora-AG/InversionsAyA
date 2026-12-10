/**
 * Cuotas extraordinarias: pagos adicionales en una fecha exacta.
 *
 *  - planConExtraordinariasPactadas(): plan de una solicitud con extraordinarias PACTADAS. Por
 *    decisión de la empresa (dic-2026), la cuota se calcula descontándolas: todas las cuotas bajan
 *    por igual y el plazo se mantiene. Es el plan que se guarda con la solicitud.
 *  - simularPlanConExtraordinarias(): el ciclo de cálculo. Por defecto mantiene la cuota y acorta
 *    el plazo; con opciones.cuotaFija paga esa cuota en todo el plazo (lo usa la función anterior).
 *  - proyectarTrasAbono(): cuotas restantes de un crédito después de un abono extraordinario real.
 *    Un abono NO pactado mantiene la cuota y acorta el plazo; el de un crédito con pactadas
 *    (mantenerPlazo) mantiene cuota y plazo, porque el plan ya lo contaba.
 *
 * La extraordinaria va completa a capital (contrato de libranza, cláusula 3.3) y es una fila
 * aparte, sin número: las cuotas siguen su numeración.
 *
 * Sin extraordinarias, simularPlanConExtraordinarias() da exactamente las mismas cuotas que
 * generarPlan() (ver tests/extraordinarias.test.ts): replica su ciclo, incluido el corretaje anual.
 */
import { calcularCuota, diasEntre, generarPlan, tasaPeriodica, type CobroSeguro, type ParametrosPlan } from "./motor";
import { siguienteFechaPago } from "./proyeccion";

export interface CuotaExtraordinaria {
  /** YYYY-MM-DD */
  fecha: string;
  valor: number;
}

export interface FilaPlanExtra {
  tipo: "cuota" | "extraordinaria";
  /** Número de cuota; null en las extraordinarias (no consumen número). 0 = desembolso. */
  periodo: number | null;
  /** Fecha estimada de la cuota o fecha de la extraordinaria; null en el período 0. */
  fecha: string | null;
  /** Tasa del período (decimal). */
  interes: number;
  intereses: number;
  seguro: number;
  capital: number;
  cuota: number;
  saldo: number;
}

export interface PlanConExtras {
  filas: FilaPlanExtra[];
  /** Saldo que queda al final del plazo (solo con opciones.sinCierre; si no, 0). */
  saldoFinal?: number;
  /** Cuota del mismo plan sin extraordinarias (solo en planConExtraordinariasPactadas). */
  cuotaSinExtras?: number;
  /** Cuotas normales del plan (menos que el plazo: las extraordinarias lo acortan). */
  cuotas: number;
  /** Valor de la cuota: el mismo antes y después de las extraordinarias. */
  valorCuota: number;
  valorPagare: number;
  totalIntereses: number;
  totalCapital: number;
  totalCuotas: number;
  totalSeguro: number;
  totalExtraordinarias: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

/** ¿Es un día de pago válido? Quincenal: 15 o último día del mes. Mensual: último día del mes. */
export function esFechaDePago(fecha: string, mensual: boolean): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const a = +fecha.slice(0, 4), m = +fecha.slice(5, 7), d = +fecha.slice(8, 10);
  const ult = ultimoDia(a, m);
  return mensual ? d === ult : d === 15 || d === ult;
}

/** Fecha de pago anterior (inversa de siguienteFechaPago para fechas de pago válidas). */
export function fechaPagoAnterior(fecha: string, mensual: boolean): string {
  const a = +fecha.slice(0, 4), m = +fecha.slice(5, 7), d = +fecha.slice(8, 10);
  const ant = m === 1 ? { a: a - 1, m: 12 } : { a, m: m - 1 };
  if (!mensual && d !== 15) return `${a}-${pad(m)}-15`;
  return `${ant.a}-${pad(ant.m)}-${pad(ultimoDia(ant.a, ant.m))}`;
}

/** Tasa que realmente carga cada fila (interés + seguro por período en cobro 0), para la fórmula NPER. */
const tasaFilas = (tasa: number, seguroTasa: number, cobro: CobroSeguro) => (cobro === 0 ? tasa + seguroTasa : tasa);

/** Cuotas necesarias para pagar `saldo` con una cuota fija (fórmula NPER), al menos 1. */
function cuotasNecesarias(saldo: number, cuota: number, r: number): number {
  if (saldo <= 0) return 0;
  if (r <= 0) return Math.max(1, Math.ceil(saldo / cuota));
  const x = 1 - (saldo * r) / cuota;
  if (x <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(1, Math.ceil(-Math.log(x) / Math.log(1 + r) - 1e-9));
}

/**
 * Líneas quincenales con el seguro dentro de la cuota (cobro 0): el sistema original calcula la
 * cuota con la mitad de la tasa de seguro, pero cada fila cobra la tasa completa, así que la cuota
 * del plan sube un poco cada período. En ellas no existe una cuota fija que pague el saldo: tras
 * un abono la cuota sigue la regla del plan original y el plazo se acorta lo necesario para que
 * no suba. En las demás líneas la cuota se mantiene exacta.
 */
const tieneDeriva = (cobro: CobroSeguro, mensual: boolean) => cobro === 0 && !mensual;

/** Menor número de cuotas cuya cuota (fórmula del plan) no supera `tope`. */
function plazoParaCuota(saldo: number, tope: number, tasa: number, seguroCuota: number, cobro: CobroSeguro, maximo: number): number {
  for (let n = 1; n <= maximo; n++) if (calcularCuota(saldo, tasa, n, seguroCuota, cobro) <= tope + 1e-9) return n;
  return Number.POSITIVE_INFINITY;
}

/** `exceso`: el error depende de la cuota (con una cuota menor el saldo alcanzaría para la extraordinaria). */
export type ResultadoSimulacion = { ok: true; plan: PlanConExtras } | { ok: false; mensaje: string; exceso?: boolean };

export interface OpcionesSimulacion {
  /** Cuota fija en todo el plazo (no se acorta el plazo ni se cambia la cuota con las extraordinarias). */
  cuotaFija?: number;
  /** No liquidar el saldo en la última cuota ni fallar si queda saldo: se informa en plan.saldoFinal. */
  sinCierre?: boolean;
}

/**
 * Plan de una solicitud nueva con cuotas extraordinarias en fechas exactas.
 * `fechaPrimeraCuota` (fecha de pago válida) ubica cada extraordinaria entre las cuotas; las
 * siguientes fechas siguen la regla de siguienteFechaPago(). Dentro de un período con
 * extraordinarias, el interés se reparte por días: el saldo menor causa interés desde la fecha
 * del abono. Desde la primera extraordinaria la cuota queda fija y el plan termina antes.
 */
export function simularPlanConExtraordinarias(
  p: ParametrosPlan,
  fechaPrimeraCuota: string,
  extraordinarias: CuotaExtraordinaria[],
  opciones: OpcionesSimulacion = {},
): ResultadoSimulacion {
  if (!esFechaDePago(fechaPrimeraCuota, p.mensual)) {
    return {
      ok: false,
      mensaje: p.mensual
        ? "La fecha de la primera cuota debe ser el último día de un mes."
        : "La fecha de la primera cuota debe ser el día 15 o el último día de un mes.",
    };
  }
  for (const x of extraordinarias) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.fecha)) return { ok: false, mensaje: "Escriba la fecha de cada cuota extraordinaria." };
    if (!(Number.isFinite(x.valor) && x.valor > 0)) return { ok: false, mensaje: `La extraordinaria del ${x.fecha} debe tener un valor mayor a cero.` };
  }
  const extras = [...extraordinarias].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const inicio = fechaPagoAnterior(fechaPrimeraCuota, p.mensual);
  if (extras.length && extras[0].fecha <= inicio) {
    return { ok: false, mensaje: `La extraordinaria del ${extras[0].fecha} es anterior al primer período del crédito.` };
  }

  // Mismas variables y orden de cálculo que generarPlan().
  const base = generarPlan(p);
  const tasa = base.tasaPeriodo;
  const seguroTasa = p.cobroSeguro === 0 ? p.seguro / 1_000_000 : 0;
  const seguroCuota = p.mensual ? seguroTasa : seguroTasa / 2;
  const valorPagare = base.valorPagareApertura;

  const filas: FilaPlanExtra[] = [
    { tipo: "cuota", periodo: 0, fecha: null, interes: 0, intereses: 0, seguro: 0, capital: 0, cuota: 0, saldo: valorPagare > 0 ? valorPagare : 0 },
  ];

  let saldo = valorPagare;
  let cuota = 0;
  let banderaCorretajeAnual: number = p.corretajeAnual ? 1 : 0;
  let recargas = 0;
  /** Cuota fija desde la primera extraordinaria (0 = todavía no hay ninguna). Líneas sin deriva. */
  let cuotaFija = opciones.cuotaFija ?? 0;
  /** Plazo vigente: se acorta con cada extraordinaria en las líneas con deriva. */
  let plazoVigente = p.plazo;
  const deriva = tieneDeriva(p.cobroSeguro, p.mensual);
  /** Con extraordinarias se ignoran residuos de punto flotante al cerrar el plan. */
  const tolerancia = extras.length ? 0.005 : 0;
  let cuotaAplicada = 0;
  let huboExtra = false;
  let totalIntereses = 0, totalCapital = 0, totalCuotas = 0, totalSeguro = 0, totalExtra = 0;
  let cuotas = 0;
  let pendientes = extras;
  let fechaIni = inicio;
  let fechaFin = fechaPrimeraCuota;

  /** Aplica una extraordinaria: valida el saldo, agrega su fila y fija la cuota vigente. */
  const abonar = (x: CuotaExtraordinaria, periodo: number): string | null => {
    if (x.valor > saldo + 0.005) {
      return `La extraordinaria del ${x.fecha} (${Math.round(x.valor).toLocaleString("es-CO")}) supera el saldo en esa fecha (${Math.round(saldo).toLocaleString("es-CO")}).`;
    }
    // La cuota que venía pagando; si el abono cae antes de la primera cuota, la que tendría.
    huboExtra = true;
    const cuotaPrevia = cuota || calcularCuota(saldo, tasa, plazoVigente - periodo + 1, seguroCuota, p.cobroSeguro);
    saldo = Math.max(0, saldo - x.valor);
    if (opciones.cuotaFija === undefined) {
      if (deriva) {
        if (saldo > 0) plazoVigente = Math.min(plazoVigente, periodo - 1 + plazoParaCuota(saldo, cuotaPrevia, tasa, seguroCuota, p.cobroSeguro, p.plazo));
      } else if (!cuotaFija) {
        cuotaFija = cuotaPrevia;
      }
    }
    totalCapital += x.valor;
    totalCuotas += x.valor;
    totalExtra += x.valor;
    filas.push({ tipo: "extraordinaria", periodo: null, fecha: x.fecha, interes: 0, intereses: 0, seguro: 0, capital: x.valor, cuota: x.valor, saldo });
    return null;
  };

  for (let periodo = 1; periodo <= plazoVigente && saldo > tolerancia; periodo++) {
    if (banderaCorretajeAnual === 1) {
      const aniversario = p.mensual ? periodo % 12 === 0 : periodo % 24 === 0;
      if (aniversario) {
        banderaCorretajeAnual = saldo * (p.corretaje / 100);
        recargas += banderaCorretajeAnual;
        saldo += banderaCorretajeAnual;
      }
    }

    const seguroPeriodo = saldo * seguroTasa;
    const dentro = pendientes.filter((x) => x.fecha > fechaIni && x.fecha < fechaFin);
    const alCierre = pendientes.filter((x) => x.fecha === fechaFin);
    pendientes = pendientes.filter((x) => x.fecha > fechaFin);

    let intereses: number;
    if (!dentro.length) {
      intereses = saldo * tasa;
    } else {
      const diasPeriodo = diasEntre(fechaIni, fechaFin);
      intereses = 0;
      let desde = fechaIni;
      for (const x of dentro) {
        intereses += saldo * tasa * (diasEntre(desde, x.fecha) / diasPeriodo);
        const error = abonar(x, periodo);
        if (error) return { ok: false, mensaje: error, exceso: true };
        desde = x.fecha;
      }
      intereses += saldo * tasa * (diasEntre(desde, fechaFin) / diasPeriodo);
    }

    if (cuotaFija) {
      cuota = Math.min(cuotaFija, saldo + intereses + seguroPeriodo);
    } else if (saldo < cuota) {
      cuota = saldo + intereses + seguroPeriodo;
    } else {
      cuota = calcularCuota(saldo, tasa, plazoVigente - periodo + 1, seguroCuota, p.cobroSeguro);
    }
    // Con extraordinarias, la última cuota del plazo vigente liquida el saldo.
    if (tolerancia && periodo === plazoVigente && !opciones.sinCierre) cuota = saldo + intereses + seguroPeriodo;

    const capital = cuota - intereses - seguroPeriodo;
    saldo -= capital;
    if (tolerancia && Math.abs(saldo) <= tolerancia) saldo = 0;
    if (huboExtra) cuotaAplicada ||= cuota;
    totalIntereses += intereses;
    totalCapital += capital;
    totalCuotas += cuota;
    if (p.cobroSeguro === 0) totalSeguro += seguroPeriodo;
    cuotas = periodo;
    filas.push({
      tipo: "cuota", periodo, fecha: fechaFin, interes: tasa,
      intereses, seguro: seguroPeriodo, capital, cuota, saldo: saldo > 0 ? saldo : 0,
    });

    for (const x of alCierre) {
      if (saldo <= 0) return { ok: false, mensaje: `La extraordinaria del ${x.fecha} queda después de la última cuota del plan.`, exceso: true };
      const error = abonar(x, periodo + 1);
      if (error) return { ok: false, mensaje: error, exceso: true };
    }

    fechaIni = fechaFin;
    fechaFin = siguienteFechaPago(fechaFin, p.mensual);
  }

  if (pendientes.length) {
    return { ok: false, mensaje: `La extraordinaria del ${pendientes[0].fecha} queda después de la última cuota del plan.`, exceso: saldo <= tolerancia };
  }
  if (saldo > 0.005 && !opciones.sinCierre) {
    return { ok: false, mensaje: `Con estas extraordinarias el plan termina con saldo pendiente (${Math.round(saldo).toLocaleString("es-CO")}). Revise los valores.` };
  }

  return {
    ok: true,
    plan: {
      filas,
      saldoFinal: Math.max(0, saldo),
      cuotas,
      // La cuota que se cobra después de las extraordinarias (sin extraordinarias, la primera).
      valorCuota: cuotaAplicada || (filas.find((f) => f.tipo === "cuota" && f.periodo === 1)?.cuota ?? 0),
      valorPagare: valorPagare + recargas,
      totalIntereses,
      totalCapital,
      totalCuotas,
      totalSeguro: p.cobroSeguro === 0 ? totalSeguro : base.totalSeguro,
      totalExtraordinarias: totalExtra,
    },
  };
}

/**
 * Plan con extraordinarias PACTADAS: la cuota se calcula descontándolas (decisión de la empresa,
 * dic-2026). Busca la menor cuota fija que, con las extraordinarias en sus fechas, salda el crédito
 * en el plazo pactado: todas las cuotas valen lo mismo (la última solo cierra centavos) y el plazo
 * no cambia. Sin extraordinarias, el plan de siempre.
 */
export function planConExtraordinariasPactadas(
  p: ParametrosPlan,
  fechaPrimeraCuota: string,
  extraordinarias: CuotaExtraordinaria[],
): ResultadoSimulacion {
  if (!extraordinarias.length) return simularPlanConExtraordinarias(p, fechaPrimeraCuota, []);
  const cuotaSinExtras = generarPlan(p).valorCuota;
  // Saldo que queda al final del plazo con esa cuota. Si la cuota es tan alta que el crédito se salda
  // antes de una extraordinaria (o esta supera el saldo), cuenta como "alcanza": hay que bajarla.
  const resto = (cuota: number) => {
    const r = simularPlanConExtraordinarias(p, fechaPrimeraCuota, extraordinarias, { cuotaFija: cuota, sinCierre: true });
    if (r.ok) return { ok: true as const, saldo: r.plan.saldoFinal ?? 0 };
    return r.exceso ? { ok: true as const, saldo: 0 } : r;
  };
  // Cota superior: una cuota que salde el plazo (la del plan sin extraordinarias casi siempre basta).
  let alto = cuotaSinExtras;
  for (let i = 0; i < 20; i++) {
    const r = resto(alto);
    if (!r.ok) return r;
    if (r.saldo <= 0.5) break;
    alto *= 1.25;
  }
  let bajo = 0;
  for (let i = 0; i < 60 && alto - bajo > 0.005; i++) {
    const medio = (bajo + alto) / 2;
    const r = resto(medio);
    if (!r.ok) return r;
    if (r.saldo <= 0.5) alto = medio;
    else bajo = medio;
  }
  const cuota = Math.ceil(alto * 100) / 100;
  const final = simularPlanConExtraordinarias(p, fechaPrimeraCuota, extraordinarias, { cuotaFija: cuota });
  if (!final.ok) return final;
  return { ok: true, plan: { ...final.plan, valorCuota: cuota, cuotaSinExtras } };
}

/**
 * Filas del plan que se guardan en tablas_amortizacion: solo las cuotas (incluido el período 0),
 * sin las filas de las extraordinarias, que se guardan aparte (solicitudes_extraordinarias). El
 * saldo de cada cuota ya refleja las extraordinarias anteriores.
 */
export function tablaParaGuardar(plan: PlanConExtras) {
  return plan.filas
    .filter((f): f is FilaPlanExtra & { periodo: number } => f.tipo === "cuota" && f.periodo !== null)
    .map((f) => ({ periodo: f.periodo, interes: f.interes, intereses: f.intereses, capital: f.capital, cuota: f.cuota, saldo: f.saldo, seguro: f.seguro }));
}

// ───────────────────────── Abonos extraordinarios reales ─────────────────────────

export interface EntradaAbono {
  /** Saldo después del abono (pagos.saldo del abono). */
  saldo: number;
  /** Número interno del pago del abono (pagos.periodo). */
  periodoAbono: number;
  /** Cuotas normales que faltaban antes del abono (solicitudes.tiempo_meses − último período pagado). */
  cuotasPendientes: number;
  /** Cuota vigente (solicitudes.valor_cuota): no cambia con el abono. */
  valorCuota: number;
  /** Tasa efectiva anual en %. */
  interesEA: number;
  mensual: boolean;
  seguro: number;
  cobroSeguro: CobroSeguro;
  /**
   * Líneas con corretaje anual. PROVISIONAL mientras la empresa define la regla (docs/HALLAZGOS.md):
   * como el plan original, el recargo se cobra solo en el primer aniversario (cuota 12 mensual /
   * 24 quincenal), sobre el saldo que haya en esa cuota, es decir, después del abono.
   */
  corretajeAnual?: { porcentaje: number; cuotasPagadas: number } | null;
  /**
   * Crédito con extraordinarias pactadas: su cuota ya se calculó descontándolas, así que al
   * recibir una se mantienen la cuota y el plazo (las cuotas que faltan, a cuota fija; la última
   * cierra lo que quede, más si la extraordinaria llegó incompleta o tarde).
   */
  mantenerPlazo?: boolean;
}

export interface FilaProyectada {
  periodo: number;
  interes: number;
  intereses: number;
  capital: number;
  cuota: number;
  saldo: number;
  seguro: number;
}

export type ResultadoAbono =
  | { ok: true; filas: FilaProyectada[]; valorCuota: number; cuotasRestantes: number; nuevoTiempo: number; recargaCorretaje: number }
  | { ok: false; mensaje: string };

/**
 * Cuotas restantes después de un abono extraordinario, con la tasa del período (como el plan):
 * se mantiene la cuota vigente y el crédito termina antes. Las cuotas proyectadas siguen
 * después del número interno del abono.
 */
export function proyectarTrasAbono(e: EntradaAbono): ResultadoAbono {
  if (!(e.saldo > 0)) return { ok: false, mensaje: "Con este abono el crédito queda saldado: no hay cuotas que recalcular." };
  if (!(e.valorCuota > 0)) return { ok: false, mensaje: "El crédito no tiene una cuota vigente." };
  const tasa = tasaPeriodica(e.interesEA / 100, e.mensual);
  const seguroTasa = e.cobroSeguro === 0 ? e.seguro / 1_000_000 : 0;
  const seguroCuota = e.mensual ? seguroTasa : seguroTasa / 2;
  const pendientes = Math.max(1, Math.trunc(e.cuotasPendientes));
  const deriva = tieneDeriva(e.cobroSeguro, e.mensual);

  const necesarias = deriva
    ? plazoParaCuota(e.saldo, e.valorCuota, tasa, seguroCuota, e.cobroSeguro, pendientes)
    : cuotasNecesarias(e.saldo, e.valorCuota, tasaFilas(tasa, seguroTasa, e.cobroSeguro));
  // Recargo de corretaje anual pendiente: la cuota del primer aniversario aún no se ha pagado.
  const aniversario = e.mensual ? 12 : 24;
  const recargo = e.corretajeAnual && e.corretajeAnual.porcentaje > 0 && e.corretajeAnual.cuotasPagadas < aniversario
    ? { cuota: aniversario - e.corretajeAnual.cuotasPagadas, tasa: e.corretajeAnual.porcentaje / 100 }
    : null;
  // Con recargo y cuota fija, las cuotas se cuentan hasta saldar (el recargo puede agregar alguna).
  // Con pactadas se mantiene el plazo: todas las cuotas que faltan, a cuota fija.
  const fija = !deriva || e.mantenerPlazo;
  const n = e.mantenerPlazo || (recargo && !deriva) ? pendientes : necesarias;
  if (!e.mantenerPlazo && (!Number.isFinite(necesarias) || necesarias > pendientes)) {
    return {
      ok: false,
      mensaje: `Con la cuota vigente el saldo no se paga en las ${pendientes} cuotas que faltan (el crédito está atrasado o el plazo ya se cumplió). Registre el pago sin marcarlo como extraordinario y use «Recalcular crédito».`,
    };
  }

  const filas: FilaProyectada[] = [];
  let saldo = e.saldo;
  let cuotaPrev = 0;
  let recargaCorretaje = 0;
  for (let i = 1; i <= n && saldo > 0.005; i++) {
    if (recargo && i === recargo.cuota) {
      recargaCorretaje = saldo * recargo.tasa;
      saldo += recargaCorretaje;
    }
    const intereses = saldo * tasa;
    const seguro = saldo * seguroTasa;
    let cuota: number;
    if (i === n) cuota = saldo + intereses + seguro; // la última liquida el saldo restante
    else if (!fija) cuota = saldo < cuotaPrev ? saldo + intereses + seguro : calcularCuota(saldo, tasa, n - i + 1, seguroCuota, e.cobroSeguro);
    else cuota = Math.min(e.valorCuota, saldo + intereses + seguro);
    cuotaPrev = cuota;
    const capital = cuota - intereses - seguro;
    saldo -= capital;
    filas.push({ periodo: e.periodoAbono + i, interes: tasa, intereses, capital, cuota, saldo: saldo > 0 ? saldo : 0, seguro });
  }
  // En las líneas con deriva se informa la cuota que efectivamente queda (no supera la vigente).
  const valorCuota = !fija ? (filas[0]?.cuota ?? e.valorCuota) : e.valorCuota;
  return { ok: true, filas, valorCuota, cuotasRestantes: filas.length, nuevoTiempo: e.periodoAbono + filas.length, recargaCorretaje };
}
