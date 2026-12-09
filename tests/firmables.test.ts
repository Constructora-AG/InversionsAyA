import { writeFileSync } from "node:fs";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { Borrador } from "@/lib/documentos/borrador";
import { camposWord, datosDelCliente, llenarLibranza, llenarWord } from "@/lib/documentos/firmables";
import { generarPlan } from "@/lib/finanzas/motor";

// Solicitud de ejemplo (sin base de datos): línea quincenal al 28,3 % EA, 6 cuotas.
const borrador: Borrador = {
  linea: { periodicidad: 0, interes: 28.3 },
  monto: 600000,
  plazo: 6,
  simulacion: null,
  plan: generarPlan({ monto: 600000, plazo: 6, interesEA: 28.3, corretaje: 0, fianza: 0, seguro: 0, cobroSeguro: 2, mensual: false, corretajeAnual: false }),
  cliente: { nombre: "Cliente De Prueba", tipo: "CC", id: "1234567", email: "cliente@ejemplo.com", direccion: "Calle 1 # 2-3", pagaduria: "PAGADURÍA & CÍA S.A.S." },
};
const datos = datosDelCliente(borrador, "2026-11-18")!;
const guardar = (nombre: string, b: Uint8Array) => {
  if (process.env.GUARDAR_DOCS) writeFileSync(`${process.env.GUARDAR_DOCS}/${nombre}`, b);
};

async function textoWord(b: Uint8Array) {
  const xml = await (await JSZip.loadAsync(b)).file("word/document.xml")!.async("string");
  return xml.replace(/<[^>]+>/g, "");
}

describe("documentos para firmar", () => {
  it("pagaré: datos del cliente y fecha, sin marcadores pendientes", async () => {
    const b = await llenarWord("pagare.docx", camposWord(datos));
    guardar("pagare.docx", b);
    const t = await textoWord(b);
    expect(t).not.toMatch(/\{\{|\}\}/);
    expect(t).toContain("CLIENTE DE PRUEBA");
    expect(t).toContain("cédula de ciudadanía No. 1.234.567");
    expect(t).toContain("dieciocho (18) Mes noviembre del Año Dos Mil Veintiséis (2026)");
    expect(t).toContain("cliente@ejemplo.com");
  });

  it("contrato de libranza", async () => {
    const b = await llenarWord("contrato-libranza.docx", camposWord(datos));
    guardar("contrato.docx", b);
    const t = await textoWord(b);
    expect(t).not.toMatch(/\{\{|\}\}/);
    expect(t).toContain("(18) días del mes de noviembre del año 2026");
    expect(t).toContain("CC. 1.234.567");
  });

  it("cliente sin correo ni dirección: línea en blanco, y otro tipo de documento", async () => {
    const sinDatos = datosDelCliente({ ...borrador, cliente: { ...borrador.cliente!, tipo: "CE", email: "0", direccion: "" } }, "2026-11-18")!;
    const t = await textoWord(await llenarWord("pagare.docx", camposWord(sinDatos)));
    expect(t).toContain("Correo. ____");
    expect(t).toContain("Dirección. ____");
    expect(t).toContain("cédula de extranjería No. 1.234.567");

    const w = new ExcelJS.Workbook();
    await w.xlsx.load((await llenarLibranza({ ...borrador, plazo: 21 }, sinDatos)).buffer as ArrayBuffer);
    const ws = w.worksheets[0];
    expect(ws.getCell("D25").value).toBe("CORREO. ____________________");
    const autorizacion = (ws.getCell("B17").value as { richText: { text: string }[] }).richText.map((r) => r.text).join("");
    expect(autorizacion).toContain("número de cedula de extranjeria NO.1234567");
    expect(autorizacion).toContain("en veintiuna (21) quincenas");
  });

  it("libranza en Excel: monto, cuotas y valor en letras", async () => {
    const b = await llenarLibranza(borrador, datos);
    guardar("libranza.xlsx", b);
    const w = new ExcelJS.Workbook();
    await w.xlsx.load(b.buffer as ArrayBuffer);
    const ws = w.worksheets[0];
    const cuota = Math.round(borrador.plan.valorCuota);
    expect(ws.getCell("D8").value).toBe(600000);
    expect(ws.getCell("D9").value).toBe(6);
    expect(ws.getCell("D10").value).toBe(cuota);
    expect(ws.getCell("D12").value).toBe("6 quincenas");
    const autorizacion = (ws.getCell("B17").value as { richText: { text: string }[] }).richText.map((r) => r.text).join("");
    expect(autorizacion).toContain("PAGADURÍA & CÍA S.A.S.");
    expect(autorizacion).toContain(`($${cuota.toLocaleString("es-CO")}), en seis (6) quincenas`);
    // Datos que el sistema no guarda: quedan en blanco para el trabajador.
    expect(autorizacion).toContain("NO.1234567 DE ____");
    expect(autorizacion).toContain("a partir del mes ____");
    expect(ws.getImages()).toHaveLength(1);
  });
});
