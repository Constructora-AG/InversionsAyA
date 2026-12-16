import { describe, expect, it } from "vitest";
import { registrarPago } from "@/lib/finanzas/motor";
import { valorSugerido } from "@/lib/finanzas/proyeccion";

const credito = { interesEA: 24, cobroSeguro: 2 as const, seguro: 0, valorCuota: 1_000_000 };

describe("valor sugerido al registrar un pago", () => {
  it("mientras falte más de una cuota, es la cuota del crédito", () => {
    expect(valorSugerido({ ...credito, saldo: 5_000_000, fechaUltimoPago: "2026-11-30", fecha: "2026-12-31" })).toBe(1_000_000);
  });

  it("en la última cuota incluye los intereses y deja el crédito en cero", () => {
    // 980.000 × 1,24^(31/365) = 998.068,2 → 998.069, es decir, 18.069 de interés.
    const p = { ...credito, saldo: 980_000, fechaUltimoPago: "2026-11-30", fecha: "2026-12-31" };
    const valor = valorSugerido(p);
    expect(valor).toBe(998_069);
    const r = registrarPago({ saldoAnterior: p.saldo, periodoAnterior: 11, fechaUltimoPago: p.fechaUltimoPago, fecha: p.fecha, valor, interesEA: 24, cobroSeguro: 2, seguro: 0 });
    expect(r.ok && r.terminado).toBe(true);
  });

  it("cambia con la fecha: el mismo día del último pago es solo el saldo", () => {
    expect(valorSugerido({ ...credito, saldo: 500_000, fechaUltimoPago: "2026-12-15", fecha: "2026-12-15" })).toBe(500_000);
  });

  it("nunca pasa de la cuota aunque los intereses la superen", () => {
    expect(valorSugerido({ ...credito, saldo: 999_000, fechaUltimoPago: "2026-06-30", fecha: "2026-12-31" })).toBe(1_000_000);
  });

  it("suma el seguro por millón cuando se cobra en la cuota", () => {
    expect(valorSugerido({ ...credito, cobroSeguro: 0, seguro: 2_000, saldo: 500_000, fechaUltimoPago: "2026-12-15", fecha: "2026-12-15" })).toBe(501_000);
  });
});
