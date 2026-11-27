import { db, ok } from "@/lib/db";

/** Empresas (pagadurías) que tienen créditos, de la que más tiene a la que menos. Clave: "tipo|id". */
export async function empresasConCreditos(): Promise<{ clave: string; nombre: string }[]> {
  const filas = ok(await db().from("v_creditos").select("tipo_pagaduria,id_pagaduria,pagaduria").limit(10000)) as {
    tipo_pagaduria: string; id_pagaduria: string; pagaduria: string;
  }[];
  const conteo = new Map<string, { nombre: string; n: number }>();
  for (const r of filas) {
    const k = `${r.tipo_pagaduria}|${r.id_pagaduria}`;
    const e = conteo.get(k) ?? { nombre: r.pagaduria, n: 0 };
    e.n++;
    conteo.set(k, e);
  }
  return [...conteo.entries()].sort((a, b) => b[1].n - a[1].n).map(([clave, e]) => ({ clave, nombre: e.nombre }));
}
