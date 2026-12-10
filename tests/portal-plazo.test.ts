import { describe, expect, it } from "vitest";
import { conTopeDePlazo, PLAZO_MAXIMO_PUBLICO, type LineaPortal } from "@/lib/portal/datos";

const linea = (cambios: Partial<LineaPortal>): LineaPortal => ({
  id: 1, nombre: "L", interes: 24.5, corretaje: 10, fianza: 0, seguro: 0, cobro_seguro: 2,
  minimo_prestamo: 500_000, maximo_prestamo: 5_000_000, plazo_minimo: 2, plazo_maximo: 48, periodicidad: 0, corretaje_anual: 0,
  ...cambios,
});

describe("plazo máximo del sitio público (política: 24 quincenas)", () => {
  it("las líneas quincenales quedan en 24 quincenas como máximo", () => {
    expect(PLAZO_MAXIMO_PUBLICO.quincenas).toBe(24);
    expect(conTopeDePlazo(linea({ plazo_maximo: 48 }))?.plazo_maximo).toBe(24);
  });

  it("las líneas mensuales quedan en 12 meses (un año)", () => {
    expect(conTopeDePlazo(linea({ periodicidad: 1, plazo_maximo: 36 }))?.plazo_maximo).toBe(12);
  });

  it("no alarga las líneas con un máximo menor", () => {
    expect(conTopeDePlazo(linea({ plazo_maximo: 12 }))?.plazo_maximo).toBe(12);
  });

  it("oculta la línea si su plazo mínimo ya supera el tope", () => {
    expect(conTopeDePlazo(linea({ plazo_minimo: 30, plazo_maximo: 48 }))).toBeNull();
    expect(conTopeDePlazo(linea({ periodicidad: 1, plazo_minimo: 13, plazo_maximo: 36 }))).toBeNull();
  });

  it("conserva la línea cuando el mínimo es justo el tope (un solo plazo posible)", () => {
    expect(conTopeDePlazo(linea({ plazo_minimo: 24, plazo_maximo: 48 }))).toMatchObject({ plazo_minimo: 24, plazo_maximo: 24 });
    expect(conTopeDePlazo(linea({ periodicidad: 1, plazo_minimo: 12, plazo_maximo: 36 }))).toMatchObject({ plazo_minimo: 12, plazo_maximo: 12 });
  });

  it("oculta líneas con plazos vacíos o invertidos en la base", () => {
    expect(conTopeDePlazo(linea({ plazo_maximo: 0 }))).toBeNull(); // NULL en la base llega como 0
    expect(conTopeDePlazo(linea({ plazo_minimo: Number.NaN }))).toBeNull();
    expect(conTopeDePlazo(linea({ plazo_minimo: 10, plazo_maximo: 6 }))).toBeNull();
  });
});
