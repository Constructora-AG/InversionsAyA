import { Document, Font } from "@react-pdf/renderer";
import { obtenerEmpresa } from "@/lib/empresa";
import { DatoPdf, e, Hoja, responderPdf, TablaPdf, Text, View } from "@/lib/pdf/base";
import { responderExcel, type ColumnaExcel, type FormatoColumna } from "@/lib/excel";
import { exigirInformes } from "@/lib/informes/datos";
import { armarInforme, detalleContableCompleto, formatear, sumar, type TablaInforme, type TipoCol } from "@/lib/informes/armado";

// Sin partición de palabras con guion (nombres y pagadurías se leen completos).
Font.registerHyphenationCallback((palabra) => [palabra]);

const FORMATO_EXCEL: Record<TipoCol, FormatoColumna> = {
  texto: "texto", moneda: "moneda", numero: "numero", entero: "numero", pct: "porcentaje", fecha: "fecha",
};

export async function GET(req: Request, { params }: { params: Promise<{ informe: string }> }) {
  await exigirInformes();
  const { informe } = await params;
  const url = new URL(req.url);
  const p = Object.fromEntries(url.searchParams.entries());
  const inf = await armarInforme(informe, p);
  if (!inf) return new Response("Informe no encontrado", { status: 404 });

  // El contable sin pagaduría exporta resumen + detalle de todas, como el original.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tablas: TablaInforme<any>[] = [...inf.tablas];
  if (informe === "contable" && !p.pag) tablas.push(await detalleContableCompleto(p));

  if (p.formato === "excel") {
    return responderExcel(`${inf.archivo}.xlsx`, [
      ...(inf.cifras.length
        ? [{ nombre: "Resumen", columnas: [
            { titulo: "Indicador", valor: (f: { rotulo: string }) => f.rotulo, ancho: 34 },
            { titulo: "Valor", valor: (f: { valor: string }) => f.valor, ancho: 24 },
            { titulo: "Detalle", valor: (f: { nota?: string }) => f.nota ?? "", ancho: 44 },
          ], filas: inf.cifras }]
        : []),
      ...tablas.map((t, i) => ({
        nombre: (t.titulo ?? inf.titulo).replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || `Hoja ${i + 1}`,
        columnas: t.columnas.map<ColumnaExcel<unknown>>((c) => ({
          titulo: c.titulo,
          formato: FORMATO_EXCEL[c.tipo ?? "texto"],
          ancho: Math.max(12, Math.round((c.ancho ?? 1.5) * 9)),
          valor: (f) => {
            const v = c.valor(f);
            return c.tipo === "pct" && v !== null && v !== undefined ? Number(v) / 100 : v;
          },
        })),
        filas: t.filas,
        totales: (t.totales ?? []).filter((x) => x !== "% del saldo en mora"),
      })),
    ]);
  }

  const empresa = await obtenerEmpresa();
  return responderPdf(
    <Document title={inf.titulo}>
      <Hoja empresa={empresa} titulo={inf.titulo} subtitulo={inf.subtitulo} horizontal={inf.horizontal}>
        {inf.cifras.length > 0 && (
          <View style={e.grilla}>
            {inf.cifras.map((c) => <DatoPdf key={c.rotulo} rotulo={c.rotulo} valor={c.nota ? `${c.valor}\n${c.nota}` : c.valor} ancho={`${100 / Math.min(inf.cifras.length, 4)}%`} />)}
          </View>
        )}
        {tablas.map((t, i) => (
          <View key={i}>
            {t.titulo && <Text style={e.seccion}>{t.titulo}</Text>}
            {t.filas.length === 0 ? (
              <Text style={e.parrafo}>{t.vacio ?? "Sin datos."}</Text>
            ) : (
              <TablaPdf
                columnas={t.columnas.map((c) => ({
                  titulo: c.titulo,
                  ancho: c.ancho ?? 1.5,
                  derecha: !!c.tipo && c.tipo !== "texto" && c.tipo !== "fecha",
                  valor: (f: unknown) => formatear(c.valor(f), c.tipo),
                }))}
                filas={t.filas}
                total={t.totales ? t.columnas.map((c, j) => (j === 0 ? "TOTAL" : t.totales!.includes(c.titulo) ? formatear(sumar(t, c), c.tipo) : null)) : undefined}
              />
            )}
          </View>
        ))}
        {inf.notas.map((n) => <Text key={n} style={[e.parrafo, { fontSize: 7, color: "#7a7466" }]}>{n}</Text>)}
      </Hoja>
    </Document>,
    `${inf.archivo}.pdf`,
  );
}
