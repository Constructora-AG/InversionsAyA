import { describe, expect, it } from "vitest";
import { cantidadEnLetras, numeroALetras, pesosEnLetras, tituloEnLetras } from "@/lib/documentos/letras";

describe("números en letras", () => {
  it.each([
    [0, "cero"],
    [1, "uno"],
    [15, "quince"],
    [16, "dieciséis"],
    [18, "dieciocho"],
    [21, "veintiuno"],
    [22, "veintidós"],
    [31, "treinta y uno"],
    [100, "cien"],
    [101, "ciento uno"],
    [500, "quinientos"],
    [1000, "mil"],
    [1001, "mil uno"],
    [21000, "veintiún mil"],
    [31000, "treinta y un mil"],
    [100000, "cien mil"],
    [103685, "ciento tres mil seiscientos ochenta y cinco"],
    [622108, "seiscientos veintidós mil ciento ocho"],
    [1000000, "un millón"],
    [1500000, "un millón quinientos mil"],
    [2026, "dos mil veintiséis"],
    [21000000, "veintiún millones"],
    [201000000, "doscientos un millones"],
    [1000000000, "mil millones"],
  ])("%i → %s", (n, texto) => {
    expect(numeroALetras(n)).toBe(texto);
  });

  it.each([
    [1, "masculino", "un"],
    [21, "masculino", "veintiún"],
    [81, "masculino", "ochenta y un"],
    [12, "masculino", "doce"],
    [1, "femenino", "una"],
    [21, "femenino", "veintiuna"],
    [31, "femenino", "treinta y una"],
    [200, "femenino", "doscientas"],
    [24, "femenino", "veinticuatro"],
  ] as const)("cantidad %i (%s) → %s", (n, genero, texto) => {
    expect(cantidadEnLetras(n, genero)).toBe(texto);
  });

  it("pesos y título", () => {
    expect(pesosEnLetras(103681)).toBe("CIENTO TRES MIL SEISCIENTOS OCHENTA Y UN PESOS");
    expect(pesosEnLetras(103685)).toBe("CIENTO TRES MIL SEISCIENTOS OCHENTA Y CINCO PESOS");
    expect(pesosEnLetras(103684.6)).toBe("CIENTO TRES MIL SEISCIENTOS OCHENTA Y CINCO PESOS");
    expect(pesosEnLetras(2000000)).toBe("DOS MILLONES DE PESOS");
    expect(tituloEnLetras(2026)).toBe("Dos Mil Veintiséis");
    expect(tituloEnLetras(6)).toBe("Seis");
  });
});
