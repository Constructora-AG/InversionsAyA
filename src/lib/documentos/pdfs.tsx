import "server-only";
import { Document, Image, Page, StyleSheet } from "@react-pdf/renderer";
import type { Empresa } from "@/lib/empresa";
import { DatoPdf, e, Hoja, LOGO, TablaPdf, Text, View } from "@/lib/pdf/base";
import { cop, fecha, pct, PERIODICIDAD, TIPOS_CUENTA } from "@/lib/formato";
import type { FilaProyeccion } from "@/lib/finanzas/proyeccion";

const f = (v: string | null | undefined) => fecha(v);

/** Comprobante de pago (vistas/pagos.php → generarComprobantePDF). */
export function ComprobantePago({ empresa, d, usuario }: {
  empresa: Empresa; usuario: string;
  d: { id: number; credito: number; fecha: string; periodo: number; numero_cuota?: number | null; extraordinario?: boolean | null; intereses: number; capital: number; seguro: number; amortizacion_cuota: number; saldo: number; cliente: string; tipo_cliente: string; id_cliente: string; linea: string; pagaduria: string };
}) {
  return (
    <Document title={`Comprobante de pago ${d.id}`}>
      <Hoja empresa={empresa} titulo="COMPROBANTE DE PAGO" subtitulo={`Comprobante N.º ${d.id} · Fecha ${f(d.fecha)}`}>
        <View style={e.grilla}>
          <DatoPdf rotulo="Crédito N.º" valor={String(d.credito)} />
          <DatoPdf rotulo="Cuota N.º" valor={etiquetaCuota(d, "Abono extraordinario")} />
          <DatoPdf rotulo="Cliente" valor={`${d.tipo_cliente} ${d.id_cliente} - ${d.cliente}`} ancho="50%" />
          <DatoPdf rotulo="Línea" valor={d.linea} ancho="50%" />
          <DatoPdf rotulo="Pagaduría" valor={d.pagaduria} ancho="50%" />
        </View>
        <TablaPdf
          columnas={[{ titulo: "Concepto", ancho: 3, valor: (r: [string, number]) => r[0] }, { titulo: "Valor", ancho: 2, derecha: true, valor: (r) => cop(r[1]) }]}
          filas={[["Capital", d.capital], ["Intereses", d.intereses], ["Seguro", d.seguro]] as [string, number][]}
          total={["Total pagado", cop(d.amortizacion_cuota)]}
        />
        <Text style={e.parrafo}>Saldo después del pago: {cop(d.saldo)}</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={e.firma}>{empresa.nombre}{"\n"}Recibido por: {usuario}</Text>
          <Text style={e.firma}>{d.cliente}{"\n"}{d.tipo_cliente} {d.id_cliente}</Text>
        </View>
      </Hoja>
    </Document>
  );
}

/** Paz y salvo (vistas/creditos.php → generarPazYSalvoPDF). */
export function PazYSalvo({ empresa, d, usuario }: {
  empresa: Empresa; usuario: string;
  d: { consecutivo: number; cliente: string; tipo_cliente: string; id_cliente: string; linea: string; pagaduria: string; fecha_desembolso: string | null; fecha_ultimo_pago: string | null; numero_cuotas: number; monto_solicitado: number; total_capital: number; total_intereses: number; total_seguro: number; total_pagado: number };
}) {
  const hoy = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "long" }).format(new Date());
  return (
    <Document title={`Paz y salvo crédito ${d.consecutivo}`}>
      <Hoja empresa={empresa} titulo="PAZ Y SALVO" subtitulo={`Crédito N.º ${d.consecutivo} · Expedido el ${hoy}`}>
        <Text style={e.parrafo}>
          {empresa.nombre} certifica que el señor(a) {d.cliente} identificado(a) con {d.tipo_cliente} No. {d.id_cliente} ha cancelado en su TOTALIDAD el crédito otorgado bajo la línea «{d.linea}» registrado con el número {d.consecutivo}, quedando a paz y salvo con nuestra institución por dicho concepto.
        </Text>
        <Text style={e.seccion}>Resumen del crédito</Text>
        <TablaPdf
          columnas={[{ titulo: "Concepto", ancho: 1, valor: (r: [string, string]) => r[0] }, { titulo: "Valor", ancho: 1, derecha: true, valor: (r) => r[1] }]}
          filas={[
            ["Pagaduría", d.pagaduria],
            ["Fecha desembolso", f(d.fecha_desembolso)],
            ["Fecha último pago", f(d.fecha_ultimo_pago)],
            ["Número de cuotas", String(d.numero_cuotas)],
            ["Monto desembolsado", cop(d.monto_solicitado)],
            ["Total capital pagado", cop(d.total_capital)],
            ["Total intereses pagados", cop(d.total_intereses)],
            ["Total seguros pagados", cop(d.total_seguro)],
            ["Total pagado", cop(d.total_pagado)],
          ] as [string, string][]}
        />
        <Text style={e.parrafo}>Se expide el presente paz y salvo a solicitud del interesado, para los fines que considere pertinentes.</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={e.firma}>{empresa.nombre}{"\n"}Representante Legal</Text>
          <Text style={e.firma}>{d.cliente}{"\n"}{d.tipo_cliente} {d.id_cliente}</Text>
        </View>
        <Text style={[e.subtitulo, { marginTop: 16 }]}>Documento generado por: {usuario}</Text>
      </Hoja>
    </Document>
  );
}

interface FilaPlanPdf {
  /** null en las cuotas extraordinarias (no consumen número de cuota). */
  periodo: number | null; interes: number; intereses: number; seguro: number; capital: number; amortizacion_cuota: number; saldo: number;
  tipo?: "cuota" | "extraordinaria"; fecha?: string | null;
}
const esExtra = (r: FilaPlanPdf) => r.tipo === "extraordinaria";

/** Solicitud de crédito con tabla de amortización (vistas/solicitudes.php → ExportacionPDF). */
export function SolicitudPdf({ empresa, s, plan, credito, usuario, previsualizacion }: {
  empresa: Empresa; usuario: string; credito?: number | null; previsualizacion?: boolean;
  s: { consecutivo?: number | null; fecha_solicitud: string; cliente: string; tipo_cliente: string; id_cliente: string; cargo: string; ingreso_promedio: number; banco: string | null; cuenta: string; tipo_cuenta: number; tipo_pagaduria: string; id_pagaduria: string; pagaduria: string; linea: string; periodicidad: number; directo: number; interes: number; fianza: number; corretaje: number; seguro: number; cobro_seguro: number; monto_solicitado: number; valor_pagare: number; valor_cuota: number };
  plan: FilaPlanPdf[];
}) {
  const filas = plan.filter((r) => esExtra(r) || (r.periodo ?? 0) > 0);
  const extras = filas.filter(esExtra);
  const conFechas = filas.some((r) => r.fecha);
  const sum = (k: keyof FilaPlanPdf) => filas.reduce((a, r) => a + Number(r[k]), 0);
  const conSeguro = filas.some((r) => Number(r.seguro) > 0);
  const titulo = previsualizacion ? "PREVISUALIZACIÓN · NUEVA SOLICITUD" : `SOLICITUD N.º ${s.consecutivo}${credito ? ` · CRÉDITO N.º ${credito}` : ""}`;
  let tasas = `Int. E.A.: ${pct(s.interes)}`;
  if (!s.directo) {
    tasas += ` · Fianza: ${pct(s.fianza)} · Corretaje: ${pct(s.corretaje)}`;
    if (s.cobro_seguro === 0) tasas += ` · Seguro: ${pct(s.seguro / 10000)}`;
  }
  const cols = [
    ...(conFechas ? [{ titulo: "Fecha", ancho: 1.3, valor: (r: FilaPlanPdf) => f(r.fecha) }] : []),
    { titulo: "T. Int.", ancho: 1.2, valor: (r: FilaPlanPdf) => (esExtra(r) ? "—" : `${(Number(r.interes) * 100).toFixed(4)} %`) },
    { titulo: "P.", ancho: conFechas ? 0.9 : 0.6, derecha: true, valor: (r: FilaPlanPdf) => (esExtra(r) ? "Extra." : String(r.periodo)) },
    { titulo: "Interés", ancho: 2, derecha: true, valor: (r: FilaPlanPdf) => cop(r.intereses) },
    ...(conSeguro ? [{ titulo: "Seguro", ancho: 2, derecha: true, valor: (r: FilaPlanPdf) => cop(r.seguro) }] : []),
    { titulo: "Capital", ancho: 2, derecha: true, valor: (r: FilaPlanPdf) => cop(r.capital) },
    { titulo: "A. Cuota", ancho: 2, derecha: true, valor: (r: FilaPlanPdf) => cop(r.amortizacion_cuota) },
    { titulo: "Saldo", ancho: 2, derecha: true, valor: (r: FilaPlanPdf) => cop(r.saldo) },
  ];
  return (
    <Document title={titulo}>
      <Hoja empresa={empresa} titulo={titulo} subtitulo={`Fecha: ${f(s.fecha_solicitud)}`} marca={previsualizacion ? "PREVISUALIZACIÓN" : undefined}>
        <View style={e.grilla}>
          <DatoPdf rotulo="Cliente" valor={`${s.cliente}\n${s.tipo_cliente} ${s.id_cliente}`} ancho="50%" />
          <DatoPdf rotulo="Pagaduría" valor={`${s.tipo_pagaduria} ${s.id_pagaduria} · ${s.pagaduria}`} ancho="50%" />
          <DatoPdf rotulo="Cargo" valor={s.cargo || "—"} />
          <DatoPdf rotulo="Ingreso promedio" valor={cop(s.ingreso_promedio)} />
          <DatoPdf rotulo="Línea" valor={s.linea} ancho="50%" />
          <DatoPdf rotulo="Banco" valor={s.banco ? `${s.banco} · Cta. ${s.cuenta}` : "No aplica"} />
          <DatoPdf rotulo="Tipo de cuenta" valor={TIPOS_CUENTA[s.tipo_cuenta] ?? "No aplica"} />
          <DatoPdf rotulo="Periodicidad" valor={`${PERIODICIDAD[s.periodicidad]} · ${s.directo ? "Directo" : "Indirecto"}`} ancho="50%" />
          <DatoPdf rotulo="Monto a desembolsar" valor={cop(s.monto_solicitado)} />
          <DatoPdf rotulo="Valor del pagaré" valor={cop(s.valor_pagare)} />
          <DatoPdf rotulo="Valor de la cuota" valor={cop(s.valor_cuota)} />
        </View>
        <Text style={e.subtitulo}>{tasas}</Text>
        <Text style={e.subtitulo}>
          T. Intereses: {cop(sum("intereses"))} · T. Capital: {cop(sum("capital"))} · T. Seguro: {cop(sum("seguro"))} · T. Cuotas: {cop(sum("amortizacion_cuota"))}
        </Text>
        <Text style={e.seccion}>Tabla de amortización · {PERIODICIDAD[s.periodicidad]}</Text>
        <TablaPdf columnas={cols} filas={filas} />
        {extras.length > 0 && (
          <Text style={e.parrafo}>
            Incluye {extras.length === 1 ? "una cuota extraordinaria pactada" : `${extras.length} cuotas extraordinarias pactadas`} (filas «Extra.»)
            por {cop(extras.reduce((a, r) => a + Number(r.amortizacion_cuota), 0))}: van completas a capital y la cuota se calcula descontándolas, igual en todo el plazo.
            Las fechas de las cuotas son estimadas desde la fecha de la primera cuota indicada.
          </Text>
        )}
        {previsualizacion && (
          <Text style={e.parrafo}>
            Esta tabla de amortización es una proyección con las condiciones vigentes a la fecha. Los valores pueden cambiar al momento de crear el crédito (aprobación, fecha de desembolso y parámetros de la línea de crédito).
          </Text>
        )}
        <Text style={e.subtitulo}>Generado por: {usuario}</Text>
      </Hoja>
    </Document>
  );
}

export interface DatosCreditoDoc {
  consecutivo: number; cliente: string; tipo_cliente: string; id_cliente: string; tipo_pagaduria: string; id_pagaduria: string;
  pagaduria: string; linea: string; fecha_desembolso: string | null; periodicidad: number; directo: number;
  interes: number; fianza: number; corretaje: number; seguro: number; cobro_seguro: number;
  monto_solicitado: number; valor_pagare: number; valor_cuota: number; valor_corretaje: number; valor_fianza: number;
  banco: string | null; cuenta: string; tipo_cuenta: number;
}
export interface PagoDoc {
  periodo: number; fecha: string; interes: number; intereses: number; seguro: number; capital: number; amortizacion_cuota: number; saldo: number;
  /** Número de cuota real (sin contar abonos); null en un abono extraordinario. */
  numero_cuota?: number | null;
  extraordinario?: boolean | null;
}

/** Número de cuota visible de un pago; los abonos extraordinarios no llevan número. */
export const etiquetaCuota = (r: { periodo: number; numero_cuota?: number | null; extraordinario?: boolean | null }, abono = "Extra.") =>
  r.extraordinario ? abono : String(r.numero_cuota ?? r.periodo);

const columnasPagos = [
  { titulo: "Fecha", ancho: 1.2, valor: (r: PagoDoc) => f(r.fecha) },
  { titulo: "Cuota", ancho: 0.8, derecha: true, valor: (r: PagoDoc) => etiquetaCuota(r) },
  { titulo: "Tasa", ancho: 1, derecha: true, valor: (r: PagoDoc) => `${(Number(r.interes) * 100).toFixed(4)} %` },
  { titulo: "Intereses", ancho: 1.5, derecha: true, valor: (r: PagoDoc) => cop(r.intereses) },
  { titulo: "Seguro", ancho: 1.3, derecha: true, valor: (r: PagoDoc) => cop(r.seguro) },
  { titulo: "Capital", ancho: 1.5, derecha: true, valor: (r: PagoDoc) => cop(r.capital) },
  { titulo: "Cuota", ancho: 1.5, derecha: true, valor: (r: PagoDoc) => cop(r.amortizacion_cuota) },
  { titulo: "Saldo", ancho: 1.6, derecha: true, valor: (r: PagoDoc) => cop(r.saldo) },
];
const totalesPagos = (pagos: PagoDoc[]) => {
  const s = (k: keyof PagoDoc) => pagos.reduce((a, p) => a + Number(p[k]), 0);
  return ["Totales", "", "", cop(s("intereses")), cop(s("seguro")), cop(s("capital")), cop(s("amortizacion_cuota")), ""];
};

function DatosCredito({ d }: { d: DatosCreditoDoc }) {
  return (
    <View style={e.grilla}>
      <DatoPdf rotulo="Cliente" valor={`${d.cliente}\n${d.tipo_cliente} ${d.id_cliente}`} ancho="50%" />
      <DatoPdf rotulo="Pagaduría" valor={`${d.tipo_pagaduria} ${d.id_pagaduria} · ${d.pagaduria}`} ancho="50%" />
      <DatoPdf rotulo="Línea" valor={d.linea} ancho="50%" />
      <DatoPdf rotulo="Desembolso" valor={f(d.fecha_desembolso)} />
      <DatoPdf rotulo="Periodicidad" valor={`${PERIODICIDAD[d.periodicidad]} · ${d.directo ? "Directo" : "Indirecto"}`} />
      <DatoPdf rotulo="Interés EA" valor={pct(d.interes)} />
      <DatoPdf rotulo="Fianza" valor={`${pct(d.fianza)} · ${cop(d.valor_fianza)}`} />
      <DatoPdf rotulo="Corretaje" valor={`${pct(d.corretaje)} · ${cop(d.valor_corretaje)}`} />
      <DatoPdf rotulo={d.cobro_seguro === 2 ? "Seguro (fijo)" : "Seguro por millón"} valor={d.cobro_seguro === 2 ? cop(d.seguro) : Number(d.seguro).toLocaleString("es-CO")} />
      <DatoPdf rotulo="Monto" valor={cop(d.monto_solicitado)} />
      <DatoPdf rotulo="Valor del pagaré" valor={cop(d.valor_pagare)} />
      <DatoPdf rotulo="Valor de la cuota" valor={cop(d.valor_cuota)} />
      <DatoPdf rotulo="Banco" valor={d.banco ? `${d.banco} · ${d.cuenta} (${TIPOS_CUENTA[d.tipo_cuenta] ?? ""})` : "No aplica"} />
    </View>
  );
}

/** Pagos de un crédito (vistas/creditos.php → ExportacionPagosPDF). */
export function PagosCreditoPdf({ empresa, d, pagos, usuario }: { empresa: Empresa; d: DatosCreditoDoc; pagos: PagoDoc[]; usuario: string }) {
  const cuotas = pagos.filter((p) => p.periodo > 0);
  return (
    <Document title={`Pagos crédito ${d.consecutivo}`}>
      <Hoja empresa={empresa} titulo={`PAGOS · CRÉDITO N.º ${d.consecutivo}`}>
        <DatosCredito d={d} />
        <Text style={e.seccion}>Pagos registrados</Text>
        <TablaPdf columnas={columnasPagos} filas={pagos} total={totalesPagos(cuotas)} />
        <Text style={e.subtitulo}>Generado por: {usuario}</Text>
      </Hoja>
    </Document>
  );
}

/** Liquidación para terminación a una fecha (vistas/creditos.php → ExportacionPagoTotal).
 *  Diseño del documento original: banda roja con el título, recuadros de cliente y
 *  pagaduría, tarjetas con el valor a pagar y el historial de pagos del crédito. */
const LQ = { rojo: "#c4211c", oro: "#c9a449", gris: "#f2f2f4", gris2: "#e9e9ec", texto: "#333333", suave: "#6b6b6b" };
const lq = StyleSheet.create({
  pagina: { paddingTop: 28, paddingBottom: 46, paddingHorizontal: 30, fontSize: 9, fontFamily: "Helvetica", color: LQ.texto },
  cab: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  logo: { width: 58, height: 58 },
  empresa: { fontSize: 11, fontFamily: "Helvetica-Bold", textAlign: "right" },
  empresaDato: { fontSize: 7, color: LQ.suave, textAlign: "right", marginTop: 2 },
  banda: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: LQ.rojo, color: "#ffffff", paddingVertical: 8, paddingHorizontal: 12, borderBottomWidth: 2.5, borderBottomColor: LQ.oro },
  bandaTitulo: { fontSize: 11.5, fontFamily: "Helvetica-Bold" },
  bandaFecha: { fontSize: 9 },
  partes: { flexDirection: "row", backgroundColor: LQ.gris, marginTop: 12, borderLeftWidth: 3, borderLeftColor: LQ.oro },
  parte: { width: "50%", paddingVertical: 8, paddingHorizontal: 12 },
  separador: { borderLeftWidth: 0.6, borderLeftColor: "#cccccc" },
  rotulo: { fontSize: 6.5, fontFamily: "Helvetica-Bold", color: LQ.rojo, textTransform: "uppercase", marginBottom: 4 },
  nombre: { fontSize: 9.5, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  dato: { fontSize: 8, marginTop: 2 },
  tarjetas: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  tarjeta: { width: "31.5%", backgroundColor: LQ.gris2, borderTopWidth: 3, borderTopColor: LQ.oro, paddingVertical: 6, paddingHorizontal: 9 },
  tarjetaRoja: { backgroundColor: LQ.rojo, borderTopColor: LQ.rojo, color: "#ffffff" },
  tarjetaRotulo: { fontSize: 6.5, textTransform: "uppercase" },
  tarjetaValor: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 3 },
  resumen: { fontSize: 7, color: LQ.suave, marginTop: 4 },
  nota: { fontSize: 7, color: LQ.suave, marginTop: 4, lineHeight: 1.35 },
  seccion: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 10, marginBottom: 5 },
  filaCab: { flexDirection: "row", backgroundColor: LQ.rojo, color: "#ffffff", paddingVertical: 4 },
  th: { fontSize: 7, fontFamily: "Helvetica-Bold", paddingHorizontal: 4 },
  fila: { flexDirection: "row", paddingVertical: 4 },
  filaPar: { backgroundColor: "#f7f7f8" },
  filaTotal: { flexDirection: "row", paddingVertical: 4, borderTopWidth: 1, borderTopColor: LQ.texto, fontFamily: "Helvetica-Bold" },
  td: { fontSize: 7.8, paddingHorizontal: 4 },
  pie: { position: "absolute", bottom: 18, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: LQ.suave, borderTopWidth: 0.5, borderTopColor: "#cccccc", paddingTop: 4 },
});

export function LiquidacionPdf({ empresa, d, pagos, fechaLiquidacion, valorAPagar, usuario }: {
  empresa: Empresa; d: DatosCreditoDoc; pagos: PagoDoc[]; fechaLiquidacion: string; valorAPagar: number; usuario: string;
}) {
  const cuotas = pagos.filter((p) => p.periodo > 0);
  const suma = (k: keyof PagoDoc) => cuotas.reduce((a, p) => a + Number(p[k]), 0);
  const conSeguro = cuotas.some((p) => Number(p.seguro) > 0);
  const columnas: { titulo: string; ancho: number; derecha?: boolean; valor: (r: PagoDoc) => string; total?: string }[] = [
    { titulo: "Fecha", ancho: 1.3, valor: (r) => f(r.fecha), total: "Totales" },
    { titulo: "T. Int.", ancho: 0.9, derecha: true, valor: (r) => pct(Number(r.interes) * 100) },
    { titulo: "P.", ancho: 0.6, derecha: true, valor: (r) => etiquetaCuota(r) },
    { titulo: "Interés", ancho: 1.6, derecha: true, valor: (r) => cop(r.intereses), total: cop(suma("intereses")) },
    ...(conSeguro ? [{ titulo: "Seguro", ancho: 1.4, derecha: true, valor: (r: PagoDoc) => cop(r.seguro), total: cop(suma("seguro")) }] : []),
    { titulo: "Capital", ancho: 1.6, derecha: true, valor: (r) => cop(r.capital), total: cop(suma("capital")) },
    { titulo: "A. Cuota", ancho: 1.6, derecha: true, valor: (r) => cop(r.amortizacion_cuota), total: cop(suma("amortizacion_cuota")) },
    { titulo: "Saldo", ancho: 1.7, derecha: true, valor: (r) => cop(r.saldo) },
  ];
  const datosEmpresa = [
    [empresa.nit, empresa.direccion].filter(Boolean).join(" · "),
    [empresa.telefono && !/^9+0*$/.test(empresa.telefono) ? empresa.telefono : "", empresa.email, empresa.pagina_web].filter(Boolean).join(" · "),
  ].filter(Boolean);
  const alinear = (c: { derecha?: boolean }) => ({ textAlign: c.derecha ? ("right" as const) : ("left" as const) });

  return (
    <Document title={`Liquidación crédito ${d.consecutivo}`}>
      <Page size="LETTER" style={lq.pagina}>
        <View fixed>
          <View style={lq.cab}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={LOGO} style={lq.logo} />
            <View>
              <Text style={lq.empresa}>{empresa.nombre}</Text>
              {datosEmpresa.map((t) => <Text key={t} style={lq.empresaDato}>{t}</Text>)}
            </View>
          </View>
          <View style={lq.banda}>
            <Text style={lq.bandaTitulo}>LIQUIDACIÓN PARA TERMINACIÓN · CRÉDITO N.º {d.consecutivo}</Text>
            <Text style={lq.bandaFecha}>Fecha estimada: {f(fechaLiquidacion)}</Text>
          </View>
        </View>

        <View style={lq.partes}>
          <View style={lq.parte}>
            <Text style={lq.rotulo}>Cliente</Text>
            <Text style={lq.nombre}>{d.cliente}</Text>
            <Text style={lq.dato}>{d.tipo_cliente} {d.id_cliente}</Text>
            <Text style={lq.dato}>Valor desembolsado: {cop(d.monto_solicitado)}</Text>
            <Text style={lq.dato}>Fecha de desembolso: {f(d.fecha_desembolso)}</Text>
          </View>
          <View style={[lq.parte, lq.separador]}>
            <Text style={lq.rotulo}>Pagaduría y línea</Text>
            <Text style={lq.nombre}>{d.tipo_pagaduria} {d.id_pagaduria} · {d.pagaduria}</Text>
            <Text style={lq.dato}>Línea: {d.linea}</Text>
            <Text style={lq.dato}>Periodicidad: {PERIODICIDAD[d.periodicidad]} · {d.directo ? "Directo" : "Indirecto"}</Text>
          </View>
        </View>

        <View style={lq.tarjetas}>
          <View style={[lq.tarjeta, lq.tarjetaRoja]}>
            <Text style={lq.tarjetaRotulo}>Valor a pagar estimado</Text>
            <Text style={lq.tarjetaValor}>{cop(valorAPagar)}</Text>
          </View>
          <View style={lq.tarjeta}>
            <Text style={[lq.tarjetaRotulo, { color: LQ.suave }]}>Monto desembolsado</Text>
            <Text style={lq.tarjetaValor}>{cop(d.monto_solicitado)}</Text>
          </View>
          <View style={lq.tarjeta}>
            <Text style={[lq.tarjetaRotulo, { color: LQ.suave }]}>Valor de la cuota</Text>
            <Text style={lq.tarjetaValor}>{cop(d.valor_cuota)}</Text>
          </View>
        </View>
        <Text style={lq.resumen}>
          Interés: {pct(d.interes)}{d.directo ? "" : ` · Corretaje: ${pct(d.corretaje)}`} · Pagaré: {cop(d.valor_pagare)}
        </Text>
        <Text style={lq.resumen}>
          T. Intereses: {cop(suma("intereses"))} · T. Capital: {cop(suma("capital"))} · T. Seguro: {cop(suma("seguro"))} · T. Cuotas: {cop(suma("amortizacion_cuota"))}
        </Text>
        <Text style={lq.nota}>
          El valor a pagar es el saldo de capital después del último pago más los intereses causados por los días transcurridos hasta la fecha estimada{d.cobro_seguro === 0 ? " y el seguro" : ""}. No incluye intereses de cuotas futuras. Si el pago se hace en otra fecha, el valor cambia.
        </Text>

        <Text style={lq.seccion}>TABLA DE AMORTIZACIÓN · {PERIODICIDAD[d.periodicidad]}</Text>
        <View style={lq.filaCab} fixed>
          {columnas.map((c) => <Text key={c.titulo} style={[lq.th, { flex: c.ancho }, alinear(c)]}>{c.titulo}</Text>)}
        </View>
        {pagos.map((r, i) => (
          <View key={r.periodo} style={i % 2 ? [lq.fila, lq.filaPar] : lq.fila} wrap={false}>
            {columnas.map((c) => <Text key={c.titulo} style={[lq.td, { flex: c.ancho }, alinear(c)]}>{c.valor(r)}</Text>)}
          </View>
        ))}
        <View style={lq.filaTotal} wrap={false}>
          {columnas.map((c) => <Text key={c.titulo} style={[lq.td, { flex: c.ancho }, alinear(c)]}>{c.total ?? ""}</Text>)}
        </View>

        <View style={lq.pie} fixed>
          <Text>Generado por: {usuario}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** Proyección de cuotas (vistas/creditos.php → exportarProyeccionPDF). */
export function ProyeccionPdf({ empresa, d, realizados, proyeccion, usuario }: {
  empresa: Empresa; usuario: string;
  d: { consecutivo: number; cliente: string; tipo_cliente: string; id_cliente: string; pagaduria: string; periodicidad: number; interes: number; valor_cuota: number };
  realizados: PagoDoc[];
  proyeccion: FilaProyeccion[];
}) {
  type F = { periodo: string; fecha: string; interes: number; intereses: number; seguro: number; capital: number; cuota: number; saldo: number; tipo: string };
  const filas: F[] = [
    ...realizados.map((r) => ({ periodo: etiquetaCuota(r), fecha: r.fecha, interes: Number(r.interes), intereses: Number(r.intereses), seguro: Number(r.seguro), capital: Number(r.capital), cuota: Number(r.amortizacion_cuota), saldo: Number(r.saldo), tipo: "Realizado" })),
    ...proyeccion.map((r) => ({ ...r, periodo: String(r.periodo), tipo: "Proyectado" })),
  ];
  return (
    <Document title={`Proyección crédito ${d.consecutivo}`}>
      <Hoja empresa={empresa} horizontal titulo={`PROYECCIÓN DE CUOTAS - CRÉDITO N.º ${d.consecutivo}`}
        subtitulo={`Cliente: ${d.tipo_cliente} ${d.id_cliente} - ${d.cliente} · Pagaduría: ${d.pagaduria} · ${PERIODICIDAD[d.periodicidad]} · Tasa anual ${pct(d.interes)} · Cuota ${cop(d.valor_cuota)} · ${realizados.length} pagos realizados, ${proyeccion.length} cuotas proyectadas`}>
        <TablaPdf
          columnas={[
            { titulo: "Cuota", ancho: 0.8, valor: (r: F) => r.periodo },
            { titulo: "Fecha", ancho: 1.2, valor: (r) => f(r.fecha) },
            { titulo: "Tasa", ancho: 1, derecha: true, valor: (r) => `${(r.interes * 100).toFixed(4)} %` },
            { titulo: "Intereses", ancho: 1.4, derecha: true, valor: (r) => cop(r.intereses) },
            { titulo: "Seguro", ancho: 1.2, derecha: true, valor: (r) => cop(r.seguro) },
            { titulo: "Capital", ancho: 1.4, derecha: true, valor: (r) => cop(r.capital) },
            { titulo: "Cuota", ancho: 1.4, derecha: true, valor: (r) => cop(r.cuota) },
            { titulo: "Saldo", ancho: 1.6, derecha: true, valor: (r) => cop(r.saldo) },
            { titulo: "Estado", ancho: 1.1, valor: (r) => r.tipo },
          ]}
          filas={filas}
        />
        <Text style={e.subtitulo}>Generado por: {usuario}</Text>
      </Hoja>
    </Document>
  );
}
