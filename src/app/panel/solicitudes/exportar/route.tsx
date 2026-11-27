import { Document } from "@react-pdf/renderer";
import { usuarioActual } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderExcel, type ColumnaExcel } from "@/lib/excel";
import { Hoja, responderPdf, TablaPdf } from "@/lib/pdf/base";
import { cop, ESTADOS_SOLICITUD, fecha, hoyBogota, PERIODICIDAD } from "@/lib/formato";
import { describirFiltros, leerFiltros } from "@/lib/documentos/filtros";
import { noAutorizado, todas } from "@/lib/documentos/datos";

/** solicitudes.php · exportacion_todos / exportar_excel_todos (por pagaduría y fecha de solicitud). */
interface S {
  consecutivo: number; estado: number; fecha_solicitud: string; tipo_cliente: string; id_cliente: string; cliente: string;
  pagaduria: string; monto_solicitado: number; tiempo_meses: number; interes: number; corretaje: number; fianza: number;
  seguro: number; cobro_seguro: number; periodicidad: number; directo: number; valor_pagare: number; valor_cuota: number;
  valor_corretaje: number; valor_fianza: number; tercero_corretaje: string | null; tercero_fianza: string | null; tercero_seguro: string | null;
}
const COBRO = ["Cuota", "Variable", "Fijo"];

export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || !u.puede("solicitud_ver")) return noAutorizado();
  const f = leerFiltros(req.url);
  const filas = await todas<S>((a, b) => {
    let c = db().from("v_reporte_solicitudes").select("*").gte("fecha_solicitud", f.desde).lte("fecha_solicitud", f.hasta);
    if (f.tipoPagaduria) c = c.eq("tipo_pagaduria", f.tipoPagaduria).eq("id_pagaduria", f.idPagaduria!);
    return c.order("consecutivo", { ascending: false }).range(a, b);
  });
  const hoy = hoyBogota().replace(/-/g, "");
  const nombrePag = f.tipoPagaduria ? filas[0]?.pagaduria ?? null : null;

  if (new URL(req.url).searchParams.get("formato") === "pdf") {
    return responderPdf(
      <Document title="Solicitudes">
        <Hoja empresa={await obtenerEmpresa()} horizontal titulo="SOLICITUDES" subtitulo={`${describirFiltros(f, nombrePag)} · ${filas.length} solicitudes`}>
          <TablaPdf
            columnas={[
              { titulo: "Tipo", ancho: 0.6, valor: (r: S) => r.tipo_cliente },
              { titulo: "ID", ancho: 1.2, valor: (r) => r.id_cliente },
              { titulo: "Nombre", ancho: 2.8, valor: (r) => r.cliente },
              { titulo: "#", ancho: 0.6, derecha: true, valor: (r) => String(r.consecutivo) },
              { titulo: "Fecha", ancho: 1.1, valor: (r) => fecha(r.fecha_solicitud) },
              { titulo: "Monto", ancho: 1.3, derecha: true, valor: (r) => cop(r.monto_solicitado) },
              { titulo: "Int.", ancho: 0.7, derecha: true, valor: (r) => String(Number(r.interes)) },
              { titulo: "Fia.", ancho: 0.6, derecha: true, valor: (r) => String(Number(r.fianza)) },
              { titulo: "Corr.", ancho: 0.6, derecha: true, valor: (r) => String(Number(r.corretaje)) },
              { titulo: "Seguro", ancho: 1, derecha: true, valor: (r) => (r.cobro_seguro === 2 ? cop(r.seguro) : String(Number(r.seguro))) },
              { titulo: "Período", ancho: 1.1, valor: (r) => `${r.tiempo_meses} · ${PERIODICIDAD[r.periodicidad]}` },
              { titulo: "V. cuota", ancho: 1.2, derecha: true, valor: (r) => cop(r.valor_cuota) },
              { titulo: "V. pagaré", ancho: 1.3, derecha: true, valor: (r) => cop(r.valor_pagare) },
              { titulo: "Directo", ancho: 0.7, valor: (r) => (r.directo ? "Sí" : "No") },
              { titulo: "Estado", ancho: 1, valor: (r) => ESTADOS_SOLICITUD[r.estado]?.nombre ?? String(r.estado) },
            ]}
            filas={filas}
          />
        </Hoja>
      </Document>,
      `Solicitudes_${hoy}.pdf`,
    );
  }

  const columnas: ColumnaExcel<S>[] = [
    { titulo: "Tipo", valor: (r) => r.tipo_cliente },
    { titulo: "ID", valor: (r) => r.id_cliente, ancho: 14 },
    { titulo: "Nombre", valor: (r) => r.cliente, ancho: 36 },
    { titulo: "Consecutivo", valor: (r) => r.consecutivo, formato: "numero" },
    { titulo: "Fecha", valor: (r) => r.fecha_solicitud, formato: "fecha" },
    { titulo: "Monto", valor: (r) => r.monto_solicitado, formato: "moneda", ancho: 14 },
    { titulo: "Interes (EA)", valor: (r) => r.interes, formato: "numero" },
    { titulo: "Fianza", valor: (r) => r.fianza, formato: "numero" },
    { titulo: "Corretaje", valor: (r) => r.corretaje, formato: "numero" },
    { titulo: "Seguro por millón o fijo", valor: (r) => r.seguro, formato: "numero" },
    { titulo: "Cobro Seguro", valor: (r) => COBRO[r.cobro_seguro] ?? "" },
    { titulo: "Tiempo", valor: (r) => r.tiempo_meses, formato: "numero" },
    { titulo: "Período", valor: (r) => PERIODICIDAD[r.periodicidad] },
    { titulo: "Valor Cuota", valor: (r) => r.valor_cuota, formato: "moneda", ancho: 14 },
    { titulo: "Valor Pagaré", valor: (r) => r.valor_pagare, formato: "moneda", ancho: 14 },
    { titulo: "Directo", valor: (r) => (r.directo ? "Sí" : "No") },
    { titulo: "Estado", valor: (r) => ESTADOS_SOLICITUD[r.estado]?.nombre ?? "" },
    { titulo: "Valor Fianza", valor: (r) => r.valor_fianza, formato: "moneda", ancho: 14 },
    { titulo: "Valor Corretaje", valor: (r) => r.valor_corretaje, formato: "moneda", ancho: 14 },
    { titulo: "Tercero Corretaje", valor: (r) => r.tercero_corretaje ?? "", ancho: 28 },
    { titulo: "Tercero Fianza", valor: (r) => r.tercero_fianza ?? "", ancho: 28 },
    { titulo: "Tercero Seguro", valor: (r) => r.tercero_seguro ?? "", ancho: 28 },
  ];
  return responderExcel(`Solicitudes_${hoy}.xlsx`, [{ nombre: "Solicitudes", columnas, filas, totales: ["Monto", "Valor Pagaré", "Valor Fianza", "Valor Corretaje"] }]);
}
