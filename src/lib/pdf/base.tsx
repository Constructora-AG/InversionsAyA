import "server-only";
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Empresa } from "@/lib/empresa";
import { LOGO_DATA_URI } from "./logo";

/**
 * Base de todos los PDF: membrete con logo y datos de la empresa, título,
 * pie con página X de Y y marca de agua opcional (p. ej. "BORRADOR", "ANULADO").
 * Fuente Helvetica integrada: no requiere archivos externos.
 */

export const LOGO = LOGO_DATA_URI;

export const COLORES = {
  tinta: "#1c1a17",
  tinta2: "#4a463e",
  tinta3: "#7a7466",
  filete: "#d9d1c0",
  papel: "#f5f1e8",
  verde: "#1e5a45",
  terracota: "#a8461f",
};

export const e = StyleSheet.create({
  pagina: { paddingTop: 36, paddingBottom: 48, paddingHorizontal: 36, fontSize: 9, fontFamily: "Helvetica", color: COLORES.tinta },
  membrete: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1.5, borderBottomColor: COLORES.tinta, paddingBottom: 8, marginBottom: 14 },
  logo: { width: 38, height: 38, marginRight: 10 },
  empresa: { fontSize: 11, fontFamily: "Helvetica-Bold" },
  empresaDato: { fontSize: 7.5, color: COLORES.tinta2, marginTop: 1 },
  titulo: { fontSize: 14, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  subtitulo: { fontSize: 8.5, color: COLORES.tinta3, marginBottom: 12 },
  rotulo: { fontSize: 6.5, color: COLORES.tinta3, textTransform: "uppercase", letterSpacing: 0.6, fontFamily: "Helvetica-Bold" },
  valor: { fontSize: 9.5, marginTop: 1.5 },
  grilla: { flexDirection: "row", flexWrap: "wrap", marginBottom: 10 },
  celdaDato: { width: "25%", paddingRight: 6, marginBottom: 8 },
  seccion: { fontSize: 10.5, fontFamily: "Helvetica-Bold", marginTop: 8, marginBottom: 6 },
  parrafo: { fontSize: 9, lineHeight: 1.45, marginBottom: 6, textAlign: "justify" },
  pie: { position: "absolute", bottom: 20, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: COLORES.tinta3, borderTopWidth: 0.5, borderTopColor: COLORES.filete, paddingTop: 4 },
  marca: { position: "absolute", top: "40%", left: 0, right: 0, textAlign: "center", fontSize: 72, fontFamily: "Helvetica-Bold", color: "#a8461f", opacity: 0.12, transform: "rotate(-35deg)" },
  // tablas
  tabla: { borderTopWidth: 1.2, borderTopColor: COLORES.tinta, marginBottom: 8 },
  filaCab: { flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: COLORES.tinta, paddingVertical: 3 },
  fila: { flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: COLORES.filete, paddingVertical: 2.5 },
  filaTotal: { flexDirection: "row", borderTopWidth: 1, borderTopColor: COLORES.tinta, paddingVertical: 3, fontFamily: "Helvetica-Bold" },
  th: { fontSize: 6.5, fontFamily: "Helvetica-Bold", color: COLORES.tinta2, textTransform: "uppercase", paddingHorizontal: 2 },
  td: { fontSize: 8, paddingHorizontal: 2 },
  firma: { marginTop: 36, width: 200, borderTopWidth: 0.8, borderTopColor: COLORES.tinta, paddingTop: 3, fontSize: 8 },
});

export function Membrete({ empresa }: { empresa: Empresa }) {
  return (
    <View style={e.membrete} fixed>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <Image src={LOGO} style={e.logo} />
      <View>
        <Text style={e.empresa}>{empresa.nombre}</Text>
        <Text style={e.empresaDato}>
          NIT {empresa.nit}
          {empresa.direccion ? ` · ${empresa.direccion}` : ""}
          {empresa.telefono && !/^9+0*$/.test(empresa.telefono) ? ` · Tel. ${empresa.telefono}` : ""}
        </Text>
        {(empresa.email || empresa.pagina_web) && (
          <Text style={e.empresaDato}>{[empresa.email, empresa.pagina_web].filter(Boolean).join(" · ")}</Text>
        )}
      </View>
    </View>
  );
}

export function Hoja({
  empresa,
  titulo,
  subtitulo,
  marca,
  horizontal,
  children,
}: {
  empresa: Empresa;
  titulo: string;
  subtitulo?: string;
  marca?: string;
  horizontal?: boolean;
  children: React.ReactNode;
}) {
  const generado = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  return (
    <Page size="LETTER" orientation={horizontal ? "landscape" : "portrait"} style={e.pagina}>
      {marca && <Text style={e.marca} fixed>{marca}</Text>}
      <Membrete empresa={empresa} />
      <Text style={e.titulo}>{titulo}</Text>
      {subtitulo && <Text style={e.subtitulo}>{subtitulo}</Text>}
      {children}
      <View style={e.pie} fixed>
        <Text>Generado el {generado}</Text>
        <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
      </View>
    </Page>
  );
}

export function DatoPdf({ rotulo, valor, ancho = "25%" }: { rotulo: string; valor: React.ReactNode; ancho?: string }) {
  return (
    <View style={[e.celdaDato, { width: ancho }]}>
      <Text style={e.rotulo}>{rotulo}</Text>
      <Text style={e.valor}>{valor}</Text>
    </View>
  );
}

export interface ColumnaPdf<T> {
  titulo: string;
  ancho: number; // proporción (flex)
  valor: (f: T) => string;
  derecha?: boolean;
}

export function TablaPdf<T>({ columnas, filas, total }: { columnas: ColumnaPdf<T>[]; filas: T[]; total?: (string | null)[] }) {
  return (
    <View style={e.tabla}>
      <View style={e.filaCab} fixed>
        {columnas.map((c) => (
          <Text key={c.titulo} style={[e.th, { flex: c.ancho, textAlign: c.derecha ? "right" : "left" }]}>{c.titulo}</Text>
        ))}
      </View>
      {filas.map((f, i) => (
        <View key={i} style={e.fila} wrap={false}>
          {columnas.map((c) => (
            <Text key={c.titulo} style={[e.td, { flex: c.ancho, textAlign: c.derecha ? "right" : "left" }]}>{c.valor(f)}</Text>
          ))}
        </View>
      ))}
      {total && (
        <View style={e.filaTotal}>
          {columnas.map((c, i) => (
            <Text key={c.titulo} style={[e.td, { flex: c.ancho, textAlign: c.derecha ? "right" : "left" }]}>{total[i] ?? ""}</Text>
          ))}
        </View>
      )}
    </View>
  );
}

/** Convierte un documento en una respuesta HTTP descargable / visible en el navegador. */
export async function responderPdf(documento: React.ReactElement, nombreArchivo: string, descargar = false) {
  const buffer = await renderToBuffer(documento as React.ReactElement<React.ComponentProps<typeof Document>>);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="${nombreArchivo.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export { Document, Page, Text, View };
