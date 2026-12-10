import { describe, expect, it } from "vitest";
import {
  accionSaldado, ESTADO_SALDADO, esResidual, estadoAnteriorDe, SALDO_RESIDUAL_MAXIMO, saldoBajo,
} from "@/lib/creditos/saldado";
import { ESTADOS_CREDITO } from "@/lib/formato";
import { sinIds } from "@/lib/creditos/saldar";

describe("saldo bajo ($40.000 o menos): se puede saldar a mano", () => {
  it("el tope es de $40.000 y el estado Saldado existe", () => {
    expect(SALDO_RESIDUAL_MAXIMO).toBe(40_000);
    expect(ESTADOS_CREDITO[ESTADO_SALDADO].nombre).toBe("Saldado");
  });

  it.each([
    [2, 24_054, true],
    [3, 40_000, true], // el límite es inclusivo
    [4, 0.37, true], // centavos de redondeo
    [2, 40_001, false],
    [2, 0, false],
    [5, 10_000, false], // terminado
    [ESTADO_SALDADO, 10_000, false], // ya saldado
    [6, 10_000, false], // anulado
  ])("estado %i con saldo %d → %s", (estado, saldo, esperado) => {
    expect(saldoBajo(estado, saldo)).toBe(esperado);
  });

  it("saldo nulo no cuenta", () => {
    expect(saldoBajo(2, null)).toBe(false);
  });
});

describe("residuo: saldo bajo con todas las cuotas pagadas (se oculta y se salda solo)", () => {
  it("solo cuando ya se pagaron todas las cuotas del plan", () => {
    expect(esResidual(2, 12_000, 24, 24)).toBe(true);
    expect(esResidual(2, 12_000, 25, 24)).toBe(true); // con un abono extraordinario
    expect(esResidual(2, 50_000, 24, 24)).toBe(false);
  });

  it("una última cuota real de valor bajo NO es residuo (se sigue cobrando)", () => {
    // $600.000 a 24 quincenas: después de la cuota 23 quedan unos $28.000 de la cuota 24.
    expect(esResidual(2, 28_000, 23, 24)).toBe(false);
    // El crédito 89: $24.054 con cuotas pendientes del plan.
    expect(esResidual(2, 24_054, 17, 24)).toBe(false);
  });
});

describe("bitácora del saldado", () => {
  it("guarda el estado anterior para poder reabrir", () => {
    const accion = accionSaldado(89, 3, 24_054.4, "manual");
    expect(accion).toBe("Crédito saldado (manual) con consecutivo: 89; residuo condonado $24.054; estado anterior 3");
    expect(estadoAnteriorDe(accion)).toBe(3);
  });

  it("si no hay registro válido, reabre como Desembolsado", () => {
    expect(estadoAnteriorDe(null)).toBe(2);
    expect(estadoAnteriorDe("Crédito saldado (manual) con consecutivo: 1; estado anterior 6")).toBe(2);
  });
});

describe("exclusión por consecutivo", () => {
  it("arma el filtro «no está en» y nada si no hay residuos", () => {
    expect(sinIds([3, 89])).toBe("(3,89)");
    expect(sinIds([])).toBeNull();
  });
});
