import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buscarPagoIgual, coincidenciasOtraFecha } from "@/lib/creditos/pagos-iguales";

/** Base en memoria con lo mínimo que usan la ficha y la importación. Los datos son inventados. */
interface Pago { credito: number; periodo: number; fecha: string; amortizacion_cuota: number; saldo: number }
const base = vi.hoisted(() => ({ pagos: [] as Pago[], estados: {} as Record<number, number>, fallarEn: null as number | null, fallarComprobacion: false }));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/usuario", () => ({ exigirUsuario: async () => ({ usuario: "prueba", puede: () => true }) }));
vi.mock("@/lib/formato", async (original) => ({ ...(await original<object>()), hoyBogota: () => "2026-12-15" }));
vi.mock("@/lib/db", () => {
  const consulta = (tabla: string) => {
    const filtros: ((f: Record<string, unknown>) => boolean)[] = [];
    let uno = false;
    const filas = () => {
      if (tabla === "creditos") {
        return Object.entries(base.estados).map(([id, estado]) => ({
          consecutivo: Number(id), estado, solicitud: Number(id),
          solicitudes: { interes: 24, cobro_seguro: 2, seguro: 0, periodicidad: 0, tiempo_meses: 24, valor_cuota: 150000, corretaje: 0 },
        }));
      }
      return [...base.pagos].sort((a, b) => b.periodo - a.periodo);
    };
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => {
        if (tabla === "creditos" && v === base.fallarEn) throw new Error("conexión perdida");
        filtros.push((f) => f[c] === v);
        return q;
      },
      gt: (c: string, v: number) => { filtros.push((f) => Number(f[c]) > v); return q; },
      in: (c: string, v: unknown[]) => {
        if (base.fallarComprobacion) throw new Error("conexión perdida");
        filtros.push((f) => v.includes(f[c]));
        return q;
      },
      gte: (c: string, v: string) => { filtros.push((f) => String(f[c]) >= v); return q; },
      lte: (c: string, v: string) => { filtros.push((f) => String(f[c]) <= v); return q; },
      range: () => q,
      maybeSingle: () => { uno = true; return q; },
      then: (listo: (r: unknown) => unknown) => {
        const r = (filas() as unknown as Record<string, unknown>[]).filter((f) => filtros.every((x) => x(f)));
        return Promise.resolve({ data: uno ? (r[0] ?? null) : r, error: null, count: 0 }).then(listo);
      },
    };
    return q;
  };
  return {
    ok: (r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; },
    db: () => ({
      from: consulta,
      rpc: async (_f: string, p: Record<string, number | string>) => {
        base.pagos.push({ credito: Number(p.p_credito), periodo: Number(p.p_periodo), fecha: String(p.p_fecha), amortizacion_cuota: Number(p.p_valor), saldo: Number(p.p_saldo) });
        return { data: 1, error: null };
      },
    }),
  };
});

const desembolso = (credito: number): Pago => ({ credito, periodo: 0, fecha: "2026-11-30", amortizacion_cuota: 0, saldo: 3_000_000 });
const cuotas = (credito: number) => base.pagos.filter((p) => p.credito === credito && p.periodo > 0);

beforeEach(() => {
  base.pagos = [desembolso(1), desembolso(2), desembolso(3)];
  base.estados = { 1: 2, 2: 2, 3: 2 };
  base.fallarEn = null;
  base.fallarComprobacion = false;
});

describe("pago igual", () => {
  const pagos = [{ periodo: 0, fecha: "2026-12-15", valor: 150000 }, { periodo: 1, fecha: "2026-11-30", valor: 150000 }, { periodo: 2, fecha: "2026-12-15", valor: 150000 }];
  it("es el de la misma fecha y valor; el desembolso no cuenta", () => {
    expect(buscarPagoIgual(pagos, "2026-12-15", 150000)?.periodo).toBe(2);
    expect(buscarPagoIgual(pagos.slice(0, 2), "2026-12-15", 150000)).toBeNull();
  });
  it("otro valor u otra fecha es otro pago; los centavos guardados no lo cambian", () => {
    expect(buscarPagoIgual(pagos, "2026-12-15", 150001)).toBeNull();
    expect(buscarPagoIgual(pagos, "2026-12-14", 150000)).toBeNull();
    expect(buscarPagoIgual([{ periodo: 1, fecha: "2026-12-15", valor: 150000.00000001 }], "2026-12-15", 150000)?.periodo).toBe(1);
  });
});

describe("filas con un pago igual en otra fecha cercana", () => {
  const pago = (fecha: string, valor = 150000) => [{ credito: 1, periodo: 3, fecha, valor }];
  const filas = [{ credito: 1, valor: 150000 }];
  it("avisa a 9 días, no a 10: dos quincenas seguidas no son un error", () => {
    expect(coincidenciasOtraFecha(filas, pago("2026-12-06"), "2026-12-15")).toEqual([{ credito: 1, valor: 150000, fecha: "2026-12-06" }]);
    expect(coincidenciasOtraFecha(filas, pago("2026-12-05"), "2026-12-15")).toEqual([]);
    expect(coincidenciasOtraFecha(filas, pago("2026-11-30"), "2026-12-15")).toEqual([]);
  });
  it("también si el pago registrado es posterior a la fecha elegida", () => {
    expect(coincidenciasOtraFecha(filas, pago("2026-12-16"), "2026-12-10")).toHaveLength(1);
  });
  it("la misma fecha, otro valor u otro crédito no cuentan", () => {
    expect(coincidenciasOtraFecha(filas, pago("2026-12-15"), "2026-12-15")).toEqual([]);
    expect(coincidenciasOtraFecha(filas, pago("2026-12-10", 150001), "2026-12-15")).toEqual([]);
    expect(coincidenciasOtraFecha([{ credito: 2, valor: 150000 }], pago("2026-12-10"), "2026-12-15")).toEqual([]);
  });
});

describe("importar pagos", () => {
  async function importar(filas: (string | number)[][], campos: Record<string, string> = {}) {
    const { importarPagos } = await import("@/app/panel/pagos/importar/acciones");
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet("Hoja1");
    hoja.addRow(["Credito", "Valor"]);
    filas.forEach((f) => hoja.addRow(f));
    const form = new FormData();
    for (const [c, v] of Object.entries({ fecha: "2026-12-15", ...campos })) form.set(c, v);
    form.set("archivo", new File([(await libro.xlsx.writeBuffer()) as ArrayBuffer], "pagos.xlsx"));
    return importarPagos({}, form);
  }

  it("subir dos veces el mismo archivo no duplica pagos", async () => {
    const archivo = [[1, 150000], [2, 200000]];
    expect((await importar(archivo)).filas!.map((f) => f.ok)).toEqual([true, true]);
    const segunda = await importar(archivo);
    expect(segunda.filas!.map((f) => f.ok)).toEqual([false, false]);
    expect(segunda.filas![0].mensaje).toMatch(/Ya estaba registrado/);
    expect(cuotas(1)).toHaveLength(1);
    expect(cuotas(2)).toHaveLength(1);
  });

  it("si la base falla en una fila, informa las demás y al repetir solo entra la que faltó", async () => {
    const archivo = [[1, 150000], [2, 200000], [3, 250000]];
    base.fallarEn = 2;
    const primera = await importar(archivo);
    expect(primera.filas!.map((f) => f.ok)).toEqual([true, false, true]);
    expect(primera.filas![1].mensaje).toMatch(/Vuelva a subir el archivo/);
    base.fallarEn = null;
    expect((await importar(archivo)).filas!.map((f) => f.ok)).toEqual([false, true, false]);
    expect([1, 2, 3].map((c) => cuotas(c).length)).toEqual([1, 1, 1]);
  });

  it("subir el mismo archivo con otra fecha no registra nada hasta confirmarlo", async () => {
    const archivo = [[1, 150000], [2, 200000]];
    expect((await importar(archivo, { fecha: "2026-12-10" })).fecha).toBe("2026-12-10");
    const otraFecha = await importar(archivo, { fecha: "2026-12-15" });
    expect(otraFecha.filas).toBeUndefined();
    expect(otraFecha.confirmar).toMatch(/2 de 2 filas.*10 dic 2026/);
    expect(cuotas(1)).toHaveLength(1);
    expect((await importar(archivo, { fecha: "2026-12-15", confirmar_otra_fecha: "1" })).filas!.map((f) => f.ok)).toEqual([true, true]);
    expect(cuotas(1)).toHaveLength(2);
  });

  it("si no puede comprobar si ya se importó, no registra nada", async () => {
    base.fallarComprobacion = true;
    expect((await importar([[1, 150000]])).error).toMatch(/No se registró nada/);
    expect(cuotas(1)).toHaveLength(0);
  });

  it("dos filas iguales en el archivo: registra una y dice que la otra está repetida en el archivo", async () => {
    const r = await importar([[1, 150000], [2, 200000], [1, 150000]]);
    expect(r.filas!.map((f) => f.ok)).toEqual([true, true, false]);
    expect(r.filas![2].mensaje).toMatch(/^Fila repetida/);
    expect(cuotas(1)).toHaveLength(1);
  });

  it("el pago que terminó el crédito también se reconoce como ya registrado", async () => {
    base.pagos.push({ credito: 1, periodo: 1, fecha: "2026-12-15", amortizacion_cuota: 150000, saldo: 0 });
    base.estados[1] = 5;
    expect((await importar([[1, 150000]])).filas![0].mensaje).toMatch(/Ya estaba registrado/);
  });
});

describe("registrar pago en la ficha", () => {
  async function pagar(campos: Record<string, string>) {
    const { registrarPagoAccion } = await import("@/app/panel/creditos/[id]/acciones");
    const form = new FormData();
    for (const [c, v] of Object.entries({ fecha: "2026-12-15", valor: "150.000", ...campos })) form.set(c, v);
    return registrarPagoAccion(1, {}, form);
  }

  it("reenviar el mismo formulario no registra otro pago", async () => {
    expect((await pagar({ periodo_anterior: "0" })).ok).toBe(true);
    expect((await pagar({ periodo_anterior: "0" })).error).toMatch(/pago más reciente/);
    expect(cuotas(1)).toHaveLength(1);
  });

  it("sin el período que mostraba la pantalla no se registra", async () => {
    expect((await pagar({})).error).toMatch(/pago más reciente/);
    expect(cuotas(1)).toHaveLength(0);
  });

  it("otro pago con la misma fecha y valor exige confirmación", async () => {
    await pagar({ periodo_anterior: "0" });
    const sinConfirmar = await pagar({ periodo_anterior: "1" });
    expect(sinConfirmar.repetido).toBe(true);
    expect(cuotas(1)).toHaveLength(1);
    expect((await pagar({ periodo_anterior: "1", confirmar_repetido: "1" })).ok).toBe(true);
    expect(cuotas(1)).toHaveLength(2);
  });
});
