import { describe, expect, it } from "vitest";
import { generarPlan, type ParametrosPlan } from "@/lib/finanzas/motor";
import {
  esFechaDePago, fechaPagoAnterior, planConExtraordinariasPactadas, proyectarTrasAbono, simularPlanConExtraordinarias,
  tablaParaGuardar, type CuotaExtraordinaria,
} from "@/lib/finanzas/extraordinarias";
import { numerarCuotas, sinAbonos } from "@/lib/creditos/abonos";

const base: ParametrosPlan = {
  monto: 1_500_000, plazo: 24, interesEA: 24.5, corretaje: 10, fianza: 0, seguro: 0, cobroSeguro: 2, mensual: false, corretajeAnual: false,
};

function simular(p: ParametrosPlan, primera: string, extras: CuotaExtraordinaria[] = []) {
  const r = simularPlanConExtraordinarias(p, primera, extras);
  if (!r.ok) throw new Error(r.mensaje);
  return r.plan;
}
const normales = <T extends { tipo: string; periodo: number | null }>(filas: T[]) => filas.filter((f) => f.tipo === "cuota" && (f.periodo ?? 0) > 0);
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("fechas de pago", () => {
  it("valida y retrocede según la periodicidad", () => {
    expect(esFechaDePago("2027-01-15", false)).toBe(true);
    expect(esFechaDePago("2027-02-28", false)).toBe(true);
    expect(esFechaDePago("2027-01-10", false)).toBe(false);
    expect(esFechaDePago("2027-01-15", true)).toBe(false);
    expect(esFechaDePago("2027-01-31", true)).toBe(true);
    expect(fechaPagoAnterior("2027-01-15", false)).toBe("2026-12-31");
    expect(fechaPagoAnterior("2027-01-31", false)).toBe("2027-01-15");
    expect(fechaPagoAnterior("2027-03-31", true)).toBe("2027-02-28");
  });
});

describe("plan sin extraordinarias", () => {
  // Debe coincidir EXACTAMENTE con generarPlan(): es el plan que se guarda y se valida contra producción.
  it.each([
    ["quincenal, seguro fijo", base],
    ["mensual, seguro en la cuota", { ...base, mensual: true, plazo: 36, cobroSeguro: 0 as const, seguro: 1200 }],
    ["quincenal, seguro en la cuota", { ...base, cobroSeguro: 0 as const, seguro: 1500, fianza: 5 }],
    ["mensual, seguro prorrateado", { ...base, mensual: true, plazo: 18, cobroSeguro: 1 as const, seguro: 800 }],
    ["mensual, corretaje anual", { ...base, mensual: true, plazo: 48, corretajeAnual: true }],
    ["quincenal, corretaje anual", { ...base, plazo: 72, corretajeAnual: true }],
  ])("%s", (_, p) => {
    const esperado = generarPlan(p);
    const plan = simular(p, p.mensual ? "2027-01-31" : "2027-01-15");
    expect(plan.filas.map(({ periodo, intereses, seguro, capital, cuota, saldo }) => ({ periodo, intereses, seguro, capital, cuota, saldo })))
      .toEqual(esperado.tabla.map(({ periodo, intereses, seguro, capital, cuota, saldo }) => ({ periodo, intereses, seguro, capital, cuota, saldo })));
    expect(plan.totalIntereses).toBeCloseTo(esperado.totalIntereses, 6);
    expect(plan.totalCuotas).toBeCloseTo(esperado.totalCuotas, 6);
    expect(plan.valorPagare).toBeCloseTo(esperado.valorPagare, 6);
  });

  it("asigna fechas de pago a las cuotas", () => {
    const plan = simular(base, "2027-01-15");
    expect(plan.filas.slice(1, 5).map((f) => f.fecha)).toEqual(["2027-01-15", "2027-01-31", "2027-02-15", "2027-02-28"]);
  });
});

describe("plan con extraordinarias", () => {
  const sinExtras = simular(base, "2027-01-15");

  it("la cuota no cambia y el crédito termina antes (ejemplo de la maqueta)", () => {
    const plan = simular(base, "2027-01-15", [{ fecha: "2027-06-20", valor: 300_000 }]);
    expect(plan.cuotas).toBe(20);
    expect(plan.valorCuota).toBeCloseTo(sinExtras.valorCuota, 6);
    // Todas las cuotas valen lo mismo que sin extraordinaria, salvo la última (liquida el saldo).
    const ns = normales(plan.filas);
    for (const f of ns.slice(0, -1)) expect(f.cuota).toBeCloseTo(sinExtras.valorCuota, 6);
    expect(ns.at(-1)!.cuota).toBeLessThanOrEqual(sinExtras.valorCuota);
    expect(plan.filas.at(-1)!.saldo).toBe(0);
    expect(plan.totalCapital).toBeCloseTo(plan.valorPagare, 4);
    expect(Math.round(sinExtras.totalIntereses - plan.totalIntereses)).toBe(31_634);
  });

  it("las cuotas antes de la extraordinaria son idénticas al plan sin ella", () => {
    const plan = simular(base, "2027-01-15", [{ fecha: "2027-06-20", valor: 300_000 }]);
    const i = plan.filas.findIndex((f) => f.tipo === "extraordinaria");
    expect(plan.filas.slice(0, i)).toEqual(sinExtras.filas.slice(0, i));
  });

  it("la extraordinaria es una fila propia, sin número, y no altera la numeración", () => {
    const plan = simular(base, "2027-01-15", [{ fecha: "2027-06-20", valor: 300_000 }]);
    const i = plan.filas.findIndex((f) => f.tipo === "extraordinaria");
    expect(plan.filas[i]).toMatchObject({ periodo: null, fecha: "2027-06-20", capital: 300_000, cuota: 300_000 });
    expect(plan.filas[i - 1]).toMatchObject({ periodo: 11, fecha: "2027-06-15" });
    expect(plan.filas[i + 1]).toMatchObject({ periodo: 12, fecha: "2027-06-30" });
    expect(normales(plan.filas).map((f) => f.periodo)).toEqual(Array.from({ length: 20 }, (_, k) => k + 1));
    // El período que contiene el abono cobra menos interés: el saldo menor causa interés desde el 20 jun.
    expect(plan.filas[i + 1].intereses).toBeLessThan(sinExtras.filas.find((f) => f.periodo === 12)!.intereses);
  });

  it("varias extraordinarias, una en la misma fecha de una cuota", () => {
    const plan = simular(base, "2027-01-15", [
      { fecha: "2027-08-15", valor: 200_000 },
      { fecha: "2027-06-30", valor: 300_000 },
    ]);
    const extras = plan.filas.filter((f) => f.tipo === "extraordinaria");
    expect(extras.map((f) => f.fecha)).toEqual(["2027-06-30", "2027-08-15"]);
    // En la fecha de una cuota, primero se paga la cuota y luego el abono.
    const i = plan.filas.findIndex((f) => f.fecha === "2027-06-30" && f.tipo === "extraordinaria");
    expect(plan.filas[i - 1]).toMatchObject({ tipo: "cuota", fecha: "2027-06-30" });
    for (const f of normales(plan.filas).slice(0, -1)) expect(f.cuota).toBeCloseTo(sinExtras.valorCuota, 6);
    expect(plan.totalExtraordinarias).toBe(500_000);
    expect(plan.totalCapital).toBeCloseTo(plan.valorPagare, 4);
  });

  it("una extraordinaria antes de la primera cuota fija la cuota del plan", () => {
    const plan = simular(base, "2027-01-15", [{ fecha: "2027-01-05", valor: 100_000 }]);
    for (const f of normales(plan.filas).slice(0, -1)) expect(f.cuota).toBeCloseTo(sinExtras.valorCuota, 6);
    expect(plan.cuotas).toBeLessThan(24);
  });

  it("una extraordinaria por todo el saldo termina el crédito", () => {
    const saldo = sinExtras.filas.find((f) => f.fecha === "2027-03-15")!.saldo;
    const plan = simular(base, "2027-01-15", [{ fecha: "2027-03-15", valor: saldo }]);
    expect(plan.filas.at(-1)).toMatchObject({ tipo: "extraordinaria", saldo: 0 });
  });

  it.each([
    ["primera cuota en un día que no es de pago", "2027-01-10", [], /día 15 o el último/],
    ["extraordinaria mayor al saldo", "2027-01-15", [{ fecha: "2027-02-20", valor: 9_000_000 }], /supera el saldo/],
    ["extraordinaria después del plan", "2027-01-15", [{ fecha: "2030-01-01", valor: 1000 }], /después de la última cuota/],
    ["extraordinaria antes del crédito", "2027-01-15", [{ fecha: "2026-12-01", valor: 1000 }], /anterior al primer período/],
    ["valor cero", "2027-01-15", [{ fecha: "2027-02-20", valor: 0 }], /mayor a cero/],
  ] as const)("rechaza: %s", (_, primera, extras, mensaje) => {
    const r = simularPlanConExtraordinarias(base, primera, [...extras]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(mensaje);
  });
});

describe("casos encontrados en las revisiones", () => {
  it("corretaje anual con extraordinarias (provisional): la cuota se mantiene, el plan se salda y termina antes", () => {
    const p = { ...base, mensual: true, plazo: 48, corretajeAnual: true };
    const r = simularPlanConExtraordinarias(p, "2027-01-31", [{ fecha: "2027-03-10", valor: 200_000 }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const cuotas = r.plan.filas.filter((f) => f.tipo === "cuota" && f.periodo);
    expect(Math.round(r.plan.valorCuota)).toBe(Math.round(generarPlan(p).valorCuota));
    expect(r.plan.cuotas).toBeLessThan(48);
    expect(cuotas.at(-1)!.saldo).toBe(0);
    expect(Math.max(...cuotas.map((f) => f.cuota))).toBeLessThanOrEqual(r.plan.valorCuota + 0.01);
  });

  it("abono en un crédito con corretaje anual antes del aniversario: el recargo se cobra sobre el saldo después del abono", () => {
    const e = {
      saldo: 1_000_000, periodoAbono: 6, cuotasPendientes: 43, valorCuota: 52_088, interesEA: 24.5, mensual: true,
      seguro: 0, cobroSeguro: 2 as const,
    };
    const r = proyectarTrasAbono({ ...e, corretajeAnual: { porcentaje: 10, cuotasPagadas: 5 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Cuota 12 = séptima fila proyectada (5 cuotas pagadas): el saldo sube un 10 %.
    const antes = r.filas[5].saldo;
    expect(r.recargaCorretaje).toBeCloseTo(antes * 0.1, 2);
    expect(r.filas.at(-1)!.saldo).toBe(0);
    // Sin corretaje anual el plan es más corto.
    const sin = proyectarTrasAbono(e);
    expect(sin.ok && sin.cuotasRestantes).toBeLessThan(r.cuotasRestantes);
  });

  it("abono después del primer aniversario: no hay más recargos", () => {
    const r = proyectarTrasAbono({
      saldo: 500_000, periodoAbono: 15, cuotasPendientes: 34, valorCuota: 52_088, interesEA: 24.5, mensual: true,
      seguro: 0, cobroSeguro: 2, corretajeAnual: { porcentaje: 10, cuotasPagadas: 14 },
    });
    expect(r.ok && r.recargaCorretaje).toBe(0);
  });

  it("extraordinaria en la fecha de la última cuota, con el crédito ya pagado: error, no desaparece", () => {
    const sin = simular(base, "2027-01-15");
    const r = simularPlanConExtraordinarias(base, "2027-01-15", [{ fecha: sin.filas.at(-1)!.fecha!, valor: 1000 }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(/después de la última cuota/);
  });

  it("abono sin cuotas suficientes para pagar el saldo: error, no una cuota final gigante", () => {
    const r = proyectarTrasAbono({ saldo: 1_000_000, periodoAbono: 20, cuotasPendientes: 5, valorCuota: 100_000, interesEA: 24.5, mensual: false, seguro: 0, cobroSeguro: 2 });
    expect(r.ok).toBe(false);
  });

  it("quincenal con seguro en la cuota: sigue la regla del plan original sin subir la cuota vigente", () => {
    const r = proyectarTrasAbono({ saldo: 800_000, periodoAbono: 6, cuotasPendientes: 30, valorCuota: 45_000, interesEA: 24.5, mensual: false, seguro: 2000, cobroSeguro: 0 });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.filas[0].cuota).toBeLessThanOrEqual(45_000 + 1e-6);
    // Como en el plan original de estas líneas, la cuota solo sube gradualmente (sin saltos).
    const ns = r.filas.slice(0, -1);
    for (let i = 1; i < ns.length; i++) {
      expect(ns[i].cuota).toBeGreaterThanOrEqual(ns[i - 1].cuota - 1e-6);
      expect(ns[i].cuota - ns[i - 1].cuota).toBeLessThan(45_000 * 0.002);
    }
    expect(r.filas.at(-1)!.saldo).toBe(0);
  });

  // Antes se rechazaban casi todos los abonos de estas líneas («el crédito está atrasado»).
  const quincenalSeguro: ParametrosPlan = { ...base, monto: 2_000_000, plazo: 48, cobroSeguro: 0, seguro: 1500 };
  it.each([1, 5, 12, 24, 40])("quincenal con seguro en la cuota: abono pequeño tras la cuota %i se acepta", (k) => {
    const plan = generarPlan(quincenalSeguro);
    const fila = plan.tabla[k];
    const r = proyectarTrasAbono({
      saldo: fila.saldo - 10_000, periodoAbono: k + 1, cuotasPendientes: 48 - k, valorCuota: plan.tabla[k + 1].cuota,
      interesEA: 24.5, mensual: false, seguro: 1500, cobroSeguro: 0,
    });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.cuotasRestantes).toBeLessThanOrEqual(48 - k);
    expect(r.filas.at(-1)!.saldo).toBe(0);
  });

  it.each([1_000, 50_000])("quincenal con seguro en la cuota: la simulación acepta una extraordinaria de %i", (valor) => {
    const plan = simular(quincenalSeguro, "2027-01-15", [{ fecha: "2027-03-20", valor }]);
    expect(plan.filas.at(-1)!.saldo).toBe(0);
    expect(plan.cuotas).toBeLessThanOrEqual(48);
    // La cuota informada es la que se cobra después de la extraordinaria.
    const despues = normales(plan.filas).find((f) => f.fecha! > "2027-03-20")!;
    expect(plan.valorCuota).toBeCloseTo(despues.cuota, 6);
  });

  it("sin cuota fantasma de $0 al final por residuos de punto flotante", () => {
    const p: ParametrosPlan = { monto: 1_814_169, plazo: 14, interesEA: 20.7, corretaje: 1.42, fianza: 3.57, seguro: 800, cobroSeguro: 1, mensual: true, corretajeAnual: false };
    const plan = simular(p, "2027-01-31", [{ fecha: "2027-06-20", valor: 219_175 }]);
    for (const f of normales(plan.filas)) expect(f.cuota).toBeGreaterThan(1);
    expect(plan.cuotas).toBe(normales(plan.filas).length);
  });
});

describe("abono extraordinario real", () => {
  const entrada = { saldo: 900_000, periodoAbono: 6, cuotasPendientes: 18, valorCuota: 76_908, interesEA: 24.5, mensual: false, seguro: 0, cobroSeguro: 2 as const };

  it("misma cuota, menos cuotas, saldo en cero", () => {
    const r = proyectarTrasAbono(entrada);
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.valorCuota).toBe(76_908);
    expect(r.cuotasRestantes).toBeLessThan(18);
    expect(r.filas[0].periodo).toBe(7);
    for (const f of r.filas.slice(0, -1)) expect(f.cuota).toBeCloseTo(76_908, 6);
    expect(r.filas.at(-1)!.saldo).toBe(0);
    expect(suma(r.filas.map((f) => f.capital))).toBeCloseTo(900_000, 4);
    expect(r.nuevoTiempo).toBe(6 + r.cuotasRestantes);
  });

  it("no proyecta si el abono salda el crédito", () => {
    expect(proyectarTrasAbono({ ...entrada, saldo: 0 }).ok).toBe(false);
  });
});

describe("numeración visible de los pagos", () => {
  it("los abonos no tienen número y las cuotas siguen 1, 2, 3…", () => {
    const pagos = [
      { id: 10, periodo: 0 }, { id: 11, periodo: 1 }, { id: 12, periodo: 2 }, { id: 13, periodo: 3, extraordinario: true },
      { id: 14, periodo: 4 }, { id: 15, periodo: 5 }, { id: 16, periodo: 6, extraordinario: true },
      { id: 17, periodo: 7 },
    ];
    const n = numerarCuotas(pagos);
    expect([11, 12, 13, 14, 15, 16, 17].map((id) => n.get(id))).toEqual([1, 2, null, 3, 4, null, 5]);
  });

  it("cuotas pagadas y plazo descuentan los abonos", () => {
    // Último pago en el período interno 7 con 2 abonos: 5 cuotas pagadas.
    expect(sinAbonos(7, 2)).toBe(5);
    // Plazo interno 20 (período del abono + cuotas restantes) con 1 abono: 19 cuotas.
    expect(sinAbonos(20, 1)).toBe(19);
    expect(sinAbonos(null, 0)).toBe(0);
  });
});

describe("extraordinarias pactadas: la cuota baja y el plazo se mantiene", () => {
  const casos: [string, ParametrosPlan, string, CuotaExtraordinaria[]][] = [
    ["quincenal, seguro fijo", { ...base, monto: 3_000_000, seguro: 50_000 }, "2027-01-15", [{ fecha: "2027-06-20", valor: 1_000_000 }]],
    ["quincenal, seguro en la cuota", { ...base, monto: 3_000_000, cobroSeguro: 0, seguro: 800 }, "2027-01-15", [{ fecha: "2027-06-20", valor: 1_000_000 }]],
    ["quincenal, dos extraordinarias (una en fecha de cuota)", { ...base, monto: 3_000_000, cobroSeguro: 1, seguro: 800 }, "2027-01-15",
      [{ fecha: "2027-06-20", valor: 1_000_000 }, { fecha: "2027-12-15", valor: 500_000 }]],
    ["mensual", { ...base, monto: 3_000_000, mensual: true, plazo: 36 }, "2027-01-31", [{ fecha: "2027-06-30", valor: 1_000_000 }]],
    ["corretaje anual", { ...base, monto: 3_000_000, plazo: 72, corretajeAnual: true }, "2027-01-15", [{ fecha: "2027-03-10", valor: 600_000 }]],
  ];

  for (const [nombre, p, primera, extras] of casos) {
    it(nombre, () => {
      const r = planConExtraordinariasPactadas(p, primera, extras);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const cuotas = r.plan.filas.filter((f) => f.tipo === "cuota" && f.periodo);
      // Mismo plazo, cuota menor que sin extraordinarias, todas iguales (la última solo cierra centavos).
      expect(r.plan.cuotas).toBe(p.plazo);
      expect(r.plan.valorCuota).toBeLessThan(r.plan.cuotaSinExtras!);
      for (const f of cuotas.slice(0, -1)) expect(f.cuota).toBeCloseTo(r.plan.valorCuota, 2);
      expect(Math.abs(cuotas.at(-1)!.cuota - r.plan.valorCuota)).toBeLessThan(1);
      expect(cuotas.at(-1)!.saldo).toBe(0);
      // Lo que se guarda: período 0 + una fila por cuota, sin las extraordinarias.
      expect(tablaParaGuardar(r.plan).map((f) => f.periodo)).toEqual(Array.from({ length: p.plazo + 1 }, (_, i) => i));
    });
  }

  it("sin extraordinarias es el plan de siempre", () => {
    const r = planConExtraordinariasPactadas(base, "2027-01-15", []);
    expect(r.ok && Math.round(r.plan.valorCuota)).toBe(Math.round(generarPlan(base).valorCuota));
  });

  it("al recibir la pactada se mantienen la cuota y el plazo", () => {
    const p: ParametrosPlan = { ...base, monto: 3_000_000, mensual: true, plazo: 36 };
    const r = planConExtraordinariasPactadas(p, "2027-01-31", [{ fecha: "2027-06-30", valor: 1_000_000 }]);
    if (!r.ok) throw new Error(r.mensaje);
    // La extraordinaria cae el día de la cuota 6: después de pagar 6 cuotas y el abono quedan 30.
    const i = r.plan.filas.findIndex((f) => f.tipo === "extraordinaria");
    const saldo = r.plan.filas[i].saldo;
    const abono = proyectarTrasAbono({
      saldo, periodoAbono: 7, cuotasPendientes: 30, valorCuota: r.plan.valorCuota, interesEA: p.interesEA, mensual: true,
      seguro: p.seguro, cobroSeguro: p.cobroSeguro, mantenerPlazo: true,
    });
    expect(abono.ok).toBe(true);
    if (!abono.ok) return;
    expect(abono.cuotasRestantes).toBe(30);
    expect(abono.filas.at(-1)!.saldo).toBe(0);
    expect(Math.abs(abono.filas.at(-1)!.cuota - r.plan.valorCuota)).toBeLessThan(1);
  });

  it("si la pactada llega incompleta, la última cuota cierra lo que falte (sin bloquear el registro)", () => {
    const abono = proyectarTrasAbono({
      saldo: 1_500_000, periodoAbono: 7, cuotasPendientes: 30, valorCuota: 50_000, interesEA: 24.5, mensual: true,
      seguro: 0, cobroSeguro: 2, mantenerPlazo: true,
    });
    expect(abono.ok).toBe(true);
    if (!abono.ok) return;
    expect(abono.cuotasRestantes).toBe(30);
    expect(abono.filas.at(-1)!.cuota).toBeGreaterThan(50_000);
    expect(abono.filas.at(-1)!.saldo).toBe(0);
  });
});
