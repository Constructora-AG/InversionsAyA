/**
 * Prueba de ESCRITURA del frente de cartera contra la base real. Solo corre con ESCRITURAS=1.
 * Respaldar antes y restaurar después con los scripts qa_respaldo.sql / qa_restaurar.sql.
 *   ESCRITURAS=1 SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm vitest run --config tests/vitest.documentos.config.mts tests/escrituras.test.tsx
 */
import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/usuario", () => {
  const u = { usuario: "qa_migracion", nombre: "QA", email: "", esAdmin: true, esSuperadmin: false, permisos: new Set(), puede: () => true };
  return { usuarioActual: async () => u, exigirUsuario: async () => u };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); } }));

const URL_BASE = process.env.SUPABASE_URL!;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
async function get<T>(ruta: string): Promise<T> {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  return (await r.json()) as T;
}
const vacio = () => new FormData();

describe.skipIf(process.env.ESCRITURAS !== "1")("escrituras de cartera", () => {
  it("importación de pagos: filas buenas y malas, en orden", async () => {
    const { importarPagos } = await import("@/app/panel/pagos/importar/acciones");
    const [c1] = await get<{ valor_cuota: number; saldo: number }[]>("v_creditos?consecutivo=eq.1&select=valor_cuota,saldo");
    const w = new ExcelJS.Workbook();
    const ws = w.addWorksheet("Hoja1");
    ws.addRow(["Credito", "Valor"]);
    ws.addRow([1, Math.round(Number(c1.valor_cuota))]);
    ws.addRow([268, "200.375"]);
    ws.addRow([99999, 1000]);
    ws.addRow([1, null]);
    ws.addRow(["abc", 100]);
    ws.addRow([2, 1000]); // crédito terminado
    const buf = await w.xlsx.writeBuffer();
    const fd = new FormData();
    fd.set("fecha", "2026-11-27");
    fd.set("archivo", new File([buf as ArrayBuffer], "pagos.xlsx"));
    const r = await importarPagos({}, fd);
    console.log("\nIMPORTACIÓN:", r.resumen, r.filas?.map((f) => `${f.fila}:${f.ok ? "OK" : "ERR"} ${f.mensaje}`));
    expect(r.resumen).toBe("Se importaron 2 de 6 pagos con errores.");
    expect(r.filas!.map((f) => f.ok)).toEqual([true, true, false, false, false, false]);

    const pagos268 = await get<{ periodo: number; amortizacion_cuota: number; intereses: number }[]>("pagos?credito=eq.268&order=periodo");
    expect(pagos268.at(-1)!.periodo).toBe(1);
    expect(Math.round(pagos268.at(-1)!.intereses)).toBe(7381); // 3 días al 28,30 % EA sobre 3.600.000

    // Archivo inválido
    const fd2 = new FormData();
    fd2.set("fecha", "2026-11-27");
    fd2.set("archivo", new File([new TextEncoder().encode("no soy excel")], "x.xlsx"));
    expect((await importarPagos({}, fd2)).error).toMatch(/no es un Excel/);
  });

  it("eliminar pago: solo el último, revierte saldo y cuota", async () => {
    const { eliminarPago } = await import("@/app/panel/creditos/[id]/acciones");
    const pagos = await get<{ id: number; periodo: number }[]>("pagos?credito=eq.1&order=periodo");
    const penultimo = pagos.at(-2)!;
    expect((await eliminarPago(1, penultimo.id, {}, vacio())).error).toMatch(/último pago/);
    const ultimo = pagos.at(-1)!;
    expect((await eliminarPago(1, ultimo.id, {}, vacio())).ok).toBe(true);
    const [c] = await get<{ ultima_cuota: number }[]>("creditos?consecutivo=eq.1&select=ultima_cuota");
    expect(c.ultima_cuota).toBe(penultimo.periodo + 1);
    const desembolso = pagos.find((p) => p.periodo === 0)!;
    const pagos268 = await get<{ id: number }[]>("pagos?credito=eq.268&order=periodo");
    expect((await eliminarPago(268, pagos268[0].id, {}, vacio())).error).toMatch(/desembolso/);
    void desembolso;
  });

  it("recalcular crédito #59 con sus parámetros y solicitud reescrita", async () => {
    const { recalcularAccion } = await import("@/app/panel/creditos/[id]/acciones");
    const [s] = await get<{ interes: number; seguro: number; cobro_seguro: number; corretaje: number; fianza: number }[]>("solicitudes?consecutivo=eq.63");
    const fd = new FormData();
    fd.set("interes", String(s.interes)); fd.set("seguro", String(s.seguro)); fd.set("cobro_seguro", String(s.cobro_seguro));
    fd.set("corretaje", String(s.corretaje)); fd.set("fianza", String(s.fianza)); fd.set("cuotas_restantes", "8");
    const r = await recalcularAccion(59, {}, fd);
    console.log("RECÁLCULO:", r);
    expect(r.ok).toBe(true);
    const tabla = await get<{ periodo: number }[]>("tablas_amortizacion?credito=eq.59&order=periodo&select=periodo");
    const pagos = await get<{ periodo: number }[]>("pagos?credito=eq.59&order=periodo&select=periodo");
    expect(tabla.at(-1)!.periodo).toBe(pagos.at(-1)!.periodo + 8);
    const [s2] = await get<{ tiempo_meses: number }[]>("solicitudes?consecutivo=eq.63&select=tiempo_meses");
    expect(s2.tiempo_meses).toBe(pagos.at(-1)!.periodo + 8);
    fd.set("cuotas_restantes", "0");
    expect((await recalcularAccion(59, {}, fd)).error).toMatch(/al menos 1/);
  });

  it("modificar solicitud #280: en proceso y luego aprobar con terceros y cuenta", async () => {
    const { modificarSolicitud } = await import("@/app/panel/solicitudes/[id]/acciones");
    const base = (decision: string) => {
      const fd = new FormData();
      fd.set("decision", decision); fd.set("monto", "1.500.000"); fd.set("plazo", "10"); fd.set("interes", "28,3"); fd.set("seguro", "0");
      fd.set("tercero_corretaje", "NIT|0"); fd.set("tercero_fianza", "NIT|0"); fd.set("tercero_seguro", "NIT|860009174");
      fd.set("banco", "0"); fd.set("cuenta", ""); fd.set("tipo_cuenta", "1");
      return fd;
    };
    const r1 = await modificarSolicitud(280, {}, base("3"));
    expect(r1.ok).toBe(true);
    const [s] = await get<{ estado: number; monto_solicitado: number; id_seguro: string; tiempo_meses: number }[]>("solicitudes?consecutivo=eq.280&select=estado,monto_solicitado,id_seguro,tiempo_meses");
    expect([s.estado, Number(s.monto_solicitado), s.id_seguro, s.tiempo_meses]).toEqual([3, 1500000, "860009174", 10]);
    const tabla = await get<unknown[]>("tablas_amortizacion?solicitud=eq.280&select=periodo");
    expect(tabla.length).toBe(11);

    expect((await modificarSolicitud(280, {}, base("1"))).error).toMatch(/banco y la cuenta/);
    const fd = base("1"); fd.set("banco", "1"); fd.set("cuenta", "123456");
    await expect(modificarSolicitud(280, {}, fd)).rejects.toThrow(/REDIRECT:\/panel\/creditos\/\d+\?aprobado=1/);
    const [s3] = await get<{ estado: number }[]>("solicitudes?consecutivo=eq.280&select=estado");
    expect(s3.estado).toBe(1);
    expect((await modificarSolicitud(280, {}, base("3"))).error).toMatch(/Solo se modifican/);
  });
});
