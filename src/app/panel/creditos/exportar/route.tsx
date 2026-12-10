import { Document } from "@react-pdf/renderer";
import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { aFecha, responderExcel, type ColumnaExcel } from "@/lib/excel";
import { Hoja, responderPdf, TablaPdf } from "@/lib/pdf/base";
import { cop, ESTADOS_CREDITO, fecha, hoyBogota, PERIODICIDAD } from "@/lib/formato";
import { carteraAFecha } from "@/lib/finanzas/proyeccion";
import { describirFiltros, leerFiltros } from "@/lib/documentos/filtros";
import { noAutorizado, todas } from "@/lib/documentos/datos";
import { ESTADO_SALDADO, SALDO_RESIDUAL_MAXIMO } from "@/lib/creditos/saldado";
import { idsResiduales } from "@/lib/creditos/saldar";
import { sinAbonos } from "@/lib/creditos/abonos";

/**
 * Exportaciones de créditos (presentadores/creditos.php):
 *  ?tipo=todos&formato=pdf|xlsx  → exportacion_todos / exportar_excel_todos (por pagaduría y fecha del crédito)
 *  ?tipo=salidas                 → exportar_excel_salidas_todos (desembolsos, estados 2–5)
 *  ?tipo=cartera&fecha_cartera=  → exportar_excel_cartera_todos (cartera por edades a una fecha)
 */
interface R {
  consecutivo: number; estado: number; fecha: string; fecha_desembolso: string | null; ultima_cuota: number;
  tipo_cliente: string; id_cliente: string; cliente: string; tipo_pagaduria: string; id_pagaduria: string; pagaduria: string; linea: string;
  monto_solicitado: number; tiempo_meses: number; interes: number; corretaje: number; fianza: number; seguro: number; cobro_seguro: number;
  periodicidad: number; directo: number; valor_pagare: number; valor_cuota: number; valor_corretaje: number; valor_fianza: number;
  nombre_banco: string | null; cuenta: string; tipo_cuenta: number;
  tipo_corretaje: string; id_corretaje: string; tercero_corretaje: string | null;
  tipo_fianza: string; id_fianza: string; tercero_fianza: string | null;
  tipo_seguro: string; id_seguro: string; tercero_seguro: string | null;
  abonos_extraordinarios: number;
}

/**
 * Plazo y última cuota en cuotas reales: los abonos extraordinarios ocupan un período interno
 * pero no son cuotas (ver lib/creditos/abonos).
 */
const enCuotas = (r: R): R => ({
  ...r,
  tiempo_meses: sinAbonos(r.tiempo_meses, r.abonos_extraordinarios),
  ultima_cuota: sinAbonos(r.ultima_cuota, r.abonos_extraordinarios),
});

const COBRO = ["Cuota", "Variable", "Fijo"];
const ESTADO_CORTO: Record<number, string> = { 0: "Pendiente", 1: "D. Recibidos", 2: "Desembolsado", 3: "C. Cartera", 4: "C. Judicial", 5: "Terminado", 6: "Anulado", 7: "Saldado" };
const TCUENTA: Record<number, string> = { 1: "Ahorros", 2: "Corriente" };
const em = (ea: number) => Math.round((Math.pow(1 + ea / 100, 1 / 12) - 1) * 100 * 100) / 100;

export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || !u.puede("credito_ver")) return noAutorizado();
  const q = new URL(req.url).searchParams;
  const tipo = q.get("tipo") ?? "todos";
  const f = leerFiltros(req.url);
  const hoy = hoyBogota().replace(/-/g, "");

  if (tipo === "todos") {
    const filas = (await todas<R>((a, b) => {
      let c = db().from("v_reporte_creditos").select("*").gte("fecha", f.desde).lte("fecha", f.hasta);
      if (f.tipoPagaduria) c = c.eq("tipo_pagaduria", f.tipoPagaduria).eq("id_pagaduria", f.idPagaduria!);
      return c.order("consecutivo", { ascending: false }).range(a, b);
    })).map(enCuotas);
    const nombrePag = f.tipoPagaduria ? filas[0]?.pagaduria ?? null : null;

    if (q.get("formato") === "pdf") {
      const empresa = await obtenerEmpresa();
      return responderPdf(
        <Document title="Créditos">
          <Hoja empresa={empresa} horizontal titulo="CRÉDITOS" subtitulo={`${describirFiltros(f, nombrePag)} · ${filas.length} créditos`}>
            <TablaPdf
              columnas={[
                { titulo: "Tipo", ancho: 0.6, valor: (r: R) => r.tipo_cliente },
                { titulo: "ID", ancho: 1.2, valor: (r) => r.id_cliente },
                { titulo: "Nombre", ancho: 2.6, valor: (r) => r.cliente },
                { titulo: "#", ancho: 0.6, derecha: true, valor: (r) => String(r.consecutivo) },
                { titulo: "Fecha", ancho: 1.1, valor: (r) => fecha(r.fecha) },
                { titulo: "Desembolso", ancho: 1.1, valor: (r) => (r.estado >= 2 && r.estado !== 6 ? fecha(r.fecha_desembolso) : "—") },
                { titulo: "Monto", ancho: 1.3, derecha: true, valor: (r) => cop(r.monto_solicitado) },
                { titulo: "Seguro", ancho: 1, derecha: true, valor: (r) => (r.cobro_seguro === 2 ? cop(r.seguro) : String(Number(r.seguro))) },
                { titulo: "Período", ancho: 1, valor: (r) => `${r.tiempo_meses} · ${PERIODICIDAD[r.periodicidad]}` },
                { titulo: "U. cuota", ancho: 0.7, derecha: true, valor: (r) => String(r.ultima_cuota - 1) },
                { titulo: "V. cuota", ancho: 1.2, derecha: true, valor: (r) => cop(r.valor_cuota) },
                { titulo: "V. pagaré", ancho: 1.3, derecha: true, valor: (r) => cop(r.valor_pagare) },
                { titulo: "Directo", ancho: 0.7, valor: (r) => (r.directo ? "Sí" : "No") },
                { titulo: "Estado", ancho: 1.3, valor: (r) => ESTADOS_CREDITO[r.estado]?.nombre ?? String(r.estado) },
              ]}
              filas={filas}
              total={["", "", "TOTAL", "", "", "", cop(filas.reduce((a, r) => a + Number(r.monto_solicitado), 0)), "", "", "", "", cop(filas.reduce((a, r) => a + Number(r.valor_pagare), 0)), "", ""]}
            />
          </Hoja>
        </Document>,
        `Creditos_${hoy}.pdf`,
      );
    }

    const columnas: ColumnaExcel<R>[] = [
      { titulo: "Tipo", valor: (r) => r.tipo_cliente },
      { titulo: "ID", valor: (r) => r.id_cliente },
      { titulo: "Nombre", valor: (r) => r.cliente, ancho: 36 },
      { titulo: "Consecutivo", valor: (r) => r.consecutivo, formato: "numero" },
      { titulo: "Fecha", valor: (r) => r.fecha, formato: "fecha" },
      { titulo: "Fecha Desembolso", valor: (r) => (r.estado >= 2 && r.estado !== 6 ? r.fecha_desembolso : null), formato: "fecha" },
      { titulo: "Monto", valor: (r) => r.monto_solicitado, formato: "moneda", ancho: 14 },
      { titulo: "Interes (EA)", valor: (r) => r.interes, formato: "numero" },
      { titulo: "Fianza", valor: (r) => r.fianza, formato: "numero" },
      { titulo: "Corretaje", valor: (r) => r.corretaje, formato: "numero" },
      { titulo: "Seguro", valor: (r) => r.seguro, formato: "numero" },
      { titulo: "Cobro Seguro", valor: (r) => COBRO[r.cobro_seguro] ?? "" },
      { titulo: "Tiempo", valor: (r) => r.tiempo_meses, formato: "numero" },
      { titulo: "Período", valor: (r) => PERIODICIDAD[r.periodicidad] },
      { titulo: "Última Cuota", valor: (r) => r.ultima_cuota - 1, formato: "numero" },
      { titulo: "Valor Cuota", valor: (r) => r.valor_cuota, formato: "moneda", ancho: 14 },
      { titulo: "Valor Pagaré", valor: (r) => r.valor_pagare, formato: "moneda", ancho: 14 },
      { titulo: "Directo", valor: (r) => (r.directo ? "Sí" : "No") },
      { titulo: "Estado", valor: (r) => ESTADOS_CREDITO[r.estado]?.nombre ?? "" },
      { titulo: "Valor Fianza", valor: (r) => r.valor_fianza, formato: "moneda", ancho: 14 },
      { titulo: "Valor Corretaje", valor: (r) => r.valor_corretaje, formato: "moneda", ancho: 14 },
      { titulo: "Tercero Corretaje", valor: (r) => r.tercero_corretaje ?? "", ancho: 28 },
      { titulo: "Tercero Fianza", valor: (r) => r.tercero_fianza ?? "", ancho: 28 },
      { titulo: "Tercero Seguro", valor: (r) => r.tercero_seguro ?? "", ancho: 28 },
    ];
    return responderExcel(`Creditos_${hoy}.xlsx`, [{ nombre: "Créditos", columnas, filas, totales: ["Monto", "Valor Pagaré", "Valor Fianza", "Valor Corretaje"] }]);
  }

  if (tipo === "salidas" || tipo === "cartera") {
    const filas = (await todas<R>((a, b) =>
      // Desembolsados: activos, terminados y saldados (los saldados también fueron desembolsados).
      db().from("v_reporte_creditos").select("*").gte("fecha", f.desde).lte("fecha", f.hasta).in("estado", [2, 3, 4, 5, ESTADO_SALDADO])
        .order("consecutivo", { ascending: false }).range(a, b),
    )).map(enCuotas);
    const base: ColumnaExcel<R>[] = [
      { titulo: "# CRÉDITO", valor: (r) => r.consecutivo, formato: "numero" },
      { titulo: "TIPO DOCUMENTO", valor: (r) => r.tipo_cliente },
      { titulo: "IDENTIFICACIÓN", valor: (r) => r.id_cliente, ancho: 14 },
      { titulo: "NOMBRE", valor: (r) => r.cliente, ancho: 36 },
      { titulo: "T. DOC. PAGADURÍA", valor: (r) => r.tipo_pagaduria },
      { titulo: "ID PAGADURÍA", valor: (r) => r.id_pagaduria, ancho: 14 },
      { titulo: "PAGADURÍA", valor: (r) => r.pagaduria, ancho: 32 },
      { titulo: "LÍNEA DE CRÉDITO", valor: (r) => r.linea, ancho: 34 },
    ];

    if (tipo === "salidas") {
      const iva = (v: number) => { const baseV = v / 1.19; return { base: baseV, iva: v - baseV }; };
      const columnas: ColumnaExcel<R>[] = [
        ...base,
        { titulo: "ESTADO", valor: (r) => ESTADO_CORTO[r.estado] ?? "" },
        { titulo: "VR. CRÉDITO", valor: (r) => r.valor_pagare, formato: "moneda", ancho: 14 },
        { titulo: "VR. CUOTA", valor: (r) => r.valor_cuota, formato: "moneda", ancho: 14 },
        { titulo: "INTERES (EA)", valor: (r) => r.interes, formato: "numero" },
        { titulo: "INTERES (EM)", valor: (r) => em(Number(r.interes)), formato: "numero" },
        { titulo: "PLAZO", valor: (r) => r.tiempo_meses, formato: "numero" },
        { titulo: "PERIODICIDAD", valor: (r) => PERIODICIDAD[r.periodicidad] },
        { titulo: "BANCO", valor: (r) => r.nombre_banco ?? "", ancho: 20 },
        { titulo: "TIPO CUENTA", valor: (r) => TCUENTA[r.tipo_cuenta] ?? "No Aplica" },
        { titulo: "CUENTA", valor: (r) => r.cuenta, ancho: 16 },
        { titulo: "VR. DESEMBOLSO", valor: (r) => r.monto_solicitado, formato: "moneda", ancho: 14 },
        { titulo: "COBRO SEGURO", valor: (r) => COBRO[r.cobro_seguro] ?? "" },
        { titulo: "SEGURO", valor: (r) => r.seguro, formato: "numero" },
        { titulo: "VR. FIANZA", valor: (r) => r.valor_fianza, formato: "moneda", ancho: 14 },
        { titulo: "VR. CORRETAJE", valor: (r) => r.valor_corretaje, formato: "moneda", ancho: 14 },
        { titulo: "VR. IVA CORRETAJE", valor: (r) => iva(Number(r.valor_corretaje)).iva, formato: "moneda", ancho: 14 },
        { titulo: "VR. CORRETAJE SIN IVA", valor: (r) => iva(Number(r.valor_corretaje)).base, formato: "moneda", ancho: 16 },
        { titulo: "T. DOC. CORRETAJE", valor: (r) => r.tipo_corretaje },
        { titulo: "IDENTIFICACIÓN CORRETAJE", valor: (r) => r.id_corretaje, ancho: 14 },
        { titulo: "TERCERO CORRETAJE", valor: (r) => r.tercero_corretaje ?? "", ancho: 28 },
        { titulo: "T. DOC. FIANZA", valor: (r) => r.tipo_fianza },
        { titulo: "IDENTIFICACIÓN FIANZA", valor: (r) => r.id_fianza, ancho: 14 },
        { titulo: "TERCERO FIANZA", valor: (r) => r.tercero_fianza ?? "", ancho: 28 },
        { titulo: "T. DOC. SEGURO", valor: (r) => r.tipo_seguro },
        { titulo: "IDENTIFICACIÓN SEGURO", valor: (r) => r.id_seguro, ancho: 14 },
        { titulo: "TERCERO SEGURO", valor: (r) => r.tercero_seguro ?? "", ancho: 28 },
      ];
      return responderExcel(`Salidas_${hoy}.xlsx`, [{ nombre: "Salidas", columnas, filas, totales: ["VR. CRÉDITO", "VR. DESEMBOLSO", "VR. FIANZA", "VR. CORRETAJE", "VR. IVA CORRETAJE", "VR. CORRETAJE SIN IVA"] }]);
    }

    // Cartera por edades a una fecha de corte
    const fc = q.get("fecha_cartera");
    const fechaCorte = fc && /^\d{4}-\d{2}-\d{2}$/.test(fc) ? fc : hoyBogota();
    const ids = filas.map((r) => r.consecutivo);
    const pagos: { credito: number; periodo: number; fecha: string; saldo: number; extraordinario: boolean }[] = [];
    const tabla: { credito: number; periodo: number; capital: number }[] = [];
    for (let i = 0; i < ids.length; i += 150) {
      const grupo = ids.slice(i, i + 150);
      pagos.push(...(await todas<(typeof pagos)[number]>((a, b) => db().from("pagos").select("credito, periodo, fecha, saldo, extraordinario").in("credito", grupo).order("credito").order("periodo").range(a, b))));
      tabla.push(...(await todas<(typeof tabla)[number]>((a, b) => db().from("tablas_amortizacion").select("credito, periodo, capital").in("credito", grupo).order("credito").order("periodo").range(a, b))));
    }
    const residuos = new Set(await idsResiduales());
    const plazos = new Map(
      (ok(await db().from("pagadurias").select("tipo, id, dias_gracia_mora")) as { tipo: string; id: string; dias_gracia_mora: number | null }[])
        .map((p) => [`${p.tipo}|${p.id}`, p.dias_gracia_mora]),
    );
    type C = R & ReturnType<typeof carteraAFecha>;
    const conCartera: C[] = filas.map((r) => ({
      ...r,
      ...carteraAFecha(
        {
          fechaDesembolso: (r.fecha_desembolso ?? r.fecha).slice(0, 10),
          mensual: Number(r.periodicidad) !== 0,
          diasGraciaMora: plazos.get(`${r.tipo_pagaduria}|${r.id_pagaduria}`),
          pagos: pagos.filter((p) => p.credito === r.consecutivo).map((p) => ({ periodo: p.periodo, fecha: p.fecha, saldo: Number(p.saldo), extraordinario: p.extraordinario })),
          tabla: tabla.filter((t) => t.credito === r.consecutivo).map((t) => ({ periodo: t.periodo, capital: Number(t.capital) })),
        },
        fechaCorte,
      ),
    }))
      // Sin los créditos que HOY son residuos o están saldados, si a la fecha de corte también tenían
      // un saldo de $40.000 o menos (una deuda mayor en esa fecha sí se reporta).
      .filter((r) => !(r.saldo > 0 && r.saldo <= SALDO_RESIDUAL_MAXIMO && (r.estado === ESTADO_SALDADO || residuos.has(r.consecutivo))));
    const columnas: ColumnaExcel<C>[] = [
      ...(base as unknown as ColumnaExcel<C>[]),
      { titulo: "FECHA DE DESEMBOLSO", valor: (r) => r.fecha_desembolso, formato: "fecha" },
      { titulo: "INTERES (EA)", valor: (r) => r.interes, formato: "numero" },
      { titulo: "INTERES (EM)", valor: (r) => em(Number(r.interes)), formato: "numero" },
      { titulo: "PLAZO", valor: (r) => r.tiempo_meses, formato: "numero" },
      { titulo: "PERIODICIDAD", valor: (r) => PERIODICIDAD[r.periodicidad] },
      { titulo: "1er CUOTA", valor: (r) => aFecha(r.primeraCuota), formato: "fecha" },
      { titulo: "VR. CRÉDITO", valor: (r) => r.valor_pagare, formato: "moneda", ancho: 14 },
      { titulo: "VR. SALDO", valor: (r) => r.saldo, formato: "moneda", ancho: 14 },
      { titulo: "VR. CUOTA", valor: (r) => r.valor_cuota, formato: "moneda", ancho: 14 },
      { titulo: "PERÍODO ACTUAL", valor: (r) => r.periodoActual, formato: "numero" },
      { titulo: "CUOTAS VENCIDAS", valor: (r) => r.cuotasVencidas, formato: "numero" },
      { titulo: "DÍAS DE MORA", valor: (r) => r.diasMora, formato: "numero" },
      { titulo: "POR PAGAR", valor: (r) => r.porPagar, formato: "moneda", ancho: 14 },
      { titulo: "VALOR CORRIENTE", valor: (r) => r.corriente, formato: "moneda", ancho: 14 },
      { titulo: "1-30 DÍAS", valor: (r) => r.d30, formato: "moneda", ancho: 14 },
      { titulo: "31 - 60 DÍAS", valor: (r) => r.d60, formato: "moneda", ancho: 14 },
      { titulo: "61 - 90 DÍAS", valor: (r) => r.d90, formato: "moneda", ancho: 14 },
      { titulo: "+90 DÍAS", valor: (r) => r.d90mas, formato: "moneda", ancho: 14 },
    ];
    return responderExcel(`Cartera_${fechaCorte}.xlsx`, [
      { nombre: `Cartera ${fechaCorte}`, columnas, filas: conCartera, totales: ["VR. CRÉDITO", "VR. SALDO", "POR PAGAR", "VALOR CORRIENTE", "1-30 DÍAS", "31 - 60 DÍAS", "61 - 90 DÍAS", "+90 DÍAS"] },
    ]);
  }

  return new Response("Tipo de exportación no válido.", { status: 400 });
}

