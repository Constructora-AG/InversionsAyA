/**
 * Prueba de humo de TODAS las rutas de documentos y exportaciones del frente de cartera,
 * llamando los route handlers con datos reales (solo lectura) y una sesión simulada.
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm vitest run --config tests/vitest.documentos.config.mts
 */
import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

const PERMISOS = new Set(["credito_ver", "pago_ver", "pago_nuevo", "solicitud_ver", "solicitud_nuevo", "credito_desembolso", "solicitud_aprobacion"]);
vi.mock("@/lib/auth/usuario", () => {
  const u = { usuario: "qa_migracion", nombre: "QA Migración", email: "", esAdmin: true, esSuperadmin: false, permisos: PERMISOS, puede: (p: string) => PERMISOS.has(p) };
  return { usuarioActual: async () => u, exigirUsuario: async () => u };
});

const conBD = !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
const ctx = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });
const req = (ruta: string) => new Request(`http://localhost${ruta}`);

let n = 0;
async function esPdf(r: Response) {
  const b = new Uint8Array(await r.arrayBuffer());
  if (process.env.GUARDAR_PDF) (await import("node:fs")).writeFileSync(`${process.env.GUARDAR_PDF}/doc-${++n}.pdf`, b);
  expect(r.status, await Promise.resolve(r.status === 200 ? "" : new TextDecoder().decode(b))).toBe(200);
  expect(r.headers.get("content-type")).toBe("application/pdf");
  expect(new TextDecoder().decode(b.slice(0, 5))).toBe("%PDF-");
  return b.length;
}
async function libro(r: Response) {
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("spreadsheetml");
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await r.arrayBuffer());
  return w;
}

describe.skipIf(!conBD)("documentos y exportaciones (rutas reales)", () => {
  it("PDF de un pago, paz y salvo, proyección, pagos, liquidación y solicitud", async () => {
    const tamaños: Record<string, number> = {};
    tamaños.comprobante = await esPdf(await (await import("@/app/panel/pagos/[id]/comprobante/route")).GET(req("/"), ctx(2368)));
    tamaños.pazYSalvo = await esPdf(await (await import("@/app/panel/creditos/[id]/paz-y-salvo/route")).GET(req("/"), ctx(2)));
    tamaños.proyeccion = await esPdf(await (await import("@/app/panel/creditos/[id]/proyeccion/route")).GET(req("/"), ctx(1)));
    tamaños.pagos = await esPdf(await (await import("@/app/panel/creditos/[id]/pagos-pdf/route")).GET(req("/"), ctx(1)));
    tamaños.liquidacion = await esPdf(await (await import("@/app/panel/creditos/[id]/liquidacion/route")).GET(req("/?fecha=2026-11-27"), ctx(1)));
    tamaños.solicitud = await esPdf(await (await import("@/app/panel/solicitudes/[id]/pdf/route")).GET(req("/"), ctx(1)));
    tamaños.previsualizacion = await esPdf(await (await import("@/app/panel/solicitudes/previsualizacion/route")).GET(req("/?linea=23&monto=2000000&plazo=12&tipo=CC&id=1129541110"), ctx(0) as never));
    console.log("\nPDF (bytes):", tamaños);

    // Errores controlados
    expect((await (await import("@/app/panel/creditos/[id]/paz-y-salvo/route")).GET(req("/"), ctx(1))).status).toBe(404);
    expect((await (await import("@/app/panel/solicitudes/previsualizacion/route")).GET(req("/?linea=23&monto=1&plazo=12"), ctx(0) as never)).status).toBe(400);
  });

  it("Excel del crédito, plan, proyección y plantilla", async () => {
    let w = await libro(await (await import("@/app/panel/creditos/[id]/pagos-xlsx/route")).GET(req("/"), ctx(1)));
    expect(w.getWorksheet("Pagos")!.rowCount).toBeGreaterThan(2);
    w = await libro(await (await import("@/app/panel/creditos/[id]/proyeccion-xlsx/route")).GET(req("/"), ctx(1)));
    expect(w.worksheets[0].rowCount).toBeGreaterThan(2);
    w = await libro(await (await import("@/app/panel/solicitudes/[id]/xlsx/route")).GET(req("/"), ctx(1)));
    expect(w.worksheets[0].rowCount).toBeGreaterThan(2);
    w = await libro(await (await import("@/app/panel/pagos/plantilla/route")).GET());
    expect(w.worksheets[0].getRow(1).values).toEqual([undefined, "Credito", "Valor"]);
  });

  it("exportaciones masivas", async () => {
    const cred = await import("@/app/panel/creditos/exportar/route");
    await esPdf(await cred.GET(req("/?tipo=todos&formato=pdf&pagaduria=NIT|800129395-1&desde=2026-01-01&hasta=2026-11-27")));
    let w = await libro(await cred.GET(req("/?tipo=todos&formato=xlsx&desde=2000-01-01&hasta=2026-11-27")));
    expect(w.worksheets[0].rowCount - 2).toBe(272); // encabezado + totales
    w = await libro(await cred.GET(req("/?tipo=salidas&desde=2026-01-01&hasta=2026-11-27")));
    expect(w.worksheets[0].rowCount - 2).toBe(194);
    w = await libro(await cred.GET(req("/?tipo=cartera&desde=2026-01-01&hasta=2026-11-27&fecha_cartera=2026-11-27")));
    expect(w.worksheets[0].rowCount - 2).toBe(194);

    const sol = await import("@/app/panel/solicitudes/exportar/route");
    await esPdf(await sol.GET(req("/?formato=pdf&desde=2026-10-01&hasta=2026-11-27")));
    w = await libro(await sol.GET(req("/?formato=xlsx")));
    expect(w.worksheets[0].rowCount - 2).toBe(282);

    const pag = await import("@/app/panel/pagos/exportar/route");
    w = await libro(await pag.GET(req("/?tipo=fechas&desde=2026-01-01&hasta=2026-11-27")));
    expect(w.worksheets[0].rowCount - 2).toBe(1886);
    w = await libro(await pag.GET(req("/?tipo=liquidacion&pagaduria=NIT|800129395-1")));
    expect(w.worksheets[0].rowCount).toBeGreaterThan(10);
    expect((await pag.GET(req("/?tipo=liquidacion"))).status).toBe(400);
  });
});
