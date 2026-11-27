import "server-only";
import ExcelJS from "exceljs";

export type FormatoColumna = "texto" | "moneda" | "numero" | "porcentaje" | "fecha";

export interface ColumnaExcel<T> {
  titulo: string;
  valor: (f: T) => string | number | Date | null | undefined;
  formato?: FormatoColumna;
  ancho?: number;
}

export interface HojaExcel<T = unknown> {
  nombre: string;
  columnas: ColumnaExcel<T>[];
  filas: T[];
  /** Fila de totales: suma automática de las columnas moneda/número indicadas por título. */
  totales?: string[];
}

const NUMFMT: Record<FormatoColumna, string | undefined> = {
  texto: undefined,
  moneda: '"$"#,##0',
  numero: "#,##0.##",
  porcentaje: "0.00%",
  fecha: "dd/mm/yyyy",
};

/** "2026-03-05" → Date (mediodía UTC para no correr el día). */
export function aFecha(v: string | null | undefined): Date | null {
  if (!v) return null;
  const [a, m, d] = v.slice(0, 10).split("-").map(Number);
  return a ? new Date(Date.UTC(a, m - 1, d, 12)) : null;
}

/** Genera un .xlsx con una o varias hojas y lo devuelve como descarga. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function responderExcel(nombreArchivo: string, hojas: HojaExcel<any>[]) {
  const libro = new ExcelJS.Workbook();
  libro.creator = "AYA Inversiones";
  libro.created = new Date();

  for (const h of hojas) {
    const ws = libro.addWorksheet(h.nombre.slice(0, 31));
    ws.columns = h.columnas.map((c) => ({ header: c.titulo, width: c.ancho ?? Math.max(12, c.titulo.length + 2), style: { numFmt: NUMFMT[c.formato ?? "texto"] } }));
    ws.getRow(1).font = { bold: true, color: { argb: "FFFBF9F4" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C1A17" } };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const f of h.filas) {
      ws.addRow(
        h.columnas.map((c) => {
          const v = c.valor(f);
          if (v === null || v === undefined || v === "") return null;
          if (c.formato === "moneda" || c.formato === "numero" || c.formato === "porcentaje") return Number(v);
          if (c.formato === "fecha") return v instanceof Date ? v : aFecha(String(v));
          return v;
        }),
      );
    }
    if (h.totales?.length && h.filas.length) {
      const ultima = h.filas.length + 1;
      const fila = ws.addRow(
        h.columnas.map((c, i) => {
          if (i === 0) return "TOTAL";
          if (!h.totales!.includes(c.titulo)) return null;
          const letra = ws.getColumn(i + 1).letter;
          return { formula: `SUM(${letra}2:${letra}${ultima})` };
        }),
      );
      fila.font = { bold: true };
    }
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: h.columnas.length } };
  }

  const buffer = await libro.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nombreArchivo.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * Lee la primera hoja de un .xlsx subido. Devuelve las filas como arreglos de celdas
 * (texto, número o Date), sin la fila de encabezados. Valida tamaño y contenido real.
 */
export async function leerExcel(archivo: File, maxBytes = 5 * 1024 * 1024): Promise<{ encabezados: string[]; filas: (string | number | Date | null)[][] }> {
  if (!archivo || archivo.size === 0) throw new Error("Seleccione un archivo .xlsx.");
  if (archivo.size > maxBytes) throw new Error(`El archivo supera ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  // Un .xlsx es un ZIP: debe empezar por "PK".
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("El archivo no es un Excel válido (.xlsx).");

  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(bytes.buffer as ArrayBuffer);
  const ws = libro.worksheets[0];
  if (!ws) throw new Error("El archivo no tiene hojas.");

  const celda = (v: ExcelJS.CellValue): string | number | Date | null => {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) return v;
    if (typeof v === "number" || typeof v === "string") return typeof v === "string" ? v.trim() : v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "object") {
      if ("result" in v && v.result !== undefined) return celda(v.result as ExcelJS.CellValue);
      if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
      if ("text" in v) return String(v.text).trim();
    }
    return String(v);
  };

  const filas: (string | number | Date | null)[][] = [];
  let encabezados: string[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    const valores = (row.values as ExcelJS.CellValue[]).slice(1).map(celda);
    if (n === 1) encabezados = valores.map((v) => String(v ?? "").trim());
    else if (valores.some((v) => v !== null && v !== "")) filas.push(valores);
  });
  return { encabezados, filas };
}

/** Celda de Excel → "YYYY-MM-DD" (acepta Date, número serial de Excel o texto dd/mm/aaaa o aaaa-mm-dd). */
export function celdaAFecha(v: string | number | Date | null): string | null {
  if (v === null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return new Date(Math.round((v - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Celda → número (acepta "1.234.567", "1234567,5", "$ 1.234"). */
export function celdaANumero(v: string | number | Date | null): number {
  if (typeof v === "number") return v;
  if (v === null || v instanceof Date) return NaN;
  const t = v.replace(/\s|\$/g, "");
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/\.(?=\d{3}(\D|$))/g, ""));
}
