import "server-only";
import { redirect } from "next/navigation";
import { db, ok } from "@/lib/db";
import { exigirUsuario, type UsuarioActual } from "@/lib/auth/usuario";
import { hoyBogota } from "@/lib/formato";
import { esResidual } from "@/lib/creditos/saldado";
import { idsResiduales } from "@/lib/creditos/saldar";
import { diasDeMora, plazoMora } from "@/lib/creditos/mora";
import { sinAbonos } from "@/lib/creditos/abonos";
import { todas } from "@/lib/documentos/datos";
import {
  diasEntre, esFecha, etiquetaMes, finDeMes, inicioDeMes, redondear, sumarDias, sumarMeses, sumarMesesFecha,
} from "./fechas";

/**
 * Datos de los informes. Traducción de administrador/modelos/informes.php (InformesModelo).
 * Las consultas viven en funciones SQL (migración 0030); aquí se completan los cálculos
 * que el PHP hacía en bucle, con las mismas reglas.
 */

/** Como el presentador PHP: administrador o permiso informe_ver. */
export async function exigirInformes(): Promise<UsuarioActual> {
  const u = await exigirUsuario();
  if (!u.esAdmin && !u.puede("informe_ver")) redirect("/panel?denegado=1");
  return u;
}

const n = (v: unknown) => Number(v ?? 0);

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  return ok(await db().rpc(fn, args ?? {})) as T;
}

// ───────────────────────────── Resumen de cartera ─────────────────────────────

export const ETIQUETAS_ESTADO: Record<number, string> = {
  0: "Pendiente", 1: "Documentos Recibidos", 2: "Desembolsado", 3: "Cobro Cartera",
  4: "Cobro Jurídico", 5: "Terminado", 6: "Anulado", 7: "Saldado",
};

export interface FilaEstado { estado: number; label: string; cantidad: number; monto: number }

export async function resumenCartera(): Promise<FilaEstado[]> {
  const filas = await rpc<{ estado: number; cantidad: number; monto: number }[]>("inf_resumen_cartera");
  return Object.entries(ETIQUETAS_ESTADO).map(([e, label]) => {
    const f = filas.find((x) => x.estado === Number(e));
    return { estado: Number(e), label, cantidad: n(f?.cantidad), monto: n(f?.monto) };
  });
}

// ───────────────────────────── Créditos activos (base) ─────────────────────────────

interface CreditoActivo {
  consecutivo: number; estado: number; periodicidad: number; monto_solicitado: number; tiempo_meses: number;
  interes: number; seguro: number; cobro_seguro: number; valor_cuota: number; valor_corretaje: number;
  fecha_desembolso: string | null; tipo_cliente: string; id_cliente: string; nombre_cliente: string;
  tipo_pagaduria: string; id_pagaduria: string; nombre_pagaduria: string; nombre_linea: string;
  /** Plazo de mora de la pagaduría (o el general), ya resuelto en SQL. */
  dias_gracia_mora: number | null;
  total_cuotas: number; saldo_actual: number | null; fecha_ultimo_pago: string | null; ultimo_periodo: number | null;
  /** Abonos extraordinarios: ocupan un período interno pero no son cuotas (ver lib/creditos/abonos). */
  abonos: number;
}

async function creditosActivos(): Promise<CreditoActivo[]> {
  const filas = await rpc<CreditoActivo[]>("inf_creditos_activos");
  // ORDER BY nombre_cliente ASC (orden alfabético en español)
  return filas
    .map((f) => ({ ...f, saldo_actual: f.saldo_actual === null ? null : n(f.saldo_actual), abonos: n(f.abonos) }))
    // Los residuos ($40.000 o menos con todas las cuotas pagadas) no salen en mora, cartera ni proyección.
    .filter((f) => !esResidual(f.estado, f.saldo_actual, f.ultimo_periodo, n(f.tiempo_meses)))
    .sort((a, b) => a.nombre_cliente.localeCompare(b.nombre_cliente, "es"));
}

const textoEstado = (e: number) => (e === 2 ? "Desembolsado" : e === 3 ? "Cobro Cartera" : e === 4 ? "Cobro Jurídico" : "Activo");

// ───────────────────────────── Mora ─────────────────────────────

export interface CreditoMora {
  consecutivo: number; nombre_cliente: string; tipo_cliente: string; id_cliente: string; nombre_pagaduria: string;
  nombre_linea: string; monto_solicitado: number; saldo_actual: number; ultimo_periodo: number; tiempo_meses: number;
  interes: number; fecha_ultimo_pago: string | null; dias_mora: number; estado: number; estado_texto: string;
  periodicidad: number;
}

/** creditosEnMora(): días de mora = días desde el último pago − plazo de mora de la pagaduría. */
export async function creditosEnMora(): Promise<CreditoMora[]> {
  const hoy = hoyBogota();
  const res: CreditoMora[] = [];
  for (const c of await creditosActivos()) {
    const saldo = n(c.saldo_actual);
    if (saldo <= 0) continue;
    const diasMora = c.fecha_ultimo_pago ? diasDeMora(diasEntre(c.fecha_ultimo_pago, hoy), plazoMora(c.dias_gracia_mora, c.periodicidad)) : 0;
    if (diasMora <= 0) continue;
    res.push({
      consecutivo: c.consecutivo, nombre_cliente: c.nombre_cliente, tipo_cliente: c.tipo_cliente, id_cliente: c.id_cliente,
      nombre_pagaduria: c.nombre_pagaduria, nombre_linea: c.nombre_linea, monto_solicitado: n(c.monto_solicitado),
      saldo_actual: saldo, ultimo_periodo: sinAbonos(c.ultimo_periodo, c.abonos), tiempo_meses: sinAbonos(c.tiempo_meses, c.abonos), interes: n(c.interes),
      fecha_ultimo_pago: c.fecha_ultimo_pago, dias_mora: diasMora, estado: c.estado, estado_texto: textoEstado(c.estado),
      periodicidad: c.periodicidad,
    });
  }
  // usort por días de mora descendente (estable sobre el orden por nombre)
  return res.sort((a, b) => b.dias_mora - a.dias_mora);
}

export async function resumenMora(mora?: CreditoMora[]) {
  const m = mora ?? (await creditosEnMora());
  return { cantidad: m.length, saldo: m.reduce((a, c) => a + c.saldo_actual, 0) };
}

export interface RangoMora { clave: string; label: string; cantidad: number; saldo: number }

export async function moraPorRango(mora?: CreditoMora[]): Promise<RangoMora[]> {
  const rangos: RangoMora[] = [
    { clave: "1_30", label: "1 - 30 días", cantidad: 0, saldo: 0 },
    { clave: "31_60", label: "31 - 60 días", cantidad: 0, saldo: 0 },
    { clave: "61_90", label: "61 - 90 días", cantidad: 0, saldo: 0 },
    { clave: "mas90", label: "Más de 90 días", cantidad: 0, saldo: 0 },
  ];
  for (const c of mora ?? (await creditosEnMora())) {
    const r = c.dias_mora <= 30 ? 0 : c.dias_mora <= 60 ? 1 : c.dias_mora <= 90 ? 2 : 3;
    rangos[r].cantidad++;
    rangos[r].saldo += c.saldo_actual;
  }
  return rangos;
}

// ───────────────────────────── Próximos a vencer ─────────────────────────────

export interface ProximoVencer {
  consecutivo: number; ultima_cuota: number; tiempo_meses: number; periodicidad: number; nombre_cliente: string;
  nombre_pagaduria: string; fecha_ultimo_pago: string; saldo: number; dias_para_vencer: number; fecha_vence: string;
}

export async function proximosAVencer(dias = 30): Promise<ProximoVencer[]> {
  const hoy = hoyBogota();
  const filas = await rpc<ProximoVencer[]>("inf_proximos_vencer", { p_hoy: hoy, p_hasta: sumarDias(hoy, dias) });
  const [residuos, abonos] = await Promise.all([idsResiduales().then((ids) => new Set(ids)), abonosPorCredito()]);
  return filas
    .map((f) => {
      const a = abonos.get(f.consecutivo) ?? 0;
      return { ...f, saldo: n(f.saldo), ultima_cuota: sinAbonos(f.ultima_cuota, a), tiempo_meses: sinAbonos(f.tiempo_meses, a) };
    })
    .filter((f) => !residuos.has(f.consecutivo));
}

/** Abonos extraordinarios por crédito (pagos.extraordinario), para numerar cuotas sin contarlos. */
async function abonosPorCredito(): Promise<Map<number, number>> {
  const filas = await todas<{ credito: number }>((a, b) => db().from("pagos").select("credito").eq("extraordinario", true).range(a, b));
  const m = new Map<number, number>();
  for (const f of filas) m.set(f.credito, (m.get(f.credito) ?? 0) + 1);
  return m;
}

// ───────────────────────────── Tasa de recuperación ─────────────────────────────

export interface Recuperacion { mes: number; anio: number; capital_recuperado: number; cartera_inicial: number; tasa_recuperacion: number }

export async function tasaRecuperacion(mes: number, anio: number): Promise<Recuperacion> {
  const fi = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const r = await rpc<{ capital_recuperado: number; cartera_inicial: number }>("inf_tasa_recuperacion", { p_fi: fi, p_ff: finDeMes(fi) });
  const cap = n(r.capital_recuperado), cart = n(r.cartera_inicial);
  return { mes, anio, capital_recuperado: cap, cartera_inicial: cart, tasa_recuperacion: cart > 0 ? redondear((cap / cart) * 100, 2) : 0 };
}

// ───────────────────────────── Rentabilidad ─────────────────────────────

export interface FilaRentabilidad {
  linea: string; cantidad_creditos: number; monto_total: number; monto_total_php: number;
  intereses_cobrados: number; seguros_cobrados: number;
}

export async function rentabilidadPorLinea(): Promise<FilaRentabilidad[]> {
  const filas = await rpc<FilaRentabilidad[]>("inf_rentabilidad");
  return filas.map((f) => ({
    linea: f.linea, cantidad_creditos: n(f.cantidad_creditos), monto_total: n(f.monto_total),
    monto_total_php: n(f.monto_total_php), intereses_cobrados: n(f.intereses_cobrados), seguros_cobrados: n(f.seguros_cobrados),
  }));
}

// ───────────────────────────── KPIs ─────────────────────────────

export async function kpis() {
  const hoy = hoyBogota();
  const mora = await creditosEnMora();
  const [rangos, proximos, recuperacion, cartera] = await Promise.all([
    moraPorRango(mora),
    proximosAVencer(30),
    tasaRecuperacion(+hoy.slice(5, 7), +hoy.slice(0, 4)),
    rpc<{ cartera_total: number; creditos_activos: number }>("inf_cartera_kpi"),
  ]);
  return {
    cartera_total: n(cartera.cartera_total),
    creditos_activos: n(cartera.creditos_activos),
    mora: await resumenMora(mora),
    mora_por_rango: rangos,
    proximos_vencer: proximos.length,
    detalle_vencer: proximos,
    recuperacion_mes: recuperacion,
  };
}

// ───────────────────────────── Informe contable ─────────────────────────────

export interface FilaContable {
  nombre_pagaduria: string; tipo_pagaduria: string; id_pagaduria: string; cantidad_creditos: number;
  capital: number; intereses: number; seguros: number; corretaje_mensual: number; total_cuotas: number;
}

/** El corretaje se descuenta del capital: capital_neto + intereses + seguros + corretaje = total cuotas. */
export async function informeContable(fi: string, ff: string): Promise<FilaContable[]> {
  const filas = await rpc<(FilaContable & { capital_bruto: number })[]>("inf_contable", { p_fi: fi, p_ff: ff });
  return filas.map((f) => ({
    nombre_pagaduria: f.nombre_pagaduria, tipo_pagaduria: f.tipo_pagaduria, id_pagaduria: f.id_pagaduria,
    cantidad_creditos: n(f.cantidad_creditos),
    capital: n(f.capital_bruto) - n(f.corretaje_mensual),
    intereses: n(f.intereses), seguros: n(f.seguros), corretaje_mensual: n(f.corretaje_mensual), total_cuotas: n(f.total_cuotas),
  }));
}

export interface FilaContableDetalle {
  consecutivo: number; nombre_cliente: string; nombre_pagaduria: string; nombre_linea: string; fecha: string;
  periodo: number; capital: number; intereses: number; seguro: number; amortizacion_cuota: number; saldo: number;
  corretaje_mensual: number;
}

export async function informeContableDetalle(fi: string, ff: string, tipoPag?: string | null, idPag?: string | null): Promise<FilaContableDetalle[]> {
  const filas = await rpc<FilaContableDetalle[]>("inf_contable_detalle", {
    p_fi: fi, p_ff: ff, p_tipo_pag: tipoPag || null, p_id_pag: idPag || null,
  });
  return filas.map((p) => {
    const cor = n(p.corretaje_mensual);
    return {
      ...p,
      intereses: n(p.intereses), seguro: n(p.seguro), amortizacion_cuota: n(p.amortizacion_cuota), saldo: n(p.saldo),
      corretaje_mensual: cor,
      // capital_neto = cuota − intereses − seguro − corretaje
      capital: n(p.amortizacion_cuota) - n(p.intereses) - n(p.seguro) - cor,
    };
  });
}

// ───────────────────────────── Saldo de cartera ─────────────────────────────

export interface FilaSaldoCartera {
  consecutivo: number; nombre_cliente: string; tipo_cliente: string; id_cliente: string; nombre_pagaduria: string;
  nombre_linea: string; monto_solicitado: number; interes: number; tiempo_meses: number; periodicidad: number;
  fecha_desembolso: string | null; saldo_actual: number; corretaje_pendiente: number; saldo_neto: number;
  cuotas_pagadas: number; cuotas_restantes: number; fecha_ultimo_pago: string | null; proxima_cuota: string | null;
  dias_mora: number; estado: number; estado_texto: string;
}

export async function saldoCartera(): Promise<FilaSaldoCartera[]> {
  const hoy = hoyBogota();
  const res: FilaSaldoCartera[] = [];
  for (const c of await creditosActivos()) {
    const saldo = n(c.saldo_actual);
    if (saldo <= 0) continue;
    const diasPeriodo = c.periodicidad === 0 ? 15 : 30;
    // Sin contar los abonos extraordinarios (ocupan un período interno pero no son cuotas).
    const pagadas = sinAbonos(c.ultimo_periodo, c.abonos);
    const restantes = Math.max(0, n(c.tiempo_meses) - n(c.ultimo_periodo));
    const diasMora = c.fecha_ultimo_pago ? diasDeMora(diasEntre(c.fecha_ultimo_pago, hoy), plazoMora(c.dias_gracia_mora, c.periodicidad)) : 0;
    const proxima = c.fecha_ultimo_pago ? sumarDias(c.fecha_ultimo_pago, diasPeriodo) : null;
    const total = sinAbonos(c.total_cuotas, c.abonos);
    const corPend = total > 0 ? redondear((n(c.valor_corretaje) / total) * restantes, 0) : 0;
    res.push({
      consecutivo: c.consecutivo, nombre_cliente: c.nombre_cliente, tipo_cliente: c.tipo_cliente, id_cliente: c.id_cliente,
      nombre_pagaduria: c.nombre_pagaduria, nombre_linea: c.nombre_linea, monto_solicitado: n(c.monto_solicitado),
      interes: n(c.interes), tiempo_meses: sinAbonos(c.tiempo_meses, c.abonos), periodicidad: c.periodicidad, fecha_desembolso: c.fecha_desembolso,
      saldo_actual: saldo, corretaje_pendiente: corPend, saldo_neto: saldo - corPend, cuotas_pagadas: pagadas,
      cuotas_restantes: restantes, fecha_ultimo_pago: c.fecha_ultimo_pago, proxima_cuota: proxima, dias_mora: diasMora,
      estado: c.estado, estado_texto: textoEstado(c.estado),
    });
  }
  return res;
}

// ───────────────────────────── Proyección de cobros ─────────────────────────────

export const MESES_PROYECCION = [3, 6, 12, 24, 48];

/** rangoProyeccion() del presentador: tramo explícito o N meses desde el mes actual. */
export function rangoProyeccion(p: { fi?: string; ff?: string; meses?: string }): { fi: string; ff: string; meses: number | null } {
  if (esFecha(p.fi) && esFecha(p.ff)) {
    const [a, b] = p.fi <= p.ff ? [p.fi, p.ff] : [p.ff, p.fi];
    return { fi: a, ff: b, meses: null };
  }
  const meses = MESES_PROYECCION.includes(Number(p.meses)) ? Number(p.meses) : 6;
  const inicio = inicioDeMes(hoyBogota());
  return { fi: inicio, ff: finDeMes(sumarMeses(inicio, meses - 1)), meses };
}

/** Quincenal: día 15 / último día del mes, alternando. Mensual: último día del mes siguiente. */
function siguienteFechaPago(fecha: string, periodicidad: number): string {
  if (periodicidad === 0) {
    const dia = +fecha.slice(8, 10);
    if (dia < 15) return fecha.slice(0, 8) + "15";
    if (dia === 15) return finDeMes(fecha);
    return sumarMeses(inicioDeMes(fecha), 1).slice(0, 8) + "15";
  }
  return finDeMes(sumarMeses(inicioDeMes(fecha), 1));
}

interface TotalesMes { cuota: number; capital: number; intereses: number; seguro: number; corretaje: number; n_cuotas: number }
export interface MesProyeccion extends TotalesMes { ym: string; label: string; creditos: number }
export interface CuotaProyectada {
  consecutivo: number; nombre_cliente: string; nombre_pagaduria: string; nombre_linea: string; periodo: number;
  fecha: string; ym: string; mes: string; capital: number; intereses: number; seguro: number; corretaje: number;
  cuota: number; saldo: number;
}

export async function proyeccionCobros(fi: string, ff: string) {
  const creditos = (await creditosActivos()).filter((c) => n(c.saldo_actual) > 0 && c.fecha_ultimo_pago);

  const meses: string[] = [];
  for (let cur = inicioDeMes(fi); cur <= ff; cur = sumarMeses(cur, 1)) meses.push(cur.slice(0, 7));
  const porMes = new Map<string, TotalesMes & { creditos: Set<number> }>(
    meses.map((ym) => [ym, { cuota: 0, capital: 0, intereses: 0, seguro: 0, corretaje: 0, n_cuotas: 0, creditos: new Set() }]),
  );
  const detalle: CuotaProyectada[] = [];

  for (const cr of creditos) {
    let saldo = n(cr.saldo_actual);
    const valorCuota = n(cr.valor_cuota);
    if (valorCuota <= 0) continue;
    const tasaAnual = n(cr.interes) / 100;
    const tasaPeriodo = cr.periodicidad === 1 ? Math.pow(1 + tasaAnual, 1 / 12) - 1 : Math.pow(1 + tasaAnual, 1 / 24) - 1;
    const seguroTasa = n(cr.cobro_seguro) === 0 ? n(cr.seguro) / 1_000_000 : 0;
    const totalCuotas = sinAbonos(cr.total_cuotas, cr.abonos);
    const corretajeCuota = totalCuotas > 0 ? redondear(n(cr.valor_corretaje) / totalCuotas, 2) : 0;
    let fechaActual = cr.fecha_ultimo_pago!;
    let periodo = sinAbonos(cr.ultimo_periodo, cr.abonos);

    for (let i = 0; i < 600 && saldo > 0.5; i++) {
      const fechaPago = siguienteFechaPago(fechaActual, cr.periodicidad);
      periodo++;
      const interesP = saldo * tasaPeriodo;
      const seguroP = saldo * seguroTasa;
      const cuotaP = Math.min(valorCuota, Math.ceil(saldo + interesP + seguroP));
      const capitalP = Math.max(0, cuotaP - interesP - seguroP);
      saldo = Math.max(0, saldo - capitalP);
      fechaActual = fechaPago;

      if (fechaPago > ff) break;
      const ym = fechaPago.slice(0, 7);
      const m = porMes.get(ym);
      if (!m) continue;

      const corr = Math.min(corretajeCuota, capitalP);
      const capitalNeto = capitalP - corr;
      m.cuota += cuotaP; m.capital += capitalNeto; m.intereses += interesP; m.seguro += seguroP; m.corretaje += corr;
      m.n_cuotas++; m.creditos.add(cr.consecutivo);
      detalle.push({
        consecutivo: cr.consecutivo, nombre_cliente: cr.nombre_cliente, nombre_pagaduria: cr.nombre_pagaduria,
        nombre_linea: cr.nombre_linea, periodo, fecha: fechaPago, ym, mes: etiquetaMes(ym),
        capital: redondear(capitalNeto), intereses: redondear(interesP), seguro: redondear(seguroP),
        corretaje: redondear(corr), cuota: redondear(cuotaP), saldo: redondear(saldo),
      });
    }
  }

  const global = new Set<number>();
  const tot = { cuota: 0, capital: 0, intereses: 0, seguro: 0, corretaje: 0, n_cuotas: 0, n_creditos: 0 };
  const filas: MesProyeccion[] = meses.map((ym) => {
    const m = porMes.get(ym)!;
    m.creditos.forEach((c) => global.add(c));
    tot.cuota += m.cuota; tot.capital += m.capital; tot.intereses += m.intereses; tot.seguro += m.seguro;
    tot.corretaje += m.corretaje; tot.n_cuotas += m.n_cuotas;
    return {
      ym, label: etiquetaMes(ym), cuota: redondear(m.cuota), capital: redondear(m.capital), intereses: redondear(m.intereses),
      seguro: redondear(m.seguro), corretaje: redondear(m.corretaje), n_cuotas: m.n_cuotas, creditos: m.creditos.size,
    };
  });
  tot.n_creditos = global.size;
  for (const k of ["cuota", "capital", "intereses", "seguro", "corretaje"] as const) tot[k] = redondear(tot[k]);
  return { por_mes: filas, totales: tot, detalle, fi, ff };
}

// ───────────────────────────── Informe final de mes ─────────────────────────────

export function rangoCierreMes(p: { fi?: string; ff?: string }) {
  const hoy = hoyBogota();
  return {
    fi: esFecha(p.fi) ? p.fi : inicioDeMes(hoy),
    ff: esFecha(p.ff) ? p.ff : sumarMesesFecha(hoy, 12),
  };
}

interface FilaCierreSql {
  consecutivo: number; nombre_cliente: string; tipo_pagaduria: string; id_pagaduria: string; nombre_pagaduria: string;
  nombre_linea: string; periodo: number; cuota: number; capital: number; intereses: number; seguro: number;
  saldo: number; corretaje: number; fecha_proyectada: string;
}

export async function cierreMes(fi: string, ff: string, tipoPag?: string | null, idPag?: string | null) {
  const [filas, abonos] = await Promise.all([
    rpc<FilaCierreSql[]>("inf_cierre_mes", { p_fi: fi, p_ff: ff, p_tipo_pag: tipoPag || null, p_id_pag: idPag || null }),
    abonosPorCredito(),
  ]);

  const porMes = new Map<string, TotalesMes & { creditos: Set<number> }>();
  const porPag = new Map<string, { tipo: string; id: string; nombre: string; total: number; corretaje: number; creditos: Set<number> }>();
  const global = new Set<number>();
  const g = { cuota: 0, capital: 0, intereses: 0, seguro: 0, corretaje: 0 };
  const detalle: CuotaProyectada[] = [];

  for (const r of filas) {
    const ym = r.fecha_proyectada.slice(0, 7);
    const cuota = n(r.cuota), int = n(r.intereses), seg = n(r.seguro), cor = n(r.corretaje);
    const cap = n(r.capital) - cor; // el corretaje se descuenta del capital
    if (!porMes.has(ym)) porMes.set(ym, { cuota: 0, capital: 0, intereses: 0, seguro: 0, corretaje: 0, n_cuotas: 0, creditos: new Set() });
    const m = porMes.get(ym)!;
    m.cuota += cuota; m.capital += cap; m.intereses += int; m.seguro += seg; m.corretaje += cor; m.n_cuotas++; m.creditos.add(r.consecutivo);

    const k = `${r.tipo_pagaduria}|${r.id_pagaduria}`;
    if (!porPag.has(k)) porPag.set(k, { tipo: r.tipo_pagaduria, id: r.id_pagaduria, nombre: r.nombre_pagaduria, total: 0, corretaje: 0, creditos: new Set() });
    const p = porPag.get(k)!;
    p.total += cuota; p.corretaje += cor; p.creditos.add(r.consecutivo);

    global.add(r.consecutivo);
    g.cuota += cuota; g.capital += cap; g.intereses += int; g.seguro += seg; g.corretaje += cor;
    detalle.push({
      consecutivo: r.consecutivo, nombre_cliente: r.nombre_cliente, nombre_pagaduria: r.nombre_pagaduria,
      nombre_linea: r.nombre_linea, periodo: sinAbonos(r.periodo, abonos.get(r.consecutivo)), fecha: r.fecha_proyectada, ym, mes: etiquetaMes(ym),
      cuota, capital: cap, intereses: int, seguro: seg, corretaje: cor, saldo: n(r.saldo),
    });
  }

  const porMesArr: MesProyeccion[] = [...porMes.keys()].sort().map((ym) => {
    const m = porMes.get(ym)!;
    return { ym, label: etiquetaMes(ym), cuota: m.cuota, capital: m.capital, intereses: m.intereses, seguro: m.seguro, corretaje: m.corretaje, n_cuotas: m.n_cuotas, creditos: m.creditos.size };
  });
  const porPagaduria = [...porPag.values()]
    .map((p) => ({ tipo: p.tipo, id: p.id, nombre: p.nombre, total: p.total, corretaje: p.corretaje, creditos: p.creditos.size }))
    .sort((a, b) => b.total - a.total);

  return {
    total_por_mes: porMesArr, por_pagaduria: porPagaduria, detalle,
    gran_total: g.cuota, gran_capital: g.capital, gran_intereses: g.intereses, gran_seguro: g.seguro, gran_corretaje: g.corretaje,
    n_creditos: global.size, n_cuotas: detalle.length, fi, ff,
  };
}

// ───────────────────────────── Filtros ─────────────────────────────

export interface PagaduriaFiltro { tipo: string; id: string; nombre: string }

export async function pagaduriasFiltro(): Promise<PagaduriaFiltro[]> {
  return rpc<PagaduriaFiltro[]>("inf_pagadurias");
}

/** "NIT|800129395-1" → { tipo, id } */
export function separarPagaduria(v?: string | null): { tipo: string | null; id: string | null } {
  if (!v || !v.includes("|")) return { tipo: null, id: null };
  const [tipo, ...resto] = v.split("|");
  return { tipo, id: resto.join("|") };
}
