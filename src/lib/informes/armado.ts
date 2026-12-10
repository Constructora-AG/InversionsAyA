import "server-only";
import { cop, hoyBogota, num, pct } from "@/lib/formato";
import { buscarInforme } from "./catalogo";
import {
  cierreMes, creditosEnMora, informeContable, informeContableDetalle, kpis, moraPorRango, pagaduriasFiltro,
  proximosAVencer, proyeccionCobros, rangoCierreMes, rangoProyeccion, rentabilidadPorLinea, resumenCartera,
  resumenMora, saldoCartera, separarPagaduria, tasaRecuperacion, type PagaduriaFiltro,
} from "./datos";
import { dmy, esFecha, inicioDeMes, MESES_LARGOS, sumarMeses } from "./fechas";

/**
 * Cada informe se describe una vez (cifras + tablas con columnas tipadas) y de esa
 * descripción salen la pantalla, el PDF y el Excel: las tres salidas no pueden divergir.
 */

export type TipoCol = "texto" | "moneda" | "numero" | "entero" | "pct" | "fecha";

export interface Col<T> {
  titulo: string;
  tipo?: TipoCol;
  valor: (f: T) => string | number | null | undefined;
  /** Peso relativo en el PDF. */
  ancho?: number;
  /** Solo en pantalla. */
  enlace?: (f: T) => string | null;
  tono?: (f: T) => "terracota" | "verde" | null;
}

export interface TablaInforme<T = unknown> {
  titulo?: string;
  nota?: string;
  columnas: Col<T>[];
  filas: T[];
  /** Títulos de columnas que se suman en la fila TOTAL. */
  totales?: string[];
  /** En pantalla se muestra plegada (detalle largo). */
  plegable?: boolean;
  vacio?: string;
}

export interface Cifra {
  rotulo: string;
  valor: string;
  nota?: string;
  tono?: "terracota" | "verde";
}

export interface InformeArmado {
  slug: string;
  titulo: string;
  subtitulo: string;
  cifras: Cifra[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tablas: TablaInforme<any>[];
  notas: string[];
  horizontal: boolean;
  archivo: string;
}

export type Parametros = Record<string, string | undefined>;

/** Formato para pantalla y PDF. */
export function formatear(v: string | number | null | undefined, tipo: TipoCol = "texto"): string {
  if (v === null || v === undefined || v === "") return "—";
  switch (tipo) {
    case "moneda": return cop(v);
    case "numero": return Number(v).toLocaleString("es-CO", { maximumFractionDigits: 2 });
    case "entero": return num(v);
    case "pct": return pct(v);
    case "fecha": return dmy(String(v));
    default: return String(v);
  }
}

/** Suma de una columna para la fila TOTAL. */
export function sumar<T>(t: TablaInforme<T>, c: Col<T>): number {
  return t.filas.reduce((a, f) => a + (Number(c.valor(f)) || 0), 0);
}

const rangoTexto = (fi: string, ff: string) => `Del ${dmy(fi)} al ${dmy(ff)}`;

function rangoContable(p: Parametros) {
  const hoy = hoyBogota();
  return { fi: esFecha(p.fi) ? p.fi : inicioDeMes(hoy), ff: esFecha(p.ff) ? p.ff : hoy };
}

const nombrePagaduria = (lista: PagaduriaFiltro[], tipo: string | null, id: string | null) =>
  lista.find((x) => x.tipo === tipo && x.id === id)?.nombre ?? null;

export async function armarInforme(slug: string, p: Parametros): Promise<InformeArmado | null> {
  const def = buscarInforme(slug);
  if (!def) return null;
  const base = { slug, titulo: def.nombre, notas: [] as string[], horizontal: false };
  const hoy = hoyBogota();

  switch (slug) {
    // ─────────────────────────────────────────────────────────── KPIs
    case "kpis": {
      const k = await kpis();
      const pctMora = k.cartera_total > 0 ? (k.mora.saldo / k.cartera_total) * 100 : 0;
      const r = k.recuperacion_mes;
      return {
        ...base,
        subtitulo: `Corte al ${dmy(hoy)}`,
        archivo: `kpis_${hoy}`,
        cifras: [
          { rotulo: "Cartera activa", valor: cop(k.cartera_total), nota: `${num(k.creditos_activos)} créditos activos` },
          { rotulo: "Cartera en mora", valor: cop(k.mora.saldo), nota: `${num(k.mora.cantidad)} créditos · ${pctMora.toFixed(1)} % de la cartera`, tono: "terracota" },
          { rotulo: "Próximos a vencer (30 días)", valor: num(k.proximos_vencer), nota: "créditos con cuota próxima" },
          { rotulo: `Recuperación ${MESES_LARGOS[r.mes - 1]} ${r.anio}`, valor: pct(r.tasa_recuperacion), nota: `${cop(r.capital_recuperado)} de ${cop(r.cartera_inicial)}`, tono: "verde" },
        ],
        tablas: [
          {
            titulo: "Mora por rangos de días",
            columnas: [
              { titulo: "Rango", valor: (f) => f.label, ancho: 3 },
              { titulo: "Créditos", tipo: "entero", valor: (f) => f.cantidad, ancho: 1 },
              { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo, ancho: 2 },
            ],
            filas: k.mora_por_rango,
            totales: ["Créditos", "Saldo"],
          },
          tablaProximos(k.detalle_vencer),
        ],
      };
    }

    // ─────────────────────────────────────────────────────────── Resumen de cartera
    case "cartera": {
      const estados = await resumenCartera();
      const activos = estados.filter((e) => [2, 3, 4].includes(e.estado));
      return {
        ...base,
        subtitulo: `Corte al ${dmy(hoy)}`,
        archivo: `resumen_cartera_${hoy}`,
        cifras: [
          { rotulo: "Créditos registrados", valor: num(estados.reduce((a, e) => a + e.cantidad, 0)) },
          { rotulo: "Monto total desembolsado", valor: cop(estados.reduce((a, e) => a + e.monto, 0)) },
          { rotulo: "Créditos activos", valor: num(activos.reduce((a, e) => a + e.cantidad, 0)), nota: "desembolsado, cobro cartera o jurídico" },
          { rotulo: "Monto activo", valor: cop(activos.reduce((a, e) => a + e.monto, 0)), tono: "verde" },
        ],
        tablas: [
          {
            titulo: "Créditos por estado",
            columnas: [
              { titulo: "Estado", valor: (f) => f.label, ancho: 3, enlace: (f) => (f.cantidad ? `/panel/creditos?estado=todos` : null) },
              { titulo: "Créditos", tipo: "entero", valor: (f) => f.cantidad, ancho: 1 },
              { titulo: "Monto", tipo: "moneda", valor: (f) => f.monto, ancho: 2 },
            ],
            filas: estados,
            totales: ["Créditos", "Monto"],
          },
        ],
        notas: ["Monto = suma del monto solicitado (desembolsado) de los créditos en cada estado."],
      };
    }

    // ─────────────────────────────────────────────────────────── Saldo de cartera
    case "saldo-cartera": {
      const filas = await saldoCartera();
      const s = (k: "saldo_actual" | "corretaje_pendiente" | "saldo_neto") => filas.reduce((a, f) => a + f[k], 0);
      return {
        ...base,
        horizontal: true,
        subtitulo: `Créditos activos con saldo · corte al ${dmy(hoy)}`,
        archivo: `saldo_cartera_${hoy}`,
        cifras: [
          { rotulo: "Créditos con saldo", valor: num(filas.length) },
          { rotulo: "Saldo de cartera", valor: cop(s("saldo_actual")) },
          { rotulo: "Corretaje pendiente", valor: cop(s("corretaje_pendiente")) },
          { rotulo: "Saldo neto", valor: cop(s("saldo_neto")), tono: "verde" },
        ],
        tablas: [
          {
            columnas: [
              { titulo: "Crédito", valor: (f) => `#${f.consecutivo}`, ancho: 0.8, enlace: (f) => `/panel/creditos/${f.consecutivo}` },
              { titulo: "Cliente", valor: (f) => f.nombre_cliente, ancho: 3 },
              { titulo: "Identificación", valor: (f) => `${f.tipo_cliente} ${f.id_cliente}`, ancho: 1.6 },
              { titulo: "Pagaduría", valor: (f) => f.nombre_pagaduria, ancho: 2.4 },
              { titulo: "Desembolso", tipo: "fecha", valor: (f) => f.fecha_desembolso, ancho: 1.2 },
              { titulo: "Monto", tipo: "moneda", valor: (f) => f.monto_solicitado, ancho: 1.5 },
              { titulo: "Tasa EA", tipo: "pct", valor: (f) => f.interes, ancho: 1 },
              { titulo: "Cuotas", valor: (f) => `${f.cuotas_pagadas}/${f.tiempo_meses}`, ancho: 0.8 },
              { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo_actual, ancho: 1.5 },
              { titulo: "Corretaje pend.", tipo: "moneda", valor: (f) => f.corretaje_pendiente, ancho: 1.4 },
              { titulo: "Saldo neto", tipo: "moneda", valor: (f) => f.saldo_neto, ancho: 1.5 },
              { titulo: "Último pago", tipo: "fecha", valor: (f) => f.fecha_ultimo_pago, ancho: 1.2 },
              { titulo: "Próxima cuota", tipo: "fecha", valor: (f) => f.proxima_cuota, ancho: 1.2 },
              { titulo: "Días mora", tipo: "entero", valor: (f) => f.dias_mora, ancho: 0.8, tono: (f) => (f.dias_mora > 0 ? "terracota" : null) },
              { titulo: "Estado", valor: (f) => f.estado_texto, ancho: 1.3 },
            ],
            filas,
            totales: ["Monto", "Saldo", "Corretaje pend.", "Saldo neto"],
          },
        ],
        notas: [
          "Corretaje pendiente = valor del corretaje ÷ cuotas del plan × cuotas restantes (redondeado).",
          "Días de mora = días desde el último pago menos el plazo de mora (15 días quincenal, 31 mensual, o el propio de la pagaduría).",
        ],
      };
    }

    // ─────────────────────────────────────────────────────────── Cartera en mora
    case "mora": {
      const mora = await creditosEnMora();
      const r = await resumenMora(mora);
      const prom = mora.length ? mora.reduce((a, c) => a + c.dias_mora, 0) / mora.length : 0;
      return {
        ...base,
        horizontal: true,
        subtitulo: `Corte al ${dmy(hoy)}`,
        archivo: `cartera_mora_${hoy}`,
        cifras: [
          { rotulo: "Créditos en mora", valor: num(r.cantidad), tono: "terracota" },
          { rotulo: "Saldo en mora", valor: cop(r.saldo), tono: "terracota" },
          { rotulo: "Días de mora promedio", valor: num(prom) },
          { rotulo: "Mayor atraso", valor: mora.length ? `${num(mora[0].dias_mora)} días` : "—" },
        ],
        tablas: [
          {
            columnas: [
              { titulo: "Crédito", valor: (f) => `#${f.consecutivo}`, ancho: 0.8, enlace: (f) => `/panel/creditos/${f.consecutivo}` },
              { titulo: "Cliente", valor: (f) => f.nombre_cliente, ancho: 3 },
              { titulo: "Identificación", valor: (f) => `${f.tipo_cliente} ${f.id_cliente}`, ancho: 1.6 },
              { titulo: "Pagaduría", valor: (f) => f.nombre_pagaduria, ancho: 2.4 },
              { titulo: "Línea", valor: (f) => f.nombre_linea, ancho: 2.4 },
              { titulo: "Monto", tipo: "moneda", valor: (f) => f.monto_solicitado, ancho: 1.4 },
              { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo_actual, ancho: 1.4 },
              { titulo: "Cuotas", valor: (f) => `${f.ultimo_periodo}/${f.tiempo_meses}`, ancho: 0.8 },
              { titulo: "Último pago", tipo: "fecha", valor: (f) => f.fecha_ultimo_pago, ancho: 1.2 },
              { titulo: "Días mora", tipo: "entero", valor: (f) => f.dias_mora, ancho: 0.9, tono: () => "terracota" },
              { titulo: "Estado", valor: (f) => f.estado_texto, ancho: 1.3 },
            ],
            filas: mora,
            totales: ["Monto", "Saldo"],
            vacio: "No hay créditos en mora.",
          },
        ],
        notas: ["Días de mora = días desde el último pago registrado menos el plazo de mora (15 días quincenal, 31 mensual, o el propio de la pagaduría)."],
      };
    }

    // ─────────────────────────────────────────────────────────── Mora por rangos
    case "mora-rangos": {
      const rangos = await moraPorRango();
      const total = rangos.reduce((a, r) => a + r.saldo, 0);
      return {
        ...base,
        subtitulo: `Corte al ${dmy(hoy)}`,
        archivo: `mora_por_rango_${hoy}`,
        cifras: rangos.map((r, i) => ({ rotulo: r.label, valor: cop(r.saldo), nota: `${num(r.cantidad)} créditos`, tono: i >= 2 ? "terracota" as const : undefined })),
        tablas: [
          {
            columnas: [
              { titulo: "Rango", valor: (f) => f.label, ancho: 3 },
              { titulo: "Créditos", tipo: "entero", valor: (f) => f.cantidad, ancho: 1 },
              { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo, ancho: 2 },
              { titulo: "% del saldo en mora", tipo: "pct", valor: (f) => (total > 0 ? (f.saldo / total) * 100 : 0), ancho: 1.5 },
            ],
            filas: rangos,
            totales: ["Créditos", "Saldo", "% del saldo en mora"],
          },
        ],
        notas: ["Los días cuentan después del plazo de mora desde el último pago (15 días quincenal, 31 mensual, o el propio de la pagaduría)."],
      };
    }

    // ─────────────────────────────────────────────────────────── Próximos a vencer
    case "proximos-vencer": {
      const dias = [7, 15, 30, 60, 90].includes(Number(p.dias)) ? Number(p.dias) : 30;
      const filas = await proximosAVencer(dias);
      return {
        ...base,
        subtitulo: `Cuotas que vencen entre el ${dmy(hoy)} y los próximos ${dias} días`,
        archivo: `proximos_vencer_${dias}d_${hoy}`,
        cifras: [
          { rotulo: "Créditos", valor: num(filas.length) },
          { rotulo: "Saldo de esos créditos", valor: cop(filas.reduce((a, f) => a + f.saldo, 0)) },
        ],
        tablas: [tablaProximos(filas)],
        notas: ["Vencimiento = fecha del último pago + 15 días (quincenal) o + 30 días (mensual)."],
      };
    }

    // ─────────────────────────────────────────────────────────── Proyección de cobros
    case "proyeccion": {
      const rango = rangoProyeccion(p);
      const d = await proyeccionCobros(rango.fi, rango.ff);
      return {
        ...base,
        horizontal: true,
        subtitulo: `${rangoTexto(d.fi, d.ff)}${rango.meses ? ` · ${rango.meses} meses` : ""}`,
        archivo: `proyeccion_cobros_${d.fi}_${d.ff}`,
        cifras: [
          { rotulo: "Recaudo proyectado", valor: cop(d.totales.cuota), tono: "verde" },
          { rotulo: "Capital", valor: cop(d.totales.capital) },
          { rotulo: "Intereses", valor: cop(d.totales.intereses) },
          { rotulo: "Créditos · cuotas", valor: `${num(d.totales.n_creditos)} · ${num(d.totales.n_cuotas)}` },
        ],
        tablas: [
          tablaMeses("Por mes", d.por_mes),
          { ...tablaDetalle(d.detalle), titulo: "Detalle por cuota", plegable: true },
        ],
        notas: [
          "Simulación cuota a cuota desde el último pago de cada crédito activo: tasa del período sobre el saldo, cuota = valor de la cuota (la última se ajusta al saldo).",
          "Fechas: quincenal el 15 y el último día de cada mes; mensual el último día del mes.",
          "El corretaje por cuota (corretaje ÷ cuotas del plan) se descuenta del capital: capital + intereses + seguro + corretaje = cuota.",
        ],
      };
    }

    // ─────────────────────────────────────────────────────────── Informe final de mes
    case "cierre-mes": {
      const { fi, ff } = rangoCierreMes(p);
      const pag = separarPagaduria(p.pag);
      const [d, lista] = await Promise.all([cierreMes(fi, ff, pag.tipo, pag.id), pagaduriasFiltro()]);
      const nombre = nombrePagaduria(lista, pag.tipo, pag.id);
      return {
        ...base,
        horizontal: true,
        subtitulo: `${rangoTexto(fi, ff)}${nombre ? ` · ${nombre}` : ""}`,
        archivo: `informe_final_mes_${fi}_${ff}`,
        cifras: [
          { rotulo: "Recaudo proyectado", valor: cop(d.gran_total), tono: "verde" },
          { rotulo: "Capital", valor: cop(d.gran_capital) },
          { rotulo: "Intereses", valor: cop(d.gran_intereses) },
          { rotulo: "Corretaje", valor: cop(d.gran_corretaje) },
          { rotulo: "Créditos · cuotas", valor: `${num(d.n_creditos)} · ${num(d.n_cuotas)}` },
        ],
        tablas: [
          tablaMeses("Recaudo proyectado por mes", d.total_por_mes),
          {
            titulo: "Por pagaduría",
            columnas: [
              { titulo: "Pagaduría", valor: (f) => f.nombre, ancho: 4 },
              { titulo: "Créditos", tipo: "entero", valor: (f) => f.creditos, ancho: 1 },
              { titulo: "Corretaje", tipo: "moneda", valor: (f) => f.corretaje, ancho: 1.6 },
              { titulo: "Total proyectado", tipo: "moneda", valor: (f) => f.total, ancho: 1.8 },
            ],
            filas: d.por_pagaduria,
            totales: ["Corretaje", "Total proyectado"],
          },
          { ...tablaDetalle(d.detalle), titulo: "Detalle por cuota", plegable: true },
        ],
        notas: [
          "Toma las cuotas pendientes del plan de pagos (períodos posteriores al último pago) y las fecha desde el último pago real + 15 días (quincenal) o + 30 días (mensual) por cuota.",
          "El corretaje por cuota se descuenta del capital: capital + intereses + seguro + corretaje = cuota.",
        ],
      };
    }

    // ─────────────────────────────────────────────────────────── Informe contable
    case "contable": {
      const { fi, ff } = rangoContable(p);
      const pag = separarPagaduria(p.pag);
      const [resumen, lista] = await Promise.all([informeContable(fi, ff), pagaduriasFiltro()]);
      const nombre = nombrePagaduria(lista, pag.tipo, pag.id);
      const conDetalle = !!(pag.tipo && pag.id);
      const detalle = conDetalle ? await informeContableDetalle(fi, ff, pag.tipo, pag.id) : [];
      const t = (k: "capital" | "intereses" | "seguros" | "corretaje_mensual" | "total_cuotas") => resumen.reduce((a, f) => a + f[k], 0);
      const q = (f: { tipo_pagaduria: string; id_pagaduria: string }) =>
        `/panel/informes/contable?${new URLSearchParams({ fi, ff, pag: `${f.tipo_pagaduria}|${f.id_pagaduria}` })}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tablas: TablaInforme<any>[] = [];
      if (!conDetalle) {
        tablas.push({
          titulo: "Resumen por pagaduría",
          nota: "Haga clic en una pagaduría para ver el detalle de sus pagos.",
          columnas: [
            { titulo: "Pagaduría", valor: (f: (typeof resumen)[number]) => f.nombre_pagaduria, ancho: 3.5, enlace: q },
            { titulo: "Créditos", tipo: "entero", valor: (f: (typeof resumen)[number]) => f.cantidad_creditos, ancho: 1 },
            { titulo: "Capital", tipo: "moneda", valor: (f: (typeof resumen)[number]) => f.capital, ancho: 1.6 },
            { titulo: "Intereses", tipo: "moneda", valor: (f: (typeof resumen)[number]) => f.intereses, ancho: 1.6 },
            { titulo: "Seguros", tipo: "moneda", valor: (f: (typeof resumen)[number]) => f.seguros, ancho: 1.4 },
            { titulo: "Corretaje", tipo: "moneda", valor: (f: (typeof resumen)[number]) => f.corretaje_mensual, ancho: 1.5 },
            { titulo: "Total cuotas", tipo: "moneda", valor: (f: (typeof resumen)[number]) => f.total_cuotas, ancho: 1.7 },
          ],
          filas: resumen,
          totales: ["Créditos", "Capital", "Intereses", "Seguros", "Corretaje", "Total cuotas"],
          vacio: "No hay pagos en el período.",
        } satisfies TablaInforme<(typeof resumen)[number]>);
      } else {
        tablas.push(tablaContableDetalle(detalle, `Pagos de ${nombre ?? "la pagaduría"}`));
      }
      const totalDet = (k: "capital" | "intereses" | "amortizacion_cuota" | "corretaje_mensual") => detalle.reduce((a, f) => a + f[k], 0);
      return {
        ...base,
        horizontal: true,
        subtitulo: `${rangoTexto(fi, ff)}${nombre ? ` · ${nombre}` : ""}`,
        archivo: `informe_contable_${fi}_${ff}${conDetalle ? "_detalle" : ""}`,
        cifras: conDetalle
          ? [
              { rotulo: "Total cuotas", valor: cop(totalDet("amortizacion_cuota")), tono: "verde" },
              { rotulo: "Capital", valor: cop(totalDet("capital")) },
              { rotulo: "Intereses", valor: cop(totalDet("intereses")) },
              { rotulo: "Corretaje", valor: cop(totalDet("corretaje_mensual")) },
            ]
          : [
              { rotulo: "Total cuotas", valor: cop(t("total_cuotas")), tono: "verde" },
              { rotulo: "Capital", valor: cop(t("capital")) },
              { rotulo: "Intereses", valor: cop(t("intereses")) },
              { rotulo: "Corretaje", valor: cop(t("corretaje_mensual")) },
            ],
        tablas,
        notas: [
          "Corretaje por pago = valor del corretaje ÷ cuotas del crédito (cuotas pagadas si el crédito terminó; si no, cuotas del plan).",
          "Capital neto = cuota − intereses − seguro − corretaje, de modo que capital + intereses + seguros + corretaje = total cuotas.",
        ],
      };
    }

    // ─────────────────────────────────────────────────────────── Rentabilidad
    case "rentabilidad": {
      const filas = await rentabilidadPorLinea();
      const sum = (k: "intereses_cobrados" | "seguros_cobrados" | "monto_total") => filas.reduce((a, f) => a + f[k], 0);
      return {
        ...base,
        subtitulo: `Créditos no pendientes ni anulados · corte al ${dmy(hoy)}`,
        archivo: `rentabilidad_linea_${hoy}`,
        cifras: [
          { rotulo: "Intereses cobrados", valor: cop(sum("intereses_cobrados")), tono: "verde" },
          { rotulo: "Seguros cobrados", valor: cop(sum("seguros_cobrados")) },
          { rotulo: "Monto desembolsado", valor: cop(sum("monto_total")) },
          { rotulo: "Rendimiento sobre lo desembolsado", valor: pct(sum("monto_total") > 0 ? (sum("intereses_cobrados") / sum("monto_total")) * 100 : 0) },
        ],
        tablas: [
          {
            columnas: [
              { titulo: "Línea de crédito", valor: (f) => f.linea, ancho: 4 },
              { titulo: "Créditos", tipo: "entero", valor: (f) => f.cantidad_creditos, ancho: 1 },
              { titulo: "Monto desembolsado", tipo: "moneda", valor: (f) => f.monto_total, ancho: 1.8 },
              { titulo: "Intereses cobrados", tipo: "moneda", valor: (f) => f.intereses_cobrados, ancho: 1.8 },
              { titulo: "Seguros cobrados", tipo: "moneda", valor: (f) => f.seguros_cobrados, ancho: 1.6 },
              { titulo: "Ingresos", tipo: "moneda", valor: (f) => f.intereses_cobrados + f.seguros_cobrados, ancho: 1.8 },
            ],
            filas,
            totales: ["Créditos", "Monto desembolsado", "Intereses cobrados", "Seguros cobrados", "Ingresos"],
          },
        ],
        notas: [
          "Corrección frente al sistema anterior: el «monto total» se sumaba una vez por cada pago del crédito (inflado). Aquí se suma una sola vez por crédito.",
        ],
      };
    }

    // ─────────────────────────────────────────────────────────── Tasa de recuperación
    case "recuperacion": {
      const ym = /^\d{4}-\d{2}$/.test(p.mes ?? "") ? p.mes! : hoy.slice(0, 7);
      const [anio, mes] = ym.split("-").map(Number);
      const actual = await tasaRecuperacion(mes, anio);
      // Últimos 12 meses hasta el mes elegido, para ver la tendencia.
      const inicio = sumarMeses(`${ym}-01`, -11);
      const historico = await Promise.all(
        Array.from({ length: 12 }, (_, i) => sumarMeses(inicio, i)).map((f) => tasaRecuperacion(+f.slice(5, 7), +f.slice(0, 4))),
      );
      return {
        ...base,
        subtitulo: `${MESES_LARGOS[mes - 1]} de ${anio}`,
        archivo: `tasa_recuperacion_${ym}`,
        cifras: [
          { rotulo: "Tasa de recuperación", valor: pct(actual.tasa_recuperacion), tono: "verde" },
          { rotulo: "Capital recuperado", valor: cop(actual.capital_recuperado) },
          { rotulo: "Cartera activa al inicio", valor: cop(actual.cartera_inicial) },
        ],
        tablas: [
          {
            titulo: "Últimos 12 meses",
            columnas: [
              { titulo: "Mes", valor: (f) => `${MESES_LARGOS[f.mes - 1]} ${f.anio}`, ancho: 2 },
              { titulo: "Cartera al inicio", tipo: "moneda", valor: (f) => f.cartera_inicial, ancho: 2 },
              { titulo: "Capital recuperado", tipo: "moneda", valor: (f) => f.capital_recuperado, ancho: 2 },
              { titulo: "Tasa", tipo: "pct", valor: (f) => f.tasa_recuperacion, ancho: 1 },
            ],
            filas: historico.reverse(),
          },
        ],
        notas: [
          "Tasa = capital recuperado en el mes ÷ saldo de la cartera activa (último pago anterior al inicio del mes) × 100.",
          "Como en el sistema anterior, la cartera inicial considera los créditos que hoy siguen activos.",
        ],
      };
    }
  }
  return null;
}

// ───────────────────────────── Tablas reutilizables ─────────────────────────────

function tablaProximos(filas: Awaited<ReturnType<typeof proximosAVencer>>): TablaInforme<(typeof filas)[number]> {
  return {
    titulo: "Próximos a vencer",
    columnas: [
      { titulo: "Crédito", valor: (f) => `#${f.consecutivo}`, ancho: 0.8, enlace: (f) => `/panel/creditos/${f.consecutivo}` },
      { titulo: "Cliente", valor: (f) => f.nombre_cliente, ancho: 3 },
      { titulo: "Pagaduría", valor: (f) => f.nombre_pagaduria, ancho: 2.5 },
      { titulo: "Cuotas", valor: (f) => `${Math.max(0, f.ultima_cuota - 1)}/${f.tiempo_meses}`, ancho: 0.8 },
      { titulo: "Último pago", tipo: "fecha", valor: (f) => f.fecha_ultimo_pago, ancho: 1.2 },
      { titulo: "Vence", tipo: "fecha", valor: (f) => f.fecha_vence, ancho: 1.2 },
      { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo, ancho: 1.5 },
    ],
    filas,
    totales: ["Saldo"],
    vacio: "No hay cuotas por vencer en ese plazo.",
  };
}

function tablaMeses(titulo: string, filas: Awaited<ReturnType<typeof proyeccionCobros>>["por_mes"]): TablaInforme<(typeof filas)[number]> {
  return {
    titulo,
    columnas: [
      { titulo: "Mes", valor: (f) => f.label, ancho: 1.3 },
      { titulo: "Créditos", tipo: "entero", valor: (f) => f.creditos, ancho: 0.9 },
      { titulo: "Cuotas", tipo: "entero", valor: (f) => f.n_cuotas, ancho: 0.9 },
      { titulo: "Capital", tipo: "moneda", valor: (f) => f.capital, ancho: 1.6 },
      { titulo: "Intereses", tipo: "moneda", valor: (f) => f.intereses, ancho: 1.6 },
      { titulo: "Seguro", tipo: "moneda", valor: (f) => f.seguro, ancho: 1.3 },
      { titulo: "Corretaje", tipo: "moneda", valor: (f) => f.corretaje, ancho: 1.4 },
      { titulo: "Total cuota", tipo: "moneda", valor: (f) => f.cuota, ancho: 1.7 },
    ],
    filas,
    totales: ["Cuotas", "Capital", "Intereses", "Seguro", "Corretaje", "Total cuota"],
    vacio: "No hay cuotas proyectadas en el rango.",
  };
}

function tablaDetalle(filas: Awaited<ReturnType<typeof proyeccionCobros>>["detalle"]): TablaInforme<(typeof filas)[number]> {
  return {
    columnas: [
      { titulo: "Mes", valor: (f) => f.mes, ancho: 0.9 },
      { titulo: "Fecha", tipo: "fecha", valor: (f) => f.fecha, ancho: 1.1 },
      { titulo: "Crédito", valor: (f) => `#${f.consecutivo}`, ancho: 0.8, enlace: (f) => `/panel/creditos/${f.consecutivo}` },
      { titulo: "Cliente", valor: (f) => f.nombre_cliente, ancho: 2.8 },
      { titulo: "Pagaduría", valor: (f) => f.nombre_pagaduria, ancho: 2.2 },
      { titulo: "Cuota n.º", tipo: "entero", valor: (f) => f.periodo, ancho: 0.7 },
      { titulo: "Capital", tipo: "moneda", valor: (f) => f.capital, ancho: 1.3 },
      { titulo: "Intereses", tipo: "moneda", valor: (f) => f.intereses, ancho: 1.3 },
      { titulo: "Seguro", tipo: "moneda", valor: (f) => f.seguro, ancho: 1.1 },
      { titulo: "Corretaje", tipo: "moneda", valor: (f) => f.corretaje, ancho: 1.2 },
      { titulo: "Cuota", tipo: "moneda", valor: (f) => f.cuota, ancho: 1.3 },
      { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo, ancho: 1.3 },
    ],
    filas,
    totales: ["Capital", "Intereses", "Seguro", "Corretaje", "Cuota"],
  };
}

export function tablaContableDetalle(filas: Awaited<ReturnType<typeof informeContableDetalle>>, titulo: string): TablaInforme<(typeof filas)[number]> {
  return {
    titulo,
    columnas: [
      { titulo: "Pagaduría", valor: (f) => f.nombre_pagaduria, ancho: 2.2 },
      { titulo: "Crédito", valor: (f) => `#${f.consecutivo}`, ancho: 0.8, enlace: (f) => `/panel/creditos/${f.consecutivo}` },
      { titulo: "Cliente", valor: (f) => f.nombre_cliente, ancho: 2.8 },
      { titulo: "Fecha", tipo: "fecha", valor: (f) => f.fecha, ancho: 1.1 },
      { titulo: "Cuota n.º", tipo: "entero", valor: (f) => f.periodo, ancho: 0.7 },
      { titulo: "Capital", tipo: "moneda", valor: (f) => f.capital, ancho: 1.3 },
      { titulo: "Intereses", tipo: "moneda", valor: (f) => f.intereses, ancho: 1.3 },
      { titulo: "Seguro", tipo: "moneda", valor: (f) => f.seguro, ancho: 1.1 },
      { titulo: "Corretaje", tipo: "moneda", valor: (f) => f.corretaje_mensual, ancho: 1.2 },
      { titulo: "Total cuota", tipo: "moneda", valor: (f) => f.amortizacion_cuota, ancho: 1.3 },
      { titulo: "Saldo", tipo: "moneda", valor: (f) => f.saldo, ancho: 1.3 },
    ],
    filas,
    totales: ["Capital", "Intereses", "Seguro", "Corretaje", "Total cuota"],
    vacio: "No hay pagos de esta pagaduría en el período.",
  };
}

/** Para exportar el contable completo (resumen + detalle de todas las pagadurías), como el original. */
export async function detalleContableCompleto(p: Parametros) {
  const { fi, ff } = rangoContable(p);
  return tablaContableDetalle(await informeContableDetalle(fi, ff), "Detalle de pagos");
}

export { pagaduriasFiltro, rangoContable };
