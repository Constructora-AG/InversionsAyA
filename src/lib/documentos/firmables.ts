import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { Borrador } from "./borrador";
import { cantidadEnLetras, MESES, numeroALetras, pesosEnLetras, tituloEnLetras } from "./letras";

/**
 * Documentos para firmar de una solicitud nueva: pagaré con carta de instrucciones,
 * contrato de libranza (Word) y libranza / autorización de descuento (Excel).
 *
 * Las plantillas son los formatos de la empresa (src/lib/documentos/plantillas/) con
 * marcadores {{CAMPO}} en lugar de los datos del cliente; el resto del texto legal y el
 * formato quedan intactos. Lo que el sistema no guarda (número del pagaré y de la libranza,
 * domicilio, lugar de expedición del documento, mes en que empieza el descuento) queda como
 * línea en blanco para que lo llene el trabajador. No se inventa ningún dato.
 * Para cambiar un formato basta reemplazar el archivo conservando los marcadores.
 */

const CARPETA = path.join(process.cwd(), "src/lib/documentos/plantillas");
const BLANCO = "____________________";

export type DocumentoFirmable = "pagare" | "contrato" | "libranza";

export const DOCUMENTOS_FIRMABLES: Record<DocumentoFirmable, { titulo: string; archivo: string; extension: "docx" | "xlsx" }> = {
  pagare: { titulo: "Pagaré y carta de instrucciones", archivo: "Pagare", extension: "docx" },
  contrato: { titulo: "Contrato de libranza", archivo: "Contrato_de_libranza", extension: "docx" },
  libranza: { titulo: "Libranza (autorización de descuento)", archivo: "Libranza", extension: "xlsx" },
};

export const TIPOS_MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const NOMBRE_TIPO_DOC: Record<string, string> = {
  CC: "cédula de ciudadanía",
  CE: "cédula de extranjería",
  TI: "tarjeta de identidad",
  PA: "pasaporte",
};

/** Como en el formato de libranza (una sola línea en la celda). */
const TIPO_DOC_LIBRANZA: Record<string, string> = { CC: "CEDULA", CE: "CEDULA EXTRANJERIA", TI: "TARJETA IDENTIDAD", PA: "PASAPORTE" };
/** Texto de la autorización de descuento: "identificado(a) con número de cedula NO.…". */
const TIPO_DOC_AUTORIZACION: Record<string, string> = { CC: "cedula", CE: "cedula de extranjeria", TI: "tarjeta de identidad", PA: "pasaporte" };

/** 19619174 → "19.619.174" (solo si es numérico). */
const conPuntos = (id: string) => (/^\d+$/.test(id) ? Number(id).toLocaleString("es-CO") : id);
const texto = (v: unknown) => String(v ?? "").trim();
/** El sistema guarda "0" o vacío cuando no hay dato. */
const dato = (v: unknown) => (texto(v) && texto(v) !== "0" ? texto(v) : "");

export interface DatosFirmables {
  nombre: string;
  tipo: string;
  documento: string;
  correo: string;
  direccion: string;
  pagaduria: string;
  /** Fecha del documento, YYYY-MM-DD (hoy en Bogotá). */
  fecha: string;
}

export function datosDelCliente(b: Borrador, fecha: string): DatosFirmables | null {
  const c = b.cliente;
  if (!c) return null;
  return {
    nombre: texto(c.nombre),
    tipo: texto(c.tipo),
    documento: texto(c.id),
    correo: dato(c.email),
    direccion: dato(c.direccion),
    pagaduria: texto(c.pagaduria),
    fecha,
  };
}

/** Valores de los marcadores de las plantillas de Word. */
export function camposWord(d: DatosFirmables): Record<string, string> {
  const [anio, mes, dia] = d.fecha.split("-").map(Number);
  return {
    NUMERO: "________",
    NOMBRE: d.nombre.toUpperCase(),
    TIPO_DOC: NOMBRE_TIPO_DOC[d.tipo] ?? d.tipo,
    TD: d.tipo,
    DOCUMENTO: conPuntos(d.documento),
    DOMICILIO: BLANCO,
    CORREO: d.correo || BLANCO,
    DIRECCION: d.direccion || BLANCO,
    DIA: String(dia),
    DIA_LETRAS: numeroALetras(dia),
    MES: MESES[mes - 1],
    ANIO: String(anio),
    ANIO_LETRAS: tituloEnLetras(anio),
  };
}

const escaparXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Llena una plantilla .docx reemplazando {{CAMPO}} en el cuerpo del documento. */
export async function llenarWord(plantilla: string, campos: Record<string, string>): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(await readFile(path.join(CARPETA, plantilla)));
  const doc = zip.file("word/document.xml");
  if (!doc) throw new Error(`La plantilla ${plantilla} no es un documento de Word válido.`);
  const xml = await doc.async("string");
  const faltantes = new Set<string>();
  const lleno = xml.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => {
    if (!(k in campos)) faltantes.add(k);
    return escaparXml(campos[k] ?? "");
  });
  if (faltantes.size) throw new Error(`Faltan datos para la plantilla ${plantilla}: ${[...faltantes].join(", ")}`);
  zip.file("word/document.xml", lleno);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Libranza / autorización de descuento por nómina (formato LIBRANZA.xlsx). */
export async function llenarLibranza(b: Borrador, d: DatosFirmables): Promise<Uint8Array> {
  const w = new ExcelJS.Workbook();
  await w.xlsx.readFile(path.join(CARPETA, "libranza.xlsx"));
  const ws = w.worksheets[0];

  const [anio, mes, dia] = d.fecha.split("-");
  const mensual = Number(b.linea.periodicidad) !== 0;
  const unidad = mensual ? (b.plazo === 1 ? "mes" : "meses") : b.plazo === 1 ? "quincena" : "quincenas";
  // Con extraordinarias pactadas, la cuota que se descuenta por nómina es la reducida.
  const cuota = Math.round(b.simulacion?.valorCuota ?? b.plan.valorCuota);
  const documento = /^\d+$/.test(d.documento) ? Number(d.documento) : d.documento;
  const fuente = { size: 9, color: { argb: "FF000000" }, name: "Calibri", family: 2 };

  ws.getCell("F2").value = `${dia}/${mes}/${anio}`;
  ws.getCell("D4").value = d.nombre;
  ws.getCell("D5").value = TIPO_DOC_LIBRANZA[d.tipo] ?? d.tipo;
  ws.getCell("D6").value = documento;
  ws.getCell("D7").value = d.pagaduria;
  ws.getCell("D8").value = b.monto;
  ws.getCell("D9").value = b.plazo;
  ws.getCell("B10").value = `Valor máximo de cuota ${mensual ? "Mensual" : "Quincenal"}:`;
  ws.getCell("D10").value = cuota;
  ws.getCell("D11").value = Math.round(b.simulacion?.totalCuotas ?? b.plan.totalCuotas);
  ws.getCell("D12").value = `${b.plazo} ${unidad}`;
  ws.getCell("D13").value = Number(b.linea.interes) / 100;
  ws.getCell("B17").value = {
    richText: [
      { font: { ...fuente, bold: true }, text: `Yo ${d.nombre}` },
      {
        font: fuente,
        text: `, identificado(a) con número de ${TIPO_DOC_AUTORIZACION[d.tipo] ?? d.tipo} NO.${d.documento} DE ${BLANCO}, autorizo a la Sociedad ${d.pagaduria}, para descontar por nomina a favor de la sociedad INVERSIONES Y SOLUCIONES A&A S.A.S., para que a partir del mes ${BLANCO}`,
      },
      {
        font: { ...fuente, bold: true },
        text: ` por concepto de préstame descuente la suma de ${pesosEnLetras(cuota)} ($${cuota.toLocaleString("es-CO")}), en ${cantidadEnLetras(b.plazo, mensual ? "masculino" : "femenino")} (${b.plazo}) ${unidad}. Autorizo a usted irrevocablemente para retener de mi salario, primas, bonificaciones, liquidaciones, indemnizaciones, seguros y cualquiera otra remuneración o prestación legal o extra legal a que tenga derecho. `,
      },
    ],
  };
  ws.getCell("B23").value = `Fecha de Firma (Vb) ${d.nombre}`;
  ws.getCell("D24").value = `${d.tipo}. ${d.documento}`;
  ws.getCell("D25").value = `CORREO. ${d.correo || BLANCO}`;
  ws.getCell("D26").value = `DIRECCION. ${d.direccion || BLANCO}`;

  return new Uint8Array(await w.xlsx.writeBuffer());
}
