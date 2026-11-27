import "server-only";
import { db, ok } from "@/lib/db";

/** Línea de crédito con lo necesario para simular (mismos campos que usa el motor). */
export interface LineaPortal {
  id: number;
  nombre: string;
  interes: number;
  corretaje: number;
  fianza: number;
  seguro: number;
  cobro_seguro: number;
  minimo_prestamo: number;
  maximo_prestamo: number;
  plazo_minimo: number;
  plazo_maximo: number;
  periodicidad: number;
  corretaje_anual: number;
}

export interface PagaduriaPortal {
  /** "tipo|id", igual que el valor del select del portal original. */
  clave: string;
  nombre: string;
  lineas: LineaPortal[];
}

const CAMPOS =
  "id,nombre,interes,corretaje,fianza,seguro,cobro_seguro,minimo_prestamo,maximo_prestamo,plazo_minimo,plazo_maximo,periodicidad,corretaje_anual";

const aLinea = (l: Record<string, unknown>): LineaPortal =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, k === "nombre" ? String(v) : Number(v)])) as unknown as LineaPortal;

/** Pagadurías activas con sus líneas habilitadas (pagaduría → líneas, como el portal original). */
export async function catalogoPortal(): Promise<PagaduriaPortal[]> {
  const [pags, rel, lineas] = await Promise.all([
    db().from("pagadurias").select("tipo, id, nombre").eq("activo", 1).order("nombre"),
    db().from("pagadurias_lineas_credito").select("tipo_pagaduria, id_pagaduria, linea_credito"),
    db().from("lineas_creditos").select(CAMPOS).order("nombre"),
  ]);
  const ps = ok(pags) as { tipo: string; id: string; nombre: string }[];
  const rs = ok(rel) as { tipo_pagaduria: string; id_pagaduria: string; linea_credito: number }[];
  const ls = (ok(lineas) as Record<string, unknown>[]).map(aLinea);
  const porId = new Map(ls.map((l) => [l.id, l]));

  return ps
    .map((p) => ({
      clave: `${p.tipo}|${p.id}`,
      nombre: p.nombre,
      lineas: rs
        .filter((r) => r.tipo_pagaduria === p.tipo && r.id_pagaduria === p.id)
        .map((r) => porId.get(Number(r.linea_credito)))
        .filter((l): l is LineaPortal => !!l)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .filter((p) => p.lineas.length > 0);
}

export interface ContactoPortal {
  nombre: string;
  nit: string;
  direccion: string;
  email: string;
  /** null si el teléfono configurado es un relleno (p. ej. 999999990000). */
  telefono: string | null;
}

export async function contactoPortal(): Promise<ContactoPortal> {
  const c = ok(await db().from("configuracion").select("nombre, nit, direccion, telefono, email").limit(1).maybeSingle()) as
    | { nombre: string; nit: string; direccion: string; telefono: string; email: string }
    | null;
  const tel = c?.telefono?.replace(/\D/g, "") ?? "";
  return {
    nombre: c?.nombre ?? "INVERSIONES Y SOLUCIONES A&A SAS",
    nit: c?.nit ?? "",
    direccion: c?.direccion ?? "",
    email: c?.email ?? "",
    telefono: tel && !/^(9+0*|0+)$/.test(tel) && tel.length >= 7 ? c!.telefono : null,
  };
}
