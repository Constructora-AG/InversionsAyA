import { describe, expect, it } from "vitest";
import { diasDeMora, plazoMora } from "@/lib/creditos/mora";
import { carteraAFecha } from "@/lib/finanzas/proyeccion";

describe("plazo de mora", () => {
  it("plazo general: 15 días quincenal, 31 mensual; el de la pagaduría manda", () => {
    expect(plazoMora(null, 0)).toBe(15);
    expect(plazoMora(undefined, 1)).toBe(31);
    expect(plazoMora(60, 0)).toBe(60);
    expect(plazoMora(60, 1)).toBe(60);
  });

  it("no hay mora dentro del plazo; el día siguiente es el día 1 de mora", () => {
    expect(diasDeMora(31, 31)).toBe(0);
    expect(diasDeMora(32, 31)).toBe(1);
    expect(diasDeMora(15, 15)).toBe(0);
    expect(diasDeMora(16, 15)).toBe(1);
  });

  it("cartera por edades: quincenal a 15 días, mensual a 31, ENSIS a 60", () => {
    const base = {
      fechaDesembolso: "2026-09-01",
      pagos: [{ periodo: 0, fecha: "2026-09-01", saldo: 1000 }, { periodo: 1, fecha: "2026-11-20", saldo: 900 }],
      tabla: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((periodo) => ({ periodo, capital: 100 })),
    };
    // 20 días sin pago
    expect(carteraAFecha({ ...base, mensual: false }, "2026-12-10").diasMora).toBe(5);
    expect(carteraAFecha({ ...base, mensual: true }, "2026-12-10").diasMora).toBe(0);
    // 45 días sin pago
    expect(carteraAFecha({ ...base, mensual: true }, "2027-01-04").diasMora).toBe(14);
    expect(carteraAFecha({ ...base, mensual: false, diasGraciaMora: 60 }, "2027-01-04").diasMora).toBe(0);
  });
});

describe("cartera por edades con abonos extraordinarios", () => {
  // Quincenal desembolsado el 2026-01-01: cuotas 1..6, abono en el período interno 3.
  const tabla = [1, 2, 3, 4, 5, 6, 7].map((periodo) => ({ periodo, capital: periodo === 3 ? 500 : 100 }));
  const pagos = [
    { periodo: 0, fecha: "2026-01-01", saldo: 1100 },
    { periodo: 1, fecha: "2026-01-15", saldo: 1000 },
    { periodo: 2, fecha: "2026-01-31", saldo: 900 },
    { periodo: 3, fecha: "2026-02-05", saldo: 400, extraordinario: true },
  ];

  it("el abono no cuenta como cuota pagada ni como cuota vencida", () => {
    // 2026-03-17: 75 días desde el desembolso = cuota 5; 40 días sin pago (en mora con 15).
    const r = carteraAFecha({ fechaDesembolso: "2026-01-01", mensual: false, pagos, tabla }, "2026-03-17");
    // Cuota 5 del plan = período interno 6 (el 3 es el abono).
    expect(r.corriente).toBe(100);
    // Vencidas: cuotas 3, 4 y 5 (períodos internos 4, 5 y 6); nunca la fila del abono (500).
    expect([r.d30, r.d60, r.d90, r.d90mas]).toEqual([100, 100, 100, 0]);
  });
});
