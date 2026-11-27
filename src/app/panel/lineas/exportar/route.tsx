import { Document } from "@react-pdf/renderer";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderExcel } from "@/lib/excel";
import { COBRO_SEGURO, cop, hoyBogota, pct, PERIODICIDAD } from "@/lib/formato";
import { Hoja, responderPdf, TablaPdf } from "@/lib/pdf/base";

interface Linea {
  id: number; nombre: string; interes: number; fianza: number; corretaje: number; corretaje_anual: number;
  seguro: number; cobro_seguro: number; minimo_prestamo: number; maximo_prestamo: number;
  plazo_minimo: number; plazo_maximo: number; periodicidad: number; directo: number;
}

const seguro = (l: Linea) => (Number(l.cobro_seguro) === 2 ? cop(l.seguro) : `${Number(l.seguro).toLocaleString("es-CO")} /millón`);

export async function GET(req: Request) {
  await exigirUsuario("linea_credito_ver");
  const formato = new URL(req.url).searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";
  const lineas = ok(await db().from("lineas_creditos").select("*").order("nombre")) as Linea[];
  const nombre = `lineas_credito_${hoyBogota().replace(/-/g, "")}`;

  if (formato === "xlsx") {
    return responderExcel(`${nombre}.xlsx`, [
      {
        nombre: "Líneas de crédito",
        columnas: [
          { titulo: "Id", valor: (l: Linea) => l.id, formato: "numero", ancho: 6 },
          { titulo: "Nombre", valor: (l: Linea) => l.nombre, ancho: 44 },
          { titulo: "Tasa EA (%)", valor: (l: Linea) => l.interes, formato: "numero", ancho: 11 },
          { titulo: "Corretaje (%)", valor: (l: Linea) => l.corretaje, formato: "numero", ancho: 12 },
          { titulo: "Corretaje anual", valor: (l: Linea) => (Number(l.corretaje_anual) === 1 ? "Sí" : "No"), ancho: 14 },
          { titulo: "Fianza (%)", valor: (l: Linea) => l.fianza, formato: "numero", ancho: 10 },
          { titulo: "Seguro", valor: (l: Linea) => l.seguro, formato: "numero", ancho: 12 },
          { titulo: "Cobro del seguro", valor: (l: Linea) => COBRO_SEGURO[l.cobro_seguro], ancho: 28 },
          { titulo: "Préstamo mínimo", valor: (l: Linea) => l.minimo_prestamo, formato: "moneda", ancho: 15 },
          { titulo: "Préstamo máximo", valor: (l: Linea) => l.maximo_prestamo, formato: "moneda", ancho: 15 },
          { titulo: "Plazo mínimo", valor: (l: Linea) => l.plazo_minimo, formato: "numero", ancho: 12 },
          { titulo: "Plazo máximo", valor: (l: Linea) => l.plazo_maximo, formato: "numero", ancho: 12 },
          { titulo: "Periodicidad", valor: (l: Linea) => PERIODICIDAD[l.periodicidad], ancho: 12 },
          { titulo: "Forma de pago", valor: (l: Linea) => (Number(l.directo) === 1 ? "Pago directo" : "Libranza"), ancho: 14 },
        ],
        filas: lineas,
      },
    ]);
  }

  const empresa = await obtenerEmpresa();
  return responderPdf(
    <Document title="Líneas de crédito">
      <Hoja empresa={empresa} titulo="Líneas de crédito" subtitulo={`${lineas.length} línea(s)`} horizontal>
        <TablaPdf<Linea>
          columnas={[
            { titulo: "Línea", ancho: 3.2, valor: (l) => l.nombre },
            { titulo: "Periodicidad", ancho: 1, valor: (l) => PERIODICIDAD[l.periodicidad] },
            { titulo: "Tasa EA", ancho: 0.9, derecha: true, valor: (l) => pct(l.interes) },
            { titulo: "Corretaje", ancho: 1, derecha: true, valor: (l) => `${pct(l.corretaje)}${Number(l.corretaje_anual) === 1 ? " anual" : ""}` },
            { titulo: "Fianza", ancho: 0.8, derecha: true, valor: (l) => pct(l.fianza) },
            { titulo: "Seguro", ancho: 1.1, derecha: true, valor: seguro },
            { titulo: "Mínimo", ancho: 1.1, derecha: true, valor: (l) => cop(l.minimo_prestamo) },
            { titulo: "Máximo", ancho: 1.1, derecha: true, valor: (l) => cop(l.maximo_prestamo) },
            { titulo: "Plazo", ancho: 0.8, derecha: true, valor: (l) => `${l.plazo_minimo}–${l.plazo_maximo}` },
            { titulo: "Pago", ancho: 0.9, valor: (l) => (Number(l.directo) === 1 ? "Directo" : "Libranza") },
          ]}
          filas={lineas}
        />
      </Hoja>
    </Document>,
    `${nombre}.pdf`,
  );
}
